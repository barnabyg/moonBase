import { processOrganics } from "./nutrient-recovery";
import { runCrop, nextRound } from "./crops";
import type { CampaignState } from "./campaign";
import { structurePerformance } from "./condition";
import { type StructureState, findStructureType } from "./construction";
import type { GameEvent, GreenhouseRoundLoss } from "./events";
import { batchMinutes, loseRound, workRound } from "./rounds";

// A Greenhouse's rounds of growing. It is a Plant, for its water: its recipe takes
// it a batch at a time, keeps the reserve, and is counted by the forecasts, like
// any other's. Its power it draws as a Structure does, by day and at Night, rather
// than on what is left over (see `supplyPower`). What it has that no Plant does is
// here: a round that a shortage loses (see `rounds.ts`).

/** Whether a Structure is a Greenhouse. */
export function isGreenhouse(
  structure: Pick<StructureState, "structureTypeId">,
): boolean {
  return findStructureType(structure.structureTypeId)?.growing !== undefined;
}

/**
 * Runs every Greenhouse's round for a game-minute, once its Plant has worked. One
 * that had its water and power adds its performance's share of the game-minute.
 * Once the round has its length, its Science is added to the base's, and the next
 * starts with anything grown beyond it. One short of either, or switched off, loses
 * what it has grown. A Broken one keeps it, as a Plant's batch waits for its repair.
 */
export function runGreenhouses(
  state: CampaignState,
  rates: ReadonlyMap<string, number>,
  loseHarvestAt?: string,
): GameEvent[] {
  processOrganics(state);
  return state.structures.flatMap((structure): GameEvent[] => {
    const growing = findStructureType(structure.structureTypeId)?.growing;
    if (growing === undefined) return [];
    if (structure.crop && structure.crop.mode !== "science")
      return runCrop(
        state,
        structure,
        structure.crop,
        rates.get(structure.id) ?? 0,
        whyTheRoundIsLost(structure),
        structure.id === loseHarvestAt,
      );
    if (structure.powered) {
      const completed = workRound(
        state,
        structure,
        growing,
        "growingMinutes",
        structurePerformance(structure),
      );
      if (completed && structure.crop?.next)
        nextRound(structure, structure.crop);
      return completed
        ? [
            {
              kind: "greenhouse-round-completed",
              atMinute: state.elapsedMinutes,
              structureId: structure.id,
              structureTypeId: structure.structureTypeId,
              science: growing.science,
            },
          ]
        : [];
    }
    const reason = whyTheRoundIsLost(structure);
    if (reason === undefined) return [];
    const lost = loseRound(
      structure,
      "growingMinutes",
      batchMinutes(structure),
    );
    if (structure.crop?.next) nextRound(structure, structure.crop);
    return lost
      ? [
          {
            kind: "greenhouse-round-lost",
            atMinute: state.elapsedMinutes,
            structureId: structure.id,
            structureTypeId: structure.structureTypeId,
            reason,
          },
        ]
      : [];
  });
}

/** What a Greenhouse that didn't grow this game-minute lost its round to, if it did. */
function whyTheRoundIsLost(
  structure: StructureState,
): GreenhouseRoundLoss | undefined {
  switch (structure.plantStop?.reason) {
    case "no-input":
      return "water";
    case "no-power":
    case "night":
      return "power";
    case "switched-off":
      return "switched-off";
    default:
      return undefined;
  }
}
