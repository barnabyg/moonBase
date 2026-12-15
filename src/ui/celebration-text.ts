import { catalogue } from "../catalogue";
import type { GameEvent } from "../simulation";

export interface Celebration {
  readonly title: string;
  readonly text: string;
}

/** Celebrate the transition only on the tick that completes Acts 1–4, in any order. */
export function findCelebration(
  events: readonly GameEvent[],
  reachedIds: readonly string[],
): Celebration | undefined {
  let changed = false;
  for (const { id, celebration } of catalogue.milestones) {
    if (!reachedIds.includes(id)) return;
    if (
      events.some((e) => e.kind === "milestone-reached" && e.milestoneId === id)
    )
      changed = true;
    if (celebration) return changed ? celebration : undefined;
  }
}
