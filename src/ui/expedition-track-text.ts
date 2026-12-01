import { catalogue } from "../catalogue";
import type {
  ExpeditionSnapshot,
  GroundPosition,
  Snapshot,
} from "../simulation";
import { formatDuration, formatShortDuration } from "./format";
import { minutesUntil } from "./status-panel-text";

// How far along an Expedition is, leg by leg, and the words for it (#356):
// out to the map edge, away beyond the base, and back to the stockpile. It
// reads one Expedition's snapshot, so that a screen can show a track for each.

/** A leg of an Expedition, in the order it makes them. */
export type ExpeditionLeg = "out" | "away" | "back";

export const EXPEDITION_LEGS: readonly ExpeditionLeg[] = [
  "out",
  "away",
  "back",
];

/** The name of each leg on the track. */
export const EXPEDITION_LEG_LABELS: Readonly<Record<ExpeditionLeg, string>> = {
  out: "Out",
  away: "Away",
  back: "Back",
};

/** What a Snapshot says of an Expedition beside its own snapshot: the time, and where its Rover is. */
export type ExpeditionSurroundings = Pick<Snapshot, "clock" | "rovers">;

/** How far along its legs an Expedition is. */
export interface ExpeditionProgress {
  /** The leg it is on. */
  readonly leg: ExpeditionLeg;
  /** How far along each leg it is, from 0, not begun, to 1, done. */
  readonly along: Readonly<Record<ExpeditionLeg, number>>;
  /**
   * The game-minutes left on its leg: until it is back on the map while it is
   * away, or to drive, in a straight line at the speed the Rover's Condition
   * allows. Undefined before it sets off and while it unloads, when nothing
   * says how long is left.
   */
  readonly minutesLeft: number | undefined;
}

/**
 * Reads how far along its legs an Expedition is. Out and back are measured
 * between where the Rover stops beside the stockpile and where it leaves the
 * map, by how far it has still to drive; away, by the time left until it comes
 * back onto the map, of the time it is away in all.
 */
export function readExpeditionProgress(
  expedition: ExpeditionSnapshot,
  surroundings: ExpeditionSurroundings,
): ExpeditionProgress {
  const rover = surroundings.rovers.find(
    (candidate) => candidate.id === expedition.roverId,
  );
  const { exitPoint, returnSpot } = expedition;
  /** How far along a drive to a point it is, and how long is left of it. */
  const driving = (
    to: GroundPosition | undefined,
  ): { along: number; minutesLeft: number | undefined } => {
    if (
      rover === undefined ||
      to === undefined ||
      exitPoint === undefined ||
      returnSpot === undefined
    ) {
      return { along: 0, minutesLeft: undefined };
    }
    const whole = distance(exitPoint, returnSpot);
    const left = distance(rover.position, to);
    const metresAMinute =
      (catalogue.rover.drivingSpeedMetresPerHour * rover.performance) / 60;
    return {
      along: whole > 0 ? share(1 - left / whole) : 0,
      minutesLeft: metresAMinute > 0 ? left / metresAMinute : undefined,
    };
  };
  switch (expedition.stage) {
    case "boarding":
      return {
        leg: "out",
        along: { out: 0, away: 0, back: 0 },
        minutesLeft: undefined,
      };
    case "driving-out": {
      const { along, minutesLeft } = driving(exitPoint);
      return {
        leg: "out",
        along: { out: along, away: 0, back: 0 },
        minutesLeft,
      };
    }
    case "away": {
      const minutesLeft = minutesUntil(
        expedition.returnsAtMinute,
        surroundings.clock.elapsedMinutes,
      );
      // Its own time back, against the time it is away in all: never more
      // than the whole, should the two ever differ.
      const whole = Math.max(expedition.awayMinutes, minutesLeft);
      return {
        leg: "away",
        along: {
          out: 1,
          away: whole > 0 ? share(1 - minutesLeft / whole) : 1,
          back: 0,
        },
        minutesLeft,
      };
    }
    case "driving-back": {
      const { along, minutesLeft } = driving(returnSpot);
      return {
        leg: "back",
        along: { out: 1, away: 1, back: along },
        minutesLeft,
      };
    }
    case "unloading":
      return {
        leg: "back",
        along: { out: 1, away: 1, back: 1 },
        minutesLeft: undefined,
      };
  }
}

/** How far through all its legs an Expedition is, from 0 to 100, each leg counting the same. */
export function expeditionPercent(progress: ExpeditionProgress): number {
  const done = EXPEDITION_LEGS.indexOf(progress.leg);
  return Math.round(
    ((done + progress.along[progress.leg]) / EXPEDITION_LEGS.length) * 100,
  );
}

/**
 * Says how far along an Expedition is in a sentence's worth, for anyone who
 * can't see its track, for example "Leg 2 of 3, away: 2 Earth Days 5 hours
 * left of 3 Earth Days".
 */
export function describeExpeditionProgress(
  expedition: ExpeditionSnapshot,
  progress: ExpeditionProgress,
): string {
  const leg = `Leg ${EXPEDITION_LEGS.indexOf(progress.leg) + 1} of ${EXPEDITION_LEGS.length}`;
  const { minutesLeft } = progress;
  switch (expedition.stage) {
    case "boarding":
      return `${leg}, out to the map edge: yet to set off`;
    case "driving-out":
      return `${leg}, out to the map edge: ${drivingLeft(minutesLeft, formatDrive)}`;
    case "away":
      return `${leg}, away: ${formatDuration(minutesLeft ?? 0)} left of ${formatDuration(expedition.awayMinutes)}`;
    case "driving-back":
      return `${leg}, back to the stockpile: ${drivingLeft(minutesLeft, formatDrive)}`;
    case "unloading":
      return `${leg}, back to the stockpile: unloading`;
  }
}

/**
 * What the track says under a leg, in the status panel's short form, as there
 * is little room: how long is left of the one under way, such as "about 2h
 * left" or "2d 5h left", how long it will be away, such as "3d", "done" once
 * it is behind it, or nothing for the way back until it comes.
 */
export function describeExpeditionLeg(
  leg: ExpeditionLeg,
  expedition: ExpeditionSnapshot,
  progress: ExpeditionProgress,
): string {
  const order = EXPEDITION_LEGS.indexOf(leg);
  const underWay = EXPEDITION_LEGS.indexOf(progress.leg);
  if (order < underWay) return "done";
  if (order > underWay) {
    return leg === "away" ? formatShortDuration(expedition.awayMinutes) : "";
  }
  switch (expedition.stage) {
    case "boarding":
      return "yet to set off";
    case "driving-out":
    case "driving-back":
      return drivingLeft(progress.minutesLeft, formatShortDrive);
    case "away":
      return `${formatShortDuration(progress.minutesLeft ?? 0)} left`;
    case "unloading":
      return "unloading";
  }
}

/** Says how long a drive has left, which is only about right, as the Rover drives round what is in its way. */
function drivingLeft(
  minutesLeft: number | undefined,
  format: (minutes: number) => string,
): string {
  return minutesLeft === undefined
    ? "driving"
    : `about ${format(minutesLeft)} left`;
}

/** A drive's time in words, to ten minutes under an hour, for example "40 minutes" or "2 hours". */
function formatDrive(minutes: number): string {
  const tens = roundedUpToTen(minutes);
  return tens < 60 ? `${tens} minutes` : formatDuration(minutes);
}

/** The same in the short form, for example "40 min" or "2h". */
function formatShortDrive(minutes: number): string {
  const tens = roundedUpToTen(minutes);
  return tens < 60 ? `${tens} min` : formatShortDuration(minutes);
}

/** Minutes rounded up to ten, and never none, as it is still driving. */
function roundedUpToTen(minutes: number): number {
  return Math.max(Math.ceil(minutes / 10) * 10, 10);
}

function distance(from: GroundPosition, to: GroundPosition): number {
  return Math.hypot(to.x - from.x, to.y - from.y);
}

/** Keeps a share between none and all. */
function share(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}
