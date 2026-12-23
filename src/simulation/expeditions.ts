import { recallMapMinute } from "./field-station";
import { forecastOutpost, towLoad } from "./outposts";
import {
  catalogue,
  inSentence,
  type ExpeditionType,
  type GroundPosition,
  type LandmarkReward,
} from "../catalogue";
import type { CampaignState } from "./campaign";
import { MINUTES_PER_EARTH_DAY } from "./clock";
import { distance } from "./construction";
import { iceStoreGround } from "./ice-store";
import { regolithHeapGround } from "./regolith-heap";
import type { RobotState } from "./robot";
import { isRoverBroken, roverPerformance, type RoverState } from "./rovers";
import { spotClearOf } from "./stockpile";
import { designLabel, isDesignUnlocked } from "./tech-tree";

/**
 * Where an Expedition has got to: "boarding", the Robot finishing the Work
 * Order it holds, then, once no other Robot holds one for the Rover,
 * walking to the Rover; "driving-out", driving it to the nearest map edge
 * and off the map; "away", beyond the base; "driving-back", driving back
 * onto the map to the ice store beside the stockpile; and "unloading",
 * unloading what it brought back there.
 */
export type ExpeditionStage =
  "boarding" | "driving-out" | "away" | "driving-back" | "unloading";

/**
 * An Expedition, from the player starting it until what it brought back is in
 * the base's stock. Each takes a Rover and a Robot of its own, so a base has as
 * many under way at once as it has Rovers and Robots to spare (ADR-0016).
 */
export interface ExpeditionState {
  resupply?: boolean | undefined;
  /** Fixed when ordered, even if another Rover gets home first. */
  processLoad?: boolean | undefined;
  stationFailed?: boolean | undefined;
  stationId?: string | undefined;
  recalled?: boolean | undefined;
  robotId: string;
  roverId: string;
  /** Its type, in the data catalogue. */
  typeId: string;
  stage: ExpeditionStage;
  /**
   * Where the Rover drives off the map and back onto it: just beyond the
   * map edge nearest to where it stood, chosen as the Robot sets off in it.
   */
  exitPoint: GroundPosition | undefined;
  /** The game-minute it comes back onto the map, once it has left it. */
  returnsAtMinute: number | undefined;
  /**
   * The game-minutes it is away beyond the base, set once as it leaves the
   * map from the Rover's Condition then, so that what it was set to can still
   * be read once the Rover has worn on.
   */
  awayMinutes: number | undefined;
  /** The Robot's working time unloading at the ice store so far. */
  workedMinutes: number;
}

export interface ExpeditionSnapshot {
  readonly resupply?: boolean | undefined;
  readonly recallMapMinute?: number | undefined;
  readonly stationFailed?: boolean | undefined;
  readonly stationId?: string | undefined;
  readonly recalled?: boolean | undefined;
  readonly robotId: string;
  readonly roverId: string;
  readonly stage: ExpeditionStage;
  /**
   * Where the Rover drives off the map and back onto it, just beyond the map
   * edge, once the Robot has set off in it.
   */
  readonly exitPoint: GroundPosition | undefined;
  /**
   * Where the Rover stops on its way back, beside the ice store, for the
   * Robot to unload, once the Robot has set off in it.
   */
  readonly returnSpot: GroundPosition | undefined;
  /** The game-minute it comes back onto the map, once it has left it. */
  readonly returnsAtMinute: number | undefined;
  /**
   * The game-minutes it is away beyond the base, from leaving the map to
   * coming back onto it: the time added to the minute it left to give
   * returnsAtMinute.
   */
  readonly awayMinutes: number;
  readonly typeId: string;
  readonly label: string;
  /** What it brings back, as its type says. */
  readonly reward: ExpeditionReward;
}

/**
 * What a type of Expedition brings back: a bulk resource, Science, or, from a
 * Landmark, Components for the base's stock.
 */
export type ExpeditionReward =
  | { readonly kind: "outpost"; readonly label: string }
  | {
      readonly kind: "bulk-resource";
      readonly resourceId: string;
      readonly kilograms: number;
      readonly bonus?: LandmarkReward;
    }
  | { readonly kind: "science"; readonly science: number }
  | {
      readonly kind: "components";
      readonly componentId: string;
      readonly count: number;
    };

/**
 * What an Expedition of one type would cost the Rover that would go if it
 * were started now, from where that Rover stands and at its Condition: either
 * how long it would be away and the Condition it would come back at, or that
 * its wear would take the Rover to 0% before it was back, so that it isn't
 * sent. The Rover that would go is the nearest free one that would come back,
 * or, if none would, the nearest free one (see `startExpedition`).
 */
export type ExpeditionForecast =
  | {
      readonly typeId: string;
      /** The Rover that would go. */
      readonly roverId: string;
      readonly comesBack: true;
      /**
       * The game-minutes it would be away beyond the base: as long as its
       * type says at full performance, and longer as the Rover's has fallen.
       */
      readonly awayMinutes: number;
      /** The Rover's Condition as it stops beside the stockpile to unload. */
      readonly returnConditionPercent: number;
    }
  | {
      readonly typeId: string;
      readonly roverId: string;
      readonly comesBack: false;
    };

export type StartExpeditionRefusal =
  | "outpost-unavailable"
  /** A Landmark whose Expedition is under way. */
  | "under-way"
  /** Every Rover is on an Expedition. */
  | "no-free-rover"
  /** Every Robot is on an Expedition. */
  | "no-free-robot"
  | "rover-broken"
  | "rover-too-worn"
  | "no-rover"
  | "campaign-ended"
  | "unknown-type"
  | "design-locked"
  | "surveyed";

export type StartExpeditionResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: StartExpeditionRefusal;
      /** The reason in words the player can read. */
      readonly message: string;
    };

/** How far beyond the map edge the Rover drives before it is away. */
const BEYOND_EDGE_METRES = 10;

/**
 * The Condition an Expedition's wear stops at. An Expedition whose wear
 * would take the Rover to 0% is refused, so this is only a net: for one
 * already under way in a save from before they were refused, and for
 * whatever else wears the Rover between the start and the map edge.
 */
const WEAR_FLOOR_PERCENT = 1;

/**
 * Starts an Expedition with a Rover and a Robot that are free, on no other
 * Expedition: the nearest free Rover that isn't Broken and would come back
 * from it goes, with the Robot that would reach it soonest (see
 * `goingTogether`). One Expedition can be under way for each Rover, and the
 * same type more than once, but a Landmark only once at a time. It refuses
 * with no free Rover or no free Robot, saying which is missing, with every
 * free Rover Broken, or too worn to come back from it, if its type's Designs
 * aren't unlocked, and for a Landmark already surveyed. With no type asked
 * for, it goes for water ice. The Robot finishes the Work Order it holds
 * before it leaves.
 */
export function startExpedition(
  state: CampaignState,
  typeId: string = catalogue.expeditions.types[0].id,
  staffed = false,
): StartExpeditionResult {
  const type = catalogue.expeditions.types.find(({ id }) => id === typeId);
  if (
    type?.kind === "landmark" &&
    state.expeditions.some((expedition) => expedition.typeId === type.id)
  ) {
    return refuse(
      "under-way",
      `An Expedition to the ${inSentence(type.label)} is already under way.`,
    );
  }
  if (type === undefined) {
    return refuse(
      "unknown-type",
      `There is no type of Expedition called "${typeId}".`,
    );
  }
  if (isSurveyed(state, type)) {
    return refuse(
      "surveyed",
      `The ${inSentence(type.label)} has already been surveyed, and a Landmark is surveyed only once.`,
    );
  }
  const locked = [
    ...(type.designId === undefined ? [] : [type.designId]),
    ...(type.alsoNeedsDesignIds ?? []),
  ].find((designId) => !isDesignUnlocked(state, designId));
  if (locked !== undefined) {
    return refuse(
      "design-locked",
      `${type.label} needs the ${designLabel(locked)} Design unlocked first.`,
    );
  }
  const offer =
    type.kind === "outpost" ? forecastOutpost(state, type) : undefined;
  if (offer?.refusal)
    return refuse(
      offer.inTransit ? "under-way" : "outpost-unavailable",
      offer.refusal,
    );
  if (state.rovers.length === 0) {
    return refuse("no-rover", "The base has no Rover to go on an Expedition.");
  }
  if (state.robots.length === 0) {
    return refuse(
      "no-free-robot",
      "The base has no Robot to go on an Expedition.",
    );
  }
  const freeRovers = state.rovers.filter(
    ({ id }) => !isRoverSpokenFor(state, id),
  );
  if (freeRovers.length === 0) {
    return refuse(
      "no-free-rover",
      state.rovers.length === 1
        ? "No Rover is free: the Rover is on an Expedition."
        : `No Rover is free: all ${state.rovers.length} Rovers are on Expeditions.`,
    );
  }
  if (freeRovers.every(isRoverBroken)) {
    return refuse(
      "rover-broken",
      state.rovers.length === 1
        ? "The Rover is Broken, and can't be driven until it has been maintained."
        : freeRovers.length === 1
          ? "The only Rover not on an Expedition is Broken, and can't be driven until it has been maintained."
          : "Every Rover not on an Expedition is Broken, and can't be driven until it has been maintained.",
    );
  }
  if (freeRobots(state).length === 0) {
    return refuse(
      "no-free-robot",
      state.robots.length === 1
        ? "No Robot is free: the Robot is on an Expedition."
        : `No Robot is free: all ${state.robots.length} Robots are on Expeditions.`,
    );
  }
  const [going] = goingTogether(state, [type]);
  const robot = going?.robot;
  if (going === undefined || robot === undefined) {
    return refuse("no-rover", "The base has no Rover to go on an Expedition.");
  }
  const { rover, forecast } = going;
  if (!forecast.comesBack) {
    return refuse(
      "rover-too-worn",
      `The ${freeRovers.length === 1 ? "" : "nearest "}Rover wouldn't make it back: its Condition is ${wholePercent(rover.conditionPercent)}, and ${inWords(type)} would take more than that. Maintain it first.`,
    );
  }
  if (offer) towLoad(state, offer);
  state.expeditions.push({
    ...(offer?.commissionedAtMinute !== undefined && { resupply: true }),
    ...(!staffed &&
      canProcessLoad(type, state.deposits) && { processLoad: true }),
    robotId: robot.id,
    roverId: rover.id,
    typeId: type.id,
    stage: "boarding",
    exitPoint: undefined,
    returnsAtMinute: undefined,
    awayMinutes: undefined,
    workedMinutes: 0,
  });
  return { ok: true };
}

/** The Robots on no Expedition, in the base's order. */
function freeRobots(state: CampaignState): RobotState[] {
  return state.robots.filter(({ id }) => expeditionOf(state, id) === undefined);
}

/**
 * How soon a Robot on no Expedition could set off in a Rover, best first: 0
 * for one holding no Work Order, not repairing itself and not still arriving
 * from the Lander; 1 for one arriving; 2 for one that has a Work Order to
 * finish or is repairing itself first.
 */
function readiness(robot: RobotState): number {
  if (robot.workOrder !== undefined || robot.selfRepair !== undefined) {
    return 2;
  }
  return robot.arrival === undefined ? 0 : 1;
}

/** A Rover, the Robot that would take it on an Expedition, and what it would cost. */
interface Going {
  readonly rover: RoverState;
  /** None while every Robot is on an Expedition. */
  readonly robot: RobotState | undefined;
  readonly forecast: ExpeditionForecast;
}

/**
 * Which Rover would go on an Expedition of each of these types if it were
 * started now, with which Robot, and what it would cost the Rover. Each free
 * Rover is paired with the free Robot that would reach it soonest: the
 * readiest (see `readiness`), then the nearest, then the first in the base's
 * order. The pairs are ranked the same way, so that the nearest free Rover
 * goes. For each type, the first pair whose Rover would come back from it
 * goes; a Broken Rover, or one too worn for it, is passed over for one that
 * isn't. If none would come back, the first pair is given, with the Rover's
 * forecast saying so. Without a free Robot, the free Rovers are ranked in the
 * base's order. Nothing while every Rover is on an Expedition.
 */
function goingTogether(
  state: CampaignState,
  types: readonly ExpeditionType[],
): Going[] {
  const robots = freeRobots(state);
  const rovers = state.rovers.filter(({ id }) => !isRoverSpokenFor(state, id));
  const unbroken = rovers.filter((rover) => !isRoverBroken(rover));
  const pairs = (unbroken.length > 0 ? unbroken : rovers).map(
    (rover, order) => {
      const ranked = robots.map((robot, robotOrder) => ({
        robot,
        rank: [
          readiness(robot),
          distance(robot.position, rover.position),
          robotOrder,
        ],
      }));
      const best = ranked.reduce<(typeof ranked)[number] | undefined>(
        (chosen, candidate) =>
          chosen === undefined || before(candidate.rank, chosen.rank)
            ? candidate
            : chosen,
        undefined,
      );
      return {
        rover,
        robot: best?.robot,
        rank: [...(best?.rank.slice(0, 2) ?? []), order],
        forecasts: forecastExpeditions(state, rover, types),
      };
    },
  );
  const order = [...pairs].sort((a, b) =>
    before(a.rank, b.rank) ? -1 : before(b.rank, a.rank) ? 1 : 0,
  );
  const [first] = order;
  if (first === undefined) return [];
  return types.map((_, index): Going => {
    const pair =
      order.find((candidate) => candidate.forecasts[index]?.comesBack) ?? first;
    const forecast = pair.forecasts[index];
    if (forecast === undefined) throw new Error("A type went unforecast.");
    return { rover: pair.rover, robot: pair.robot, forecast };
  });
}

/** Whether one rank comes before another, comparing each place in turn. */
function before(a: readonly number[], b: readonly number[]): boolean {
  for (const [index, value] of a.entries()) {
    const other = b[index] ?? 0;
    if (value !== other) return value < other;
  }
  return false;
}

/** The Expedition a Robot is on, from the player starting it until it is over. */
export function expeditionOf(
  state: CampaignState,
  robotId: string,
): ExpeditionState | undefined {
  return state.expeditions.find((expedition) => expedition.robotId === robotId);
}

/** Ends an Expedition, taking it off the list of those under way. */
export function endExpedition(
  state: CampaignState,
  expedition: ExpeditionState,
): void {
  const crew = state.crew;
  const person = crew?.residents.find(
    (p) => p.fieldRoverId === expedition.roverId,
  );
  if (crew && person) {
    delete person.fieldRoverId;
    if (!expedition.recalled && expedition.stage === "unloading")
      crew.fieldEvidence =
        (crew.fieldEvidence ?? 0) + (expedition.stationId ? 2 : 1);
  }
  state.expeditions = state.expeditions.filter((each) => each !== expedition);
}

/**
 * Whether a Rover is out on an Expedition, from the Robot setting off in it
 * until it is back beside the stockpile: the cold of Night and parking pass
 * it by, as its own heater keeps it warm while it is driven.
 */
export function isRoverOnExpedition(
  state: CampaignState,
  roverId: string,
): boolean {
  return state.expeditions.some(
    (expedition) =>
      expedition.roverId === roverId &&
      (expedition.stage === "driving-out" ||
        expedition.stage === "away" ||
        expedition.stage === "driving-back"),
  );
}

/** Whether a Robot or Rover is away beyond the base, off the map. */
export function isAway(
  state: CampaignState,
  id: { readonly robotId: string } | { readonly roverId: string },
): boolean {
  return state.expeditions.some(
    (expedition) =>
      expedition.stage === "away" &&
      ("robotId" in id
        ? expedition.robotId === id.robotId
        : expedition.roverId === id.roverId),
  );
}

/**
 * Whether the Rover for an Expedition, or anything that will be done with
 * it, is spoken for: from the player starting it until it is over.
 */
export function isRoverSpokenFor(
  state: CampaignState,
  roverId: string,
): boolean {
  return state.expeditions.some((expedition) => expedition.roverId === roverId);
}

/** The type of an Expedition; a type gone from the catalogue is refused on loading. */
export function expeditionTypeOf(expedition: ExpeditionState): ExpeditionType {
  const { types } = catalogue.expeditions;
  return types.find(({ id }) => id === expedition.typeId) ?? types[0];
}

export function canProcessLoad(
  type: ExpeditionType,
  deposits: readonly { kindId: string }[],
): boolean {
  return (
    type.kind === "bulk-resource" &&
    !!type.revisit &&
    catalogue.expeditions.deposits.kinds.some(
      (k) =>
        k.expeditionTypeId === type.id &&
        deposits.some((d) => d.kindId === k.id),
    )
  );
}

export function bulkCargo(
  type: Extract<ExpeditionType, { kind: "bulk-resource" }>,
  processLoad = false,
): Extract<ExpeditionReward, { kind: "bulk-resource" }> {
  return {
    kind: type.kind,
    resourceId: type.resourceId,
    ...(processLoad && type.revisit
      ? { kilograms: type.revisit.kilograms, bonus: { ...type.revisit.bonus } }
      : { kilograms: type.kilograms }),
  };
}

/** What a type of Expedition brings back. */
export function expeditionReward(
  type: ExpeditionType,
  processLoad = false,
): ExpeditionReward {
  switch (type.kind) {
    case "outpost":
      return { kind: "outpost", label: type.label };
    case "science":
      return { kind: "science", science: type.science };
    case "bulk-resource":
      return bulkCargo(type, processLoad);
    case "landmark":
      return { ...type.reward };
  }
}

/** Whether a type of Expedition goes to a Landmark that has been surveyed already. */
export function isSurveyed(
  state: Pick<CampaignState, "surveyedLandmarkIds">,
  type: ExpeditionType,
): boolean {
  return (
    type.kind === "landmark" && state.surveyedLandmarkIds.includes(type.id)
  );
}

/**
 * The game-minutes an Expedition of a type is away with the Rover at a
 * Condition as it leaves the map: its type's time at full performance, and
 * as much longer as the Rover's performance has fallen, so twice as long at
 * half. Without end for a Broken Rover.
 */
export function awayMinutesAt(
  type: ExpeditionType,
  conditionPercent: number,
  resupply = false,
): number {
  const days = resupply
    ? catalogue.expeditions.resupply.awayEarthDays
    : type.awayEarthDays;
  return Math.round(
    (days * MINUTES_PER_EARTH_DAY) / roverPerformance({ conditionPercent }),
  );
}

/**
 * The game-minutes an Expedition is away, set once as its Rover leaves the
 * map, from the Rover's Condition then.
 */
export function awayMinutes(
  expedition: ExpeditionState,
  rover: Pick<RoverState, "conditionPercent">,
): number {
  return (
    awayMinutesAt(
      expeditionTypeOf(expedition),
      // No lower than its wear stops, so that the time always has an end.
      Math.max(rover.conditionPercent, WEAR_FLOOR_PERCENT),
      expedition.resupply,
    ) + (expedition.stationId ? MINUTES_PER_EARTH_DAY : 0)
  );
}

/** The Robot's working time to unload what an Expedition brought back, in game-minutes. */
export function unloadingMinutes(): number {
  return Math.round(catalogue.expeditions.unloadingHours * 60);
}

/**
 * Where a Rover leaves the map: just beyond the edge nearest to where it
 * stands, straight out from it. Ties go east, north, west, then south.
 */
export function exitPointFrom(position: GroundPosition): GroundPosition {
  const halfWidth = catalogue.map.widthMetres / 2;
  const halfDepth = catalogue.map.depthMetres / 2;
  const beyond = catalogue.rover.footprintRadiusMetres + BEYOND_EDGE_METRES;
  const edges = [
    {
      gap: halfWidth - position.x,
      point: { x: halfWidth + beyond, y: position.y },
    },
    {
      gap: halfDepth - position.y,
      point: { x: position.x, y: halfDepth + beyond },
    },
    {
      gap: position.x + halfWidth,
      point: { x: -halfWidth - beyond, y: position.y },
    },
    {
      gap: position.y + halfDepth,
      point: { x: position.x, y: -halfDepth - beyond },
    },
  ];
  return edges.reduce((best, edge) => (edge.gap < best.gap ? edge : best))
    .point;
}

/**
 * Where the Rover stops on its way back, for the Robot to unload: beside
 * the ice store, on the side it comes from, or turned aside as little as it
 * takes to stand clear of the stockpile's mat and the Regolith heap.
 */
export function returnSpot(
  state: { readonly stockpile: { readonly position: GroundPosition } },
  from: GroundPosition,
): GroundPosition {
  const stockpile = state.stockpile.position;
  const store = iceStoreGround(stockpile);
  const heap = regolithHeapGround(stockpile);
  const { footprintRadiusMetres } = catalogue.rover;
  return spotClearOf(
    [
      {
        position: stockpile,
        // With room for a Robot to work at the stockpile beside it.
        radiusMetres:
          catalogue.stockpile.footprintRadiusMetres +
          footprintRadiusMetres +
          catalogue.robot.workingGapMetres,
      },
      {
        position: heap.position,
        radiusMetres: heap.radiusMetres + footprintRadiusMetres,
      },
    ],
    store.position,
    store.radiusMetres +
      footprintRadiusMetres +
      catalogue.robot.workingGapMetres,
    Math.atan2(from.y - store.position.y, from.x - store.position.x),
  );
}

/**
 * Wears the Rover down by Dust for a game-minute of an Expedition, on
 * which it is driven all the way, out to the map edge, while it is away
 * and back; never below the wear's floor, so that it always comes back.
 */
export function wearRoverOnExpedition(rover: RoverState): void {
  rover.conditionPercent = Math.max(
    rover.conditionPercent - catalogue.rover.dustWearPercentPerDrivingHour / 60,
    Math.min(rover.conditionPercent, WEAR_FLOOR_PERCENT),
  );
}

/**
 * The Rover's Condition once it has been driven from one spot straight to
 * another, a game-minute at a time as a Robot drives it on an Expedition:
 * as fast as its Condition lets it go each game-minute, and worn by Dust
 * for each. Nothing if the wear takes it to 0% on the way. What stands in
 * its way isn't gone round, which would add a few metres at most.
 */
function conditionAfterDrive(
  from: GroundPosition,
  to: GroundPosition,
  conditionPercent: number,
): number {
  const { drivingSpeedMetresPerHour } = catalogue.rover;
  const wearPerMinute = catalogue.rover.dustWearPercentPerDrivingHour / 60;
  let { x, y } = from;
  let condition = conditionPercent;
  while (condition > 0) {
    const step =
      (drivingSpeedMetresPerHour *
        roverPerformance({ conditionPercent: condition })) /
      60;
    const dx = to.x - x;
    const dy = to.y - y;
    const gap = Math.sqrt(dx * dx + dy * dy);
    condition -= wearPerMinute;
    if (gap <= step) return Math.max(condition, 0);
    x += (dx / gap) * step;
    y += (dy / gap) * step;
  }
  return 0;
}

/**
 * What an Expedition of each of these types would cost a Rover if it were
 * started now: the Rover is driven off the nearest map edge, is away for as
 * long as its Condition as it leaves makes it, and is driven back to the ice
 * store, worn by Dust all the way. Starting one asks here whether the Rover
 * would come back, and what the Expeditions screen says beforehand is read
 * from here too, so that the two can't disagree.
 *
 * It counts the wear as the game does, game-minute by game-minute, so with
 * a clear way to the map edge and back the Rover comes back at this
 * Condition. A Structure to drive round, or anything else that wears the
 * Rover before it leaves the map, isn't forecast.
 */
export function forecastExpeditions(
  state: Pick<CampaignState, "stockpile" | "outposts">,
  rover: Pick<RoverState, "id" | "position" | "conditionPercent">,
  types: readonly ExpeditionType[],
): ExpeditionForecast[] {
  const exit = exitPointFrom(rover.position);
  const leaving = conditionAfterDrive(
    rover.position,
    exit,
    rover.conditionPercent,
  );
  const spot = returnSpot(state, exit);
  const wearPerMinute = catalogue.rover.dustWearPercentPerDrivingHour / 60;
  return types.map((type): ExpeditionForecast => {
    const lost = {
      typeId: type.id,
      roverId: rover.id,
      comesBack: false,
    } as const;
    if (leaving <= 0) return lost;
    const resupply =
      type.kind === "outpost" &&
      state.outposts.some(
        (p) => p.typeId === type.id && p.commissionedAtMinute !== undefined,
      );
    const away = awayMinutesAt(type, leaving, resupply);
    // It wears for every game-minute away but the one it leaves in, which
    // the drive out has already counted.
    const comingBack = leaving - (away - 1) * wearPerMinute;
    if (!(comingBack > 0)) return lost;
    const returnConditionPercent = conditionAfterDrive(exit, spot, comingBack);
    if (returnConditionPercent <= 0) return lost;
    return {
      typeId: type.id,
      roverId: rover.id,
      comesBack: true,
      awayMinutes: away,
      returnConditionPercent,
    };
  });
}

/**
 * What an Expedition of each type in the data catalogue would cost the
 * Rover that would go if it were started now, in the catalogue's order,
 * whether or not its Design is unlocked. None while every Rover is on an
 * Expedition, or if the base has no Rover.
 */
export function readExpeditionForecasts(
  state: CampaignState,
): ExpeditionForecast[] {
  return goingTogether(state, catalogue.expeditions.types).map(
    ({ forecast }) => forecast,
  );
}

/** The Expeditions under way, in the order they were started. */
export function readExpeditions(state: CampaignState): ExpeditionSnapshot[] {
  return state.expeditions.map((expedition) =>
    readExpedition(state, expedition),
  );
}

function readExpedition(
  state: CampaignState,
  expedition: ExpeditionState,
): ExpeditionSnapshot {
  const type = expeditionTypeOf(expedition);
  return {
    ...(state.crew?.residents.some(
      (p) => p.fieldRoverId === expedition.roverId,
    ) && {
      recallMapMinute: recallMapMinute(expedition, state.elapsedMinutes),
    }),
    ...(expedition.resupply && { resupply: true }),
    ...(expedition.stationFailed && { stationFailed: true }),
    ...(expedition.stationId && { stationId: expedition.stationId }),
    ...(expedition.recalled && { recalled: true }),
    robotId: expedition.robotId,
    roverId: expedition.roverId,
    stage: expedition.stage,
    exitPoint:
      expedition.exitPoint === undefined
        ? undefined
        : { ...expedition.exitPoint },
    returnSpot:
      expedition.exitPoint === undefined
        ? undefined
        : returnSpot(state, expedition.exitPoint),
    returnsAtMinute: expedition.returnsAtMinute,
    // As it was set once it has left; until then, what it would be if the
    // Rover left now.
    awayMinutes:
      expedition.awayMinutes ??
      awayMinutes(
        expedition,
        state.rovers.find(({ id }) => id === expedition.roverId) ?? {
          conditionPercent: 100,
        },
      ),
    typeId: type.id,
    label: type.label,
    reward: expeditionReward(type, expedition.processLoad),
  };
}

/** A Condition to the whole percent, as the panels show it: only a Broken one is 0%. */
function wholePercent(conditionPercent: number): string {
  if (conditionPercent <= 0) return "0%";
  return `${Math.min(Math.max(Math.round(conditionPercent), 1), 100)}%`;
}

/**
 * A type of Expedition within a sentence: "a Survey", "an Expedition for water
 * ice", or "an Expedition to the old landing site".
 */
function inWords(type: ExpeditionType): string {
  if (type.kind === "outpost") return "an Outpost delivery";
  if (type.kind === "science") return `a ${type.label}`;
  if (type.kind === "landmark") {
    return `an Expedition to the ${inSentence(type.label)}`;
  }
  const resource = catalogue.bulkResources.find(
    ({ id }) => id === type.resourceId,
  );
  return `an Expedition for ${inSentence(resource?.label ?? type.label)}`;
}

function refuse(
  reason: StartExpeditionRefusal,
  message: string,
): StartExpeditionResult {
  return { ok: false, reason, message };
}
