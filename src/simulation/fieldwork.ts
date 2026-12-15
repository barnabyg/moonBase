import type { GameEvent } from "./events";
import { stationFor, shelterWindow } from "./field-station";
import { spares } from "./maintenance";
import { takeFromStock } from "./stockpile";
import { recordSpareComponents } from "./self-sufficiency";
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
  extended = false,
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
  const pack = fieldPack(forecast.awayMinutes + (extended ? day : 0));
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
  if (extended) {
    const station = stationFor(state, site.id);
    if (!station.id) return refuse(station.message);
    const journey = draft.expeditions.at(-1);
    if (!journey) throw Error("Missing Expedition");
    if (!takeFromStock(state, spares(1)))
      return refuse(
        "Import or make one spare Component in a Workshop for the field station.",
      );
    recordSpareComponents(state, { used: 1 });
    journey.stationId = station.id;
  }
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
    const window = shelterWindow(journey);
    journey.recalled = true;
    if (journey.stage === "driving-out") journey.stage = "driving-back";
    else {
      // Equal travel each way. After the midpoint the Rover is already inbound.
      const left =
        (journey.returnsAtMinute ?? state.elapsedMinutes) -
        state.elapsedMinutes;
      const elapsed = (journey.awayMinutes ?? 0) - left;
      const back = Math.min(left, elapsed, window?.drive ?? Infinity);
      journey.returnsAtMinute = state.elapsedMinutes + back;
      journey.awayMinutes = elapsed + back;
    }
  }
  return { ok: true as const };
}

export function checkFieldStations(state: CampaignState, events: GameEvent[]) {
  for (const e of state.expeditions) {
    if (
      !e.stationId ||
      e.recalled ||
      e.stage === "driving-back" ||
      e.stage === "unloading"
    )
      continue;
    const window = shelterWindow(e);
    if (window && state.elapsedMinutes >= window.end) continue;
    const station = state.structures.find((s) => s.id === e.stationId);
    if (
      station?.powered &&
      station.conditionPercent > 0 &&
      !state.dismantlings.some((d) => d.id === station.id)
    )
      continue;
    if (!recallFieldwork(state, e.roverId).ok) continue;
    e.stationFailed = true;
    events.push({
      kind: "crew-warning",
      atMinute: state.elapsedMinutes,
      message:
        "Field station failed. Geologist recalled. Check the revised return in Expeditions. Repair the station or restore power.",
    });
  }
}
