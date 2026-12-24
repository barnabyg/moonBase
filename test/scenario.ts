import {
  createCampaign,
  type Campaign,
  type GameEvent,
  type GroundPosition,
  type Snapshot,
} from "../src/simulation";

/** A span of game time, written the way a game situation reads. */
export interface Duration {
  readonly earthDays?: number;
  readonly hours?: number;
  readonly minutes?: number;
}

export const DEFAULT_SEED = 20261025;

export function toGameMinutes(duration: Duration): number {
  return (
    (duration.earthDays ?? 0) * 24 * 60 +
    (duration.hours ?? 0) * 60 +
    (duration.minutes ?? 0)
  );
}

export interface Scenario {
  readonly campaign: Campaign;
  advance(duration: Duration): Scenario;
  /** Plans a Construction, failing the test if the placement is refused. */
  plan(structureTypeId: string, position: GroundPosition): Scenario;
  readonly state: Snapshot;
}

/** Starts a Campaign for a scenario test: given a seed, advance time, then read the state. */
export function scenario(seed: number = DEFAULT_SEED): Scenario {
  return scenarioOf(createCampaign({ seed }));
}

/** A scenario test of a Campaign already under way, such as one loaded from a save. */
export function scenarioOf(campaign: Campaign): Scenario {
  const self: Scenario = {
    campaign,
    advance(duration) {
      campaign.advance(toGameMinutes(duration));
      return self;
    },
    plan(structureTypeId, position) {
      const result = campaign.planConstruction({ structureTypeId, position });
      if (!result.ok)
        throw new Error(`Planning was refused: ${result.message}`);
      return self;
    },
    get state() {
      return campaign.snapshot();
    },
  };
  return self;
}

/** Advance by whole hours until every planned Construction is commissioned. */
export function buildAll(game: Scenario, limitDays = 10): Scenario {
  for (let hours = 0; game.state.constructions.length > 0; hours++) {
    if (hours > limitDays * 24)
      throw new Error("The Constructions never finished.");
    game.advance({ hours: 1 });
  }
  return game;
}

/** Record each game-minute of Construction, including the final commissioning. */
export function buildMinuteByMinute(game: Scenario): Snapshot[] {
  const states: Snapshot[] = [];
  for (let minute = 0; minute < 5 * 24 * 60; minute++) {
    states.push(game.advance({ minutes: 1 }).state);
    if (game.state.constructions.length === 0) return states;
  }
  throw new Error("The Constructions never finished.");
}

/** Advance to the next start of the given part of the Lunation. */
export function runUntil(game: Scenario, part: "daylight" | "night"): void {
  do {
    game.advance({ minutes: game.state.lunation.minutesRemaining });
  } while (game.state.lunation.part !== part);
}

/** Advance to the given number of game-minutes before Night. */
export function untilBeforeNight(campaign: Campaign, minutes: number): void {
  const { lunation } = campaign.snapshot();
  if (lunation.part !== "daylight") throw new Error("expected Daylight");
  campaign.advance(lunation.minutesRemaining - minutes);
}

/** Skip to the requested event, collecting all events along the way. */
export function skipUntil(
  game: Scenario,
  kind: GameEvent["kind"],
): GameEvent[] {
  const events: GameEvent[] = [];
  for (let skips = 0; !events.some((event) => event.kind === kind); skips++) {
    if (skips > 200) throw new Error(`No ${kind} event came.`);
    events.push(...game.campaign.advanceToNextEvent());
  }
  return events;
}

/** Advance one game-minute at a time so no later events are included. */
export function advanceUntil(
  campaign: Campaign,
  kind: GameEvent["kind"],
  limitHours = 48,
): GameEvent[] {
  const events: GameEvent[] = [];
  for (let minutes = 0; !events.some((event) => event.kind === kind);) {
    if (minutes++ > limitHours * 60) throw new Error(`No ${kind} event came.`);
    events.push(...campaign.advance(1));
  }
  return events;
}

export function plan(
  campaign: Campaign,
  structureTypeId: string,
  position: GroundPosition,
): string {
  const result = campaign.planConstruction({ structureTypeId, position });
  if (!result.ok) throw new Error(result.message);
  return result.constructionId;
}
