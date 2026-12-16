import { catalogue } from "../catalogue";
import type { GameEvent } from "../simulation";

export interface Celebration {
  readonly title: string;
  readonly text: string;
}

/** Celebrate the transition only on the tick that completes each group of Acts, in any order. */
export function findCelebration(
  events: readonly GameEvent[],
  reachedIds: readonly string[],
): Celebration | undefined {
  let result: Celebration | undefined;
  let changed = false;
  for (const { id, celebration } of catalogue.milestones) {
    if (!reachedIds.includes(id)) break;
    if (
      events.some((e) => e.kind === "milestone-reached" && e.milestoneId === id)
    )
      changed = true;
    if (celebration && changed) result = celebration;
  }
  return result;
}
