import { catalogue } from "../catalogue";
import type { CampaignState } from "./campaign";
import { availability } from "./crew-jobs";
import { MINUTES_PER_EARTH_DAY as day } from "./clock";
import {
  readExpeditionForecasts,
  endExpedition,
  startExpedition,
} from "./expeditions";

export function fieldPack(awayMinutes: number) {
  const days = Math.ceil(awayMinutes / day) + 2;
  return {
    food: catalogue.food.perResidentDayKilograms * days,
    water: catalogue.crew.water * days,
    oxygen: catalogue.crew.oxygen * days,
  };
}
function refuse(message: string) {
  return { ok: false as const, message };
}
export function startFieldwork(
  state: CampaignState,
  typeId: string,
  personId: string,
) {
  if (state.ended) return refuse("The Campaign has ended.");
  const site = catalogue.expeditions.deposits.kinds.find(
    (k) => k.expeditionTypeId === typeId,
  );
  if (!site || !state.deposits.some((d) => d.kindId === site.id))
    return refuse("Send a Prospecting Expedition first to find this Deposit.");
  const crew = state.crew;
  const person = crew?.residents.find((p) => p.id === personId);
  if (!crew || !person || person.specialism !== "geologist")
    return refuse("Book a geologist in Launch manifest first.");
  if (crew.returnIds?.includes(personId))
    return refuse(
      "Remove the geologist from the return flight in Launch manifest.",
    );
  if (availability(person, state.elapsedMinutes) !== "available")
    return refuse(
      "Choose a fit, rested geologist at the base. Check Crew jobs.",
    );
  // Use normal fleet selection without committing its reservation if packing fails.
  const draft = { ...state, expeditions: [...state.expeditions] };
  const result = startExpedition(draft, typeId);
  if (!result.ok) return result;
  const forecast = readExpeditionForecasts(state).find(
    (f) => f.typeId === typeId,
  );
  if (!forecast?.comesBack) throw Error("Missing field forecast");
  const pack = fieldPack(forecast.awayMinutes);
  const vault = state.structures.find((s) => s.id === person.vaultId)?.vault;
  if (
    !vault ||
    vault.oxygenKilograms < pack.oxygen ||
    vault.waterKilograms < pack.water
  )
    return refuse(
      "Refill oxygen and water stores at the geologist’s vault first.",
    );
  if (!state.food || state.food.kilograms < pack.food)
    return refuse("Harvest or import enough food for the round trip first.");
  vault.oxygenKilograms -= pack.oxygen;
  vault.waterKilograms -= pack.water;
  state.food.kilograms -= pack.food;
  state.expeditions = draft.expeditions;
  person.fieldRoverId = forecast.roverId;
  crew.acceptedRisk = undefined;
  crew.forecastWarning = undefined;
  return result;
}

export function recallFieldwork(state: CampaignState, roverId: string) {
  const journey = state.expeditions.find((e) => e.roverId === roverId);
  if (
    state.ended ||
    !journey ||
    !state.crew?.residents.some((p) => p.fieldRoverId === roverId)
  )
    return refuse("Choose a staffed Expedition in progress.");
  if (
    journey.recalled ||
    journey.stage === "driving-back" ||
    journey.stage === "unloading"
  )
    return refuse("The Rover is already returning. Wait for unloading.");
  if (journey.stage === "boarding") endExpedition(state, journey);
  else {
    journey.recalled = true;
    if (journey.stage === "driving-out") journey.stage = "driving-back";
    else {
      // Equal travel each way. After the midpoint the Rover is already inbound.
      const left =
        (journey.returnsAtMinute ?? state.elapsedMinutes) -
        state.elapsedMinutes;
      const elapsed = (journey.awayMinutes ?? 0) - left;
      const back = Math.min(left, elapsed);
      journey.returnsAtMinute = state.elapsedMinutes + back;
      journey.awayMinutes = elapsed + back;
    }
  }
  return { ok: true as const };
}
