import { catalogue } from "../catalogue";
import type {
  ExpeditionReward,
  ExpeditionSnapshot,
  Snapshot,
} from "../simulation";
import {
  formatCondition,
  formatDuration,
  formatKilograms,
  formatShortDuration,
} from "./format";
import {
  componentInSentence,
  inSentence,
  resourceLabel,
  roverLabel,
} from "./labels";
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
    case "outpost":
      return `a delivery to the ${reward.label}`;
    case "science":
      return `${reward.science} Science`;
    case "bulk-resource":
      return `${formatKilograms(reward.kilograms)} of ${inSentence(resourceLabel(reward.resourceId))}${reward.bonus ? " and " + describeExpeditionReward(reward.bonus) : ""}`;
    case "components":
      return `${reward.count} ${componentInSentence(reward.componentId)}${reward.count === 1 ? "" : "s"}`;
  }
}

/**
 * Says how an Expedition under way is going, and when it will be back,
 * for example "away, back in 2 Earth Days 5 hours", or that there is none.
 */
export function describeExpedition(
  expedition: ExpeditionSnapshot | undefined,
  elapsedMinutes: number,
): string {
  if (expedition === undefined) return "none under way";
  if (expedition.recalled && expedition.stage !== "away")
    return "recalled, returning empty to the stockpile";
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
 * Says what an Expedition of a type would cost the Rover that would go if it
 * were started now, the nearest free one that would come back, for the type's
 * row on the Expeditions screen: the Rover's Condition, how long it would be
 * away at that Condition and the Condition it would come back at, for example
 * "Rover 40% now: away for 3 Earth Days 19 hours, back at about 30%.", or that
 * it wouldn't make it back. With more than one Rover it names the one that
 * would go, as "Rover 2 40% now: ...". While every Rover is on an Expedition it
 * gives the Rover's Condition alone, or says so.
 */
export function describeRoverCost(
  snapshot: Pick<Snapshot, "rovers" | "expeditions" | "expeditionForecasts">,
  typeId: string,
): string {
  const { rovers } = snapshot;
  const [only] = rovers;
  if (only === undefined) return "The base has no Rover.";
  const forecast = snapshot.expeditionForecasts.find(
    (each) => each.typeId === typeId,
  );
  if (forecast === undefined) {
    // Every Rover is on an Expedition.
    return rovers.length === 1
      ? `Rover ${formatCondition(only.conditionPercent)} now, on the Expedition under way.`
      : `Every Rover is on an Expedition.`;
  }
  const rover = rovers.find(({ id }) => id === forecast.roverId) ?? only;
  const name = roverLabel(rover.id, rovers);
  if (rover.conditionPercent <= 0) {
    return rovers.length === 1
      ? "Rover Broken: it can't be driven until it has been maintained."
      : `${name} Broken, and no other free: it can't be driven until it has been maintained.`;
  }
  const now = `${name} ${formatCondition(rover.conditionPercent)} now`;
  return forecast.comesBack
    ? `${now}: away for ${formatDuration(forecast.awayMinutes)}, back at about ${formatCondition(forecast.returnConditionPercent)}.`
    : `${now}: it wouldn't make it back. Maintain it first.`;
}

/** Each Expedition reserves one Rover until unloading ends. */
export function allRoversAway({
  rovers,
  expeditions,
}: Pick<Snapshot, "rovers" | "expeditions">): boolean {
  return expeditions.length > 0 && expeditions.length === rovers.length;
}

/**
 * Says how many Rovers and Robots are free to go on an Expedition, on no
 * other, and how many Robots sending one would leave at the base, for the
 * Expeditions screen, for example "Free: 1 of 2 Rovers, 2 of 3 Robots.
 * Sending one leaves 1 Robot at the base."
 */
export function describeFleet(
  snapshot: Pick<Snapshot, "rovers" | "robots" | "expeditions">,
): string {
  const { rovers, robots, expeditions } = snapshot;
  const freeRovers = rovers.length - expeditions.length;
  const freeRobots = robots.filter(
    ({ id }) => !expeditions.some(({ robotId }) => robotId === id),
  ).length;
  const count = (free: number, all: number, noun: string): string =>
    `${free} of ${all} ${noun}${all === 1 ? "" : "s"}`;
  const free = `Free: ${count(freeRovers, rovers.length, "Rover")}, ${count(freeRobots, robots.length, "Robot")}.`;
  if (allRoversAway(snapshot))
    return free + " Wait for a Rover to return and finish unloading.";
  if (freeRobots === 0) return free;
  const left = freeRobots - 1;
  return left === 0
    ? `${free} Sending one leaves no Robot at the base, so every Work Order waits.`
    : `${free} Sending one leaves ${left} Robot${left === 1 ? "" : "s"} at the base.`;
}

/**
 * The status panel's Expedition line: how the one under way is going, or,
 * with more than one under way, how many and when the next is back, each
 * kept for hovering over the line, as so many sentences would make it too
 * long. While no free Rover is fit to come back from one for water ice, it
 * says so instead, with the reason kept for hovering over the line.
 */
export function formatExpeditionLine(
  snapshot: Pick<
    Snapshot,
    "clock" | "rovers" | "expeditions" | "expeditionForecasts"
  >,
): Stat {
  const { expeditions, rovers } = snapshot;
  const now = snapshot.clock.elapsedMinutes;
  if (!warnsOfWornRover(snapshot)) {
    if (expeditions.length <= 1) {
      return { value: describeExpedition(expeditions[0], now) };
    }
    const returns = expeditions.flatMap(({ stage, returnsAtMinute }) =>
      stage === "away" && returnsAtMinute !== undefined
        ? [returnsAtMinute]
        : [],
    );
    const next =
      returns.length === 0
        ? ""
        : `, next back in ${formatShortDuration(minutesUntil(Math.min(...returns), now))}`;
    return {
      value: `${expeditions.length} under way${next}`,
      explanation: expeditions
        .map(
          (expedition) =>
            `${expedition.label}, ${roverLabel(expedition.roverId, rovers)}: ${describeExpedition(expedition, now)}.`,
        )
        .join(" "),
    };
  }
  const goesFor = inSentence(catalogue.expeditions.types[0].label);
  const forecast = snapshot.expeditionForecasts.find(
    ({ typeId }) => typeId === catalogue.expeditions.types[0].id,
  );
  const rover = rovers.find(({ id }) => id === forecast?.roverId);
  const name = rover === undefined ? "Rover" : roverLabel(rover.id, rovers);
  return {
    value: `${name} too worn for ${goesFor}`,
    explanation: `The ${name}'s Condition is ${formatCondition(rover?.conditionPercent ?? 0)}, and an Expedition for ${goesFor} would take more than that, so it wouldn't make it back. It has to be maintained first.${
      expeditions.length === 0
        ? ""
        : ` ${expeditions.length === 1 ? "One Expedition is" : `${expeditions.length} Expeditions are`} under way.`
    }`,
  };
}
