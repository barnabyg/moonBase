import { catalogue, type OutpostExpedition, inSentence } from "../catalogue";
import type { Snapshot } from "../simulation";
import { setText } from "./dom";
import {
  formatMoment,
  formatMillionDollars,
  formatScience,
  listInWords,
} from "./format";
import { describeRoverCost } from "./status-panel-expedition-text";

type Offer = Snapshot["outposts"][number];

function stock(label: string, load: Offer["metals"]) {
  const kg = (amount: number) => `${Math.floor(amount * 10) / 10} kg`;
  const balance = load.short
    ? `${Math.ceil(load.short * 10) / 10} kg short`
    : `${kg(load.remaining)} left`;
  return `${load.required} kg of ${label} (${kg(load.free)} free, ${balance})`;
}

function reward({ science, funding }: OutpostExpedition["commissioning"]) {
  return listInWords([
    ...(funding ? [formatMillionDollars(funding)] : []),
    ...(science ? [formatScience(science)] : []),
  ]);
}

function operations(offer: Offer) {
  if (
    offer.nextPaymentMinute === undefined ||
    offer.suppliedUntilMinute === undefined
  )
    return "Idle. Unload supplies to start a new period.";
  const reserve = offer.reserve
    ? "One period in reserve."
    : "No period in reserve.";
  return `Supplied until ${formatMoment(offer.suppliedUntilMinute)}. Next result ${reward(offer.recurring)} at ${formatMoment(offer.nextPaymentMinute)}. ${reserve}`;
}

/** Follow-up work at a known Landmark, separate from the one-time survey. */
export function createOutpost(type: OutpostExpedition, dispatch: () => void) {
  const row = document.createElement("section");
  row.className = "expeditions__type screen__card";
  row.setAttribute("aria-label", type.label);
  const heading = document.createElement("p");
  const progress = document.createElement("p");
  const cost = document.createElement("p");
  const fleet = document.createElement("p");
  for (const line of [progress, cost, fleet])
    line.className = "expeditions__cost";
  const start = document.createElement("button");
  start.type = "button";
  start.className = "screen__button";
  start.addEventListener("click", dispatch);
  row.append(heading, start, progress, cost, fleet);
  const days = catalogue.expeditions.resupply.periodEarthDays;
  const totals = (loads: number) =>
    `${type.metalsKg * loads} kg metals and ${type.propellantKg * loads} kg propellant`;
  return {
    row,
    update(snapshot: Snapshot, known: boolean, canSend: boolean) {
      const offer = snapshot.outposts.find((o) => o.typeId === type.id);
      row.hidden = !known || !offer;
      if (!known || !offer) return;
      const {
        stages,
        stage,
        delivered,
        inTransit,
        missing,
        metals,
        propellant,
      } = offer;
      const complete = !stage;
      setText(
        heading,
        `${type.label} · ${type.description} ${reward(type.commissioning)} on commissioning. ${reward(offer.recurring)} per ${days} supplied Earth Days. First period included.`,
      );
      setText(
        progress,
        `${stages.join(" → ")}. Delivered ${delivered}/${stages.length}: ${totals(delivered)}. Remaining: ${totals(stages.length - delivered)}.${complete ? " " + operations(offer) : ""}`,
      );
      setText(
        cost,
        offer.reserve
          ? "Wait for the next result before sending more supplies."
          : missing.length
            ? (offer.refusal ?? "")
            : inTransit
              ? `${stage ?? "Resupply"} in transit. Counts after unloading.`
              : `${stage ?? "Resupply"} · Tow ${stock("metals", metals)} and ${stock("propellant", propellant)}.`,
      );
      cost.classList.toggle(
        "expeditions__cost--refused",
        !offer.reserve && !missing.length && !inTransit && !!offer.refusal,
      );
      const preparing = !offer.reserve && !inTransit && !missing.length;
      fleet.hidden = !preparing;
      start.hidden = !preparing;
      if (!preparing) return;
      setText(fleet, describeRoverCost(snapshot, type.id));
      setText(
        start,
        complete
          ? `Resupply ${inSentence(type.label)}`
          : stage === "Commissioning"
            ? `Deploy ${inSentence(type.label)}`
            : `Build Outpost: ${stage}`,
      );
      start.disabled =
        !!offer.refusal ||
        !canSend ||
        !snapshot.expeditionForecasts.find((f) => f.typeId === type.id)
          ?.comesBack;
    },
  };
}
