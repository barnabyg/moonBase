import { catalogue, type GroundPosition } from "../catalogue";
import type { CampaignState } from "./campaign";
import { performanceAt } from "./condition";
import { distance, footprintRadius } from "./construction";
import type { GameEvent } from "./events";
import { spotClearOf } from "./stockpile";

/** What a Rover did during the latest game-minute. */
export type RoverActivity =
  | { readonly kind: "idle" }
  | {
      /** A Robot is driving it to park beside a powered Structure, to plug in. */
      readonly kind: "being-parked";
      readonly structureId: string;
    }
  /** Out on an Expedition, driven by a Robot or away beyond the base. */
  | { readonly kind: "on-expedition" };

/**
 * What a Robot drives, mainly to go on Expeditions. Like a Machine, it wears down, feels the cold
 * of Night unless it is plugged in, and is maintained with spare Components.
 */
export interface RoverState {
  id: string;
  position: GroundPosition;
  activity: RoverActivity;
  /** How intact it is, from 100% down to 0%, when it is Broken and can't be driven. */
  conditionPercent: number;
  /**
   * Whether it had power during the latest game-minute: it was plugged in
   * and, at Night, its network supplied its heater.
   */
  powered: boolean;
}

/** The Rovers a Campaign begins with, parked near the Lander. */
export function startingRovers(): RoverState[] {
  return catalogue.landingSite.roverPositions.map((position, index) => ({
    id: `rover-${index + 1}`,
    position: { ...position },
    activity: { kind: "idle" },
    conditionPercent: 100,
    powered: false,
  }));
}

/** The gap a Rover a Launch brings is set down with, beyond what stands round it. */
const SET_DOWN_GAP_METRES = 1;

/**
 * Sets the Rovers a Launch has brought down beside the Lander as it lands,
 * wherever it has landed, at full Condition and idle, so that a Robot parks
 * and maintains each as it does the first. Each stands on the side of the
 * Lander away from the stockpile, clear of the Robots' way to it, and of
 * what stands round the Lander, and is numbered after every Rover the base
 * already has.
 */
export function deliverRovers(state: CampaignState, count: number): void {
  for (let added = 0; added < count; added++) {
    state.rovers.push({
      id: `rover-${nextRoverNumber(state)}`,
      position: setDownSpot(state),
      activity: { kind: "idle" },
      conditionPercent: 100,
      powered: false,
    });
  }
}

/**
 * Where a Rover a Launch brings is set down: beside the Lander, beyond its
 * footprint and that of any landing pad it stands on, on the side away from
 * the stockpile, or turned round it as little as it takes to stand clear of
 * the Structures, Machines and Rovers there.
 */
function setDownSpot(state: CampaignState): GroundPosition {
  const lander = state.lander.position;
  const stockpile = state.stockpile.position;
  const radius = catalogue.rover.footprintRadiusMetres;
  const footings = [...state.structures, ...state.constructions].map(
    ({ position, structureTypeId }) => ({
      position,
      radiusMetres: footprintRadius(structureTypeId),
    }),
  );
  // Clear of the Lander and of a landing pad under it.
  const reach =
    Math.max(
      catalogue.lander.footprintRadiusMetres,
      ...footings
        .filter(({ position, radiusMetres }) => {
          const gap = distance(position, lander);
          return gap < radiusMetres;
        })
        .map(
          ({ position, radiusMetres }) =>
            distance(position, lander) + radiusMetres,
        ),
    ) +
    radius +
    SET_DOWN_GAP_METRES;
  const grounds = [
    ...footings,
    ...state.machines.map(({ position, machineTypeId }) => ({
      position,
      radiusMetres:
        catalogue.machineTypes.find(({ id }) => id === machineTypeId)
          ?.footprintRadiusMetres ?? 0,
    })),
    ...state.rovers.map(({ position }) => ({ position, radiusMetres: radius })),
  ].map(({ position, radiusMetres }) => ({
    position,
    radiusMetres: radiusMetres + radius + SET_DOWN_GAP_METRES,
  }));
  return spotClearOf(
    grounds,
    lander,
    reach,
    Math.atan2(lander.y - stockpile.y, lander.x - stockpile.x),
  );
}

/** One more than the highest number among the base's Rovers' ids. */
function nextRoverNumber(state: CampaignState): number {
  return Math.max(0, ...state.rovers.map(({ id }) => roverNumber(id) ?? 0)) + 1;
}

/**
 * The number in a Rover's id, such as 2 for "rover-2", which stays the same
 * for as long as the Rover is on the base; or nothing for an id without one.
 */
export function roverNumber(roverId: string): number | undefined {
  const digits = /^rover-(\d+)$/.exec(roverId)?.[1];
  return digits === undefined ? undefined : Number(digits);
}

/**
 * Sets every Rover idle as a game-minute starts; a Robot driving one sets
 * what it is doing again as it drives it.
 */
export function idleRovers(state: CampaignState): void {
  for (const rover of state.rovers) rover.activity = { kind: "idle" };
}

/** Whether a Rover is Broken, its Condition worn down to 0%: it can't be driven until it is repaired. */
export function isRoverBroken(
  rover: Pick<RoverState, "conditionPercent">,
): boolean {
  return rover.conditionPercent <= 0;
}

/**
 * How fast a Rover drives as its Condition falls, from 1 down to 0 once it
 * is Broken, along the same curve as a Machine.
 */
export function roverPerformance(
  rover: Pick<RoverState, "conditionPercent">,
): number {
  return performanceAt(catalogue.machinePerformance, rover.conditionPercent);
}

/**
 * Takes Condition off a Rover, in percentage points. At 0% it is Broken:
 * it stops where it stands. Returns the event if it broke.
 */
export function damageRover(
  state: CampaignState,
  rover: RoverState,
  percent: number,
): GameEvent[] {
  if (isRoverBroken(rover)) return [];
  rover.conditionPercent = Math.max(rover.conditionPercent - percent, 0);
  if (!isRoverBroken(rover)) return [];
  rover.activity = { kind: "idle" };
  return [
    { kind: "rover-broken", atMinute: state.elapsedMinutes, roverId: rover.id },
  ];
}
