import { shelterWindow } from "./field-station";
import { MINUTES_PER_EARTH_DAY as day } from "./clock";
import { catalogue, type GroundPosition } from "../catalogue";
import { findObservingSite } from "./observing-sites";
import { addBulk } from "./bulk-resources";
import type { CampaignState } from "./campaign";
import { findDeposit } from "./deposits";
import type { Driven } from "./driven";
import type { GameEvent } from "./events";
import { unloadOutpost } from "./outposts";
import {
  awayMinutes,
  bulkCargo,
  endExpedition,
  exitPointFrom,
  expeditionTypeOf,
  returnSpot,
  unloadingMinutes,
  wearRoverOnExpedition,
  type ExpeditionState,
} from "./expeditions";
import type { RobotState } from "./robot";
import { besideDriven, samePlace, walkRobotToDriven } from "./robot-walking";
import { isRoverBroken, roverPerformance } from "./rovers";
import { robotPerformance, wearRobot, wearRobotDown } from "./self-repair";
import { addToStock } from "./stockpile";
import { obstaclesFor, stepTowards } from "./walking";

/**
 * Lets the Robot do one game-minute of an Expedition: it walks to the
 * Rover, drives it to the nearest map edge and off the map, is away for the
 * data catalogue's time, or longer as the Rover's Condition as it leaves has
 * cut its performance, then drives back onto the map to the ice store and
 * unloads what it brought back, which joins the base's stock. A Rover
 * Broken before it is driven off calls the Expedition off. Returns any
 * events.
 */
export function goOnExpedition(
  state: CampaignState,
  robot: RobotState,
  expedition: ExpeditionState,
): GameEvent[] {
  const rover = state.rovers.find(
    (candidate) => candidate.id === expedition.roverId,
  );
  if (rover === undefined) {
    endExpedition(state, expedition);
    robot.activity = { kind: "idle" };
    return [];
  }
  const atMinute = state.elapsedMinutes;
  /** Drives the Rover one game-minute towards a spot, and says whether it is there. */
  const drive = (spot: GroundPosition): boolean => {
    rover.position = stepTowards(
      rover.position,
      spot,
      obstaclesFor(state, catalogue.rover.footprintRadiusMetres),
      (catalogue.rover.drivingSpeedMetresPerHour * roverPerformance(rover)) /
        60,
    );
    robot.position = { ...rover.position };
    robot.activity = {
      kind: "driving-rover",
      roverId: rover.id,
      purpose: "expedition",
    };
    rover.activity = { kind: "on-expedition" };
    wearRoverOnExpedition(rover);
    return samePlace(rover.position, spot);
  };
  /** Drives the Rover back onto the map, beside the ice store, to unload. */
  const driveBack = (): GameEvent[] => {
    if (drive(returnSpot(state, expedition.exitPoint ?? rover.position))) {
      expedition.stage = "unloading";
    }
    return [];
  };
  switch (expedition.stage) {
    case "boarding": {
      if (isRoverBroken(rover)) {
        endExpedition(state, expedition);
        robot.activity = { kind: "idle" };
        return [{ kind: "expedition-called-off", atMinute }];
      }
      // Another Robot maintaining or parking the Rover finishes first.
      if (
        state.robots.some(
          ({ id, workOrder }) =>
            id !== robot.id &&
            workOrder !== undefined &&
            "roverId" in workOrder &&
            workOrder.roverId === rover.id,
        )
      ) {
        robot.activity = { kind: "idle" };
        return [];
      }
      const driven: Driven = { kind: "rover", rover };
      if (
        !walkRobotToDriven(
          state,
          robot,
          driven,
          besideDriven(state, driven),
          "there",
        )
      ) {
        return [];
      }
      expedition.stage = "driving-out";
      expedition.exitPoint = exitPointFrom(rover.position);
      return [];
    }
    case "driving-out": {
      const exit = expedition.exitPoint ?? exitPointFrom(rover.position);
      if (!drive(exit)) return [];
      expedition.stage = "away";
      // Set once, here: a worn Rover is away longer, and how much longer
      // doesn't change as it wears on while it is away.
      expedition.awayMinutes = awayMinutes(expedition, rover);
      expedition.returnsAtMinute = atMinute + expedition.awayMinutes;
      return [
        {
          kind: "expedition-left",
          atMinute,
          returnsAtMinute: expedition.returnsAtMinute,
        },
      ];
    }
    case "away":
      if (atMinute < (expedition.returnsAtMinute ?? atMinute)) {
        robot.activity = { kind: "on-expedition" };
        rover.activity = { kind: "on-expedition" };
        const window = shelterWindow(expedition);
        if (
          !window ||
          atMinute < window.start ||
          atMinute >= window.start + day
        )
          wearRoverOnExpedition(rover);
        return [];
      }
      expedition.stage = "driving-back";
      return driveBack();
    case "driving-back":
      return driveBack();
    case "unloading": {
      robot.activity = { kind: "unloading-expedition" };
      expedition.workedMinutes += robotPerformance(robot);
      if (expedition.workedMinutes < unloadingMinutes()) return [];
      const type = expeditionTypeOf(expedition);
      // Over as it is unloaded, so that what it finds follows the order the
      // Expeditions come back in (ADR-0016).
      const member = state.crew?.residents.find(
        (p) => p.fieldRoverId === expedition.roverId,
      );
      endExpedition(state, expedition);
      if (expedition.recalled)
        return [
          {
            kind: "crew-travel",
            atMinute,
            message: "Recalled Rover home without cargo or field evidence.",
          },
        ];
      if (type.kind === "outpost")
        return [unloadOutpost(state, type, atMinute)];
      if (type.kind === "landmark") {
        // Surveyed once, finding no observing site and no Deposit.
        const { reward } = type;
        if (reward.kind === "science") state.science += reward.science;
        else addToStock(state, [reward]);
        state.surveyedLandmarkIds.push(type.id);
        return [
          {
            kind: "landmark-surveyed",
            atMinute,
            typeId: type.id,
            reward: { ...reward },
          },
        ];
      }
      if (type.kind === "science") {
        state.science += type.science;
        return [
          {
            kind: "survey-returned",
            atMinute,
            science: type.science,
            observingSiteKindId: findObservingSite(state)?.kindId,
            depositKindId: findDeposit(state)?.kindId,
          },
        ];
      }
      const { resourceId, kilograms, bonus } = bulkCargo(
        type,
        expedition.processLoad,
      );
      if (bonus?.kind === "science") state.science += bonus.science;
      else if (bonus) addToStock(state, [bonus]);
      addBulk(state, resourceId, kilograms);
      return [
        {
          kind: "expedition-returned",
          ...(bonus && { bonus }),
          atMinute,
          resourceId,
          kilograms,
          depositKindId: findDeposit(state, type.id)?.kindId,
        },
        ...(member
          ? [
              {
                kind: "crew-travel" as const,
                atMinute,
                message:
                  "Field evidence returned by " +
                  member.name +
                  ". Start Field geology in Research Tasks → Staffed projects.",
              },
            ]
          : []),
      ];
    }
  }
}

// Replay local travel on copies at current Condition, assuming the Robot
// is free to depart. Jump over the scheduled off-map leg and its wear.
export function fieldReturnDelay(
  state: CampaignState,
  roverId: string | undefined,
) {
  if (!roverId) return 0;
  const trip = state.expeditions.find((e) => e.roverId === roverId);
  const vehicle = state.rovers.find((r) => r.id === roverId);
  const driver = state.robots.find((r) => r.id === trip?.robotId);
  if (!trip || !driver || !vehicle) return 0;
  const e = { ...trip },
    robot = { ...driver },
    rover = { ...vehicle };
  const copy = {
    ...state,
    crew: undefined,
    robots: [robot],
    rovers: [rover],
    expeditions: [e],
  };
  // Two days' local travel allowance as in the field pack. If the route is
  // obstructed beyond it, conservatively count base demand immediately.
  for (let local = 0; local < 2 * day; local++) {
    if (e.stage === "unloading") {
      let minutes = 0;
      while (e.workedMinutes < unloadingMinutes()) {
        wearRobot(robot);
        e.workedMinutes += robotPerformance(robot);
        minutes++;
      }
      return copy.elapsedMinutes - state.elapsedMinutes + minutes;
    }
    if (e.stage === "away" && e.returnsAtMinute) {
      const window = shelterWindow(e);
      const stationary = window
        ? Math.max(
            0,
            window.start +
              day -
              Math.max(window.start, copy.elapsedMinutes + 1),
          )
        : 0;
      const drive = Math.max(
        0,
        e.returnsAtMinute - 1 - copy.elapsedMinutes - stationary,
      );
      rover.conditionPercent = Math.max(
        Math.min(rover.conditionPercent, 1),
        rover.conditionPercent -
          (drive * catalogue.rover.dustWearPercentPerDrivingHour) / 60,
      );
      wearRobotDown(
        robot,
        (Math.max(0, e.returnsAtMinute - 1 - copy.elapsedMinutes) *
          catalogue.robot.dustWearPercentPerHour) /
          60,
      );
      copy.elapsedMinutes = Math.max(
        copy.elapsedMinutes,
        e.returnsAtMinute - 1,
      );
    }
    copy.elapsedMinutes++;
    wearRobot(robot);
    goOnExpedition(copy, robot, e);
    if (!copy.expeditions.length) return 0;
  }
  return 0;
}
export function residentMinutes(state: CampaignState, until: number, from = 0) {
  let total = 0;
  for (const p of state.crew?.residents ?? [])
    total += Math.max(
      0,
      until - Math.max(from, fieldReturnDelay(state, p.fieldRoverId)),
    );
  return total;
}
