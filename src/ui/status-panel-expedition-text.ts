import { catalogue } from "../catalogue";
import type {
  ExpeditionReward,
  ExpeditionSnapshot,
  Snapshot,
} from "../simulation";
import { formatCondition, formatDuration, formatKilograms } from "./format";
import { componentInSentence, inSentence, resourceLabel } from "./labels";
import type { Stat } from "./stat";
import { minutesUntil } from "./status-panel-text";
import { warnsOfWornRover } from "./status-warnings";

// The words that describe Expeditions.

/**
 * Says what a type of Expedition brings back, for example "200 kg of water
 * ice", "25 Science" or "15 spare Components".
 */
export function describeExpeditionReward(reward: ExpeditionReward): string {
  switch (reward.kind) {
    case "science":
      return `${reward.science} Science`;
    case "bulk-resource":
      return `${formatKilograms(reward.kilograms)} of ${inSentence(resourceLabel(reward.resourceId))}`;
    case "components":
      return `${reward.count} ${componentInSentence(reward.componentId)}${reward.count === 1 ? "" : "s"}`;
  }
}

/**
 * Says how the Expedition under way is going, and when it will be back,
 * for example "away, back in 2 Earth Days 5 hours", or that there is none.
 */
export function describeExpedition(
  expedition: ExpeditionSnapshot | undefined,
  elapsedMinutes: number,
): string {
  if (expedition === undefined) return "none under way";
  const cargo = describeExpeditionReward(expedition.reward);
  switch (expedition.stage) {
    case "boarding":
      return "leaving once the Robot has finished its Work Order and boarded the Rover";
    case "driving-out":
      return "the Robot is driving the Rover to the map edge";
    case "away":
      return `away, back in ${formatDuration(minutesUntil(expedition.returnsAtMinute, elapsedMinutes))}`;
    case "driving-back":
      return `back on the map for ${cargo}, driving to the stockpile`;
    case "unloading":
      return `handing over what it brought at the stockpile, for ${cargo}`;
  }
}

/**
 * Says what an Expedition of a type would cost the Rover if it were started
 * now, for the type's row on the Expeditions screen: the Rover's Condition,
 * how long it would be away at that Condition and the Condition it would
 * come back at, for example "Rover 40% now: away for 3 Earth Days 19 hours,
 * back at about 30%.", or that it wouldn't make it back. While an Expedition
 * is under way it gives the Rover's Condition alone.
 */
export function describeRoverCost(
  snapshot: Pick<Snapshot, "rovers" | "expedition" | "expeditionForecasts">,
  typeId: string,
): string {
  const [rover] = snapshot.rovers;
  if (rover === undefined) return "The base has no Rover.";
  if (rover.conditionPercent <= 0) {
    return "Rover Broken: it can't be driven until it has been maintained.";
  }
  const now = `Rover ${formatCondition(rover.conditionPercent)} now`;
  if (snapshot.expedition !== undefined) {
    return `${now}, on the Expedition under way.`;
  }
  const forecast = snapshot.expeditionForecasts.find(
    (each) => each.typeId === typeId,
  );
  return forecast?.comesBack === true
    ? `${now}: away for ${formatDuration(forecast.awayMinutes)}, back at about ${formatCondition(forecast.returnConditionPercent)}.`
    : `${now}: it wouldn't make it back. Maintain it first.`;
}

/**
 * The status panel's Expedition line: how the one under way is going, or,
 * with none under way and the Rover too worn to come back from one for
 * water ice, that it is, with the reason kept for hovering over the line.
 */
export function formatExpeditionLine(
  snapshot: Pick<
    Snapshot,
    "clock" | "rovers" | "expedition" | "expeditionForecasts"
  >,
): Stat {
  if (!warnsOfWornRover(snapshot)) {
    return {
      value: describeExpedition(
        snapshot.expedition,
        snapshot.clock.elapsedMinutes,
      ),
    };
  }
  const goesFor = inSentence(catalogue.expeditions.types[0].label);
  return {
    value: `Rover too worn for ${goesFor}`,
    explanation: `The Rover's Condition is ${formatCondition(snapshot.rovers[0]?.conditionPercent ?? 0)}, and an Expedition for ${goesFor} would take more than that, so it wouldn't make it back. It has to be maintained first.`,
  };
}
