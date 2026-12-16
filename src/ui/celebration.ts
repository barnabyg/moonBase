import type { GameLoop } from "../game/loop";
import type { Campaign, GameEvent } from "../simulation";
import { setText } from "./dom";
import { findCelebration } from "./celebration-text";

export interface CelebrationScreen {
  /** Hears the events of a game-minute, and celebrates if they reach the last outstanding goal in Acts 1–4 or all eight Acts. */
  hear(events: readonly GameEvent[]): void;
}

/**
 * The celebration, shown over everything at the end of Acts 4 and 8: it
 * pauses the game while it is open, and Carry on closes it and sets the game
 * going again at the speed it had. A Campaign loaded with the Milestone already
 * reached isn't celebrated again, as nothing reaches it then.
 */
export function createCelebrationScreen(
  container: HTMLElement,
  loop: Pick<GameLoop, "speed" | "setSpeed">,
  campaign: Pick<Campaign, "snapshot">,
  planArrival: () => void,
): CelebrationScreen {
  const dialog = document.createElement("dialog");
  dialog.className = "celebration";
  dialog.setAttribute("aria-labelledby", "celebration-title");

  const title = document.createElement("h2");
  title.id = "celebration-title";
  const text = document.createElement("p");

  const carryOn = document.createElement("button");
  carryOn.type = "button";
  carryOn.textContent = "Carry on";
  carryOn.addEventListener("click", () => {
    dialog.close();
  });

  const plan = document.createElement("button");
  plan.type = "button";
  plan.textContent = "Plan first arrival";
  plan.addEventListener("click", () => {
    dialog.close();
    planArrival();
  });
  dialog.append(title, text, carryOn, plan);
  container.append(dialog);

  // The speed to go back to, once it is closed by Carry on or by Escape.
  let speedBefore: string | undefined;
  dialog.addEventListener("close", () => {
    if (speedBefore !== undefined) loop.setSpeed(speedBefore);
    speedBefore = undefined;
  });

  return {
    hear(events) {
      if (!events.some(({ kind }) => kind === "milestone-reached")) return;
      const s = campaign.snapshot();
      const celebration = findCelebration(events, s.milestones.reachedIds);
      if (celebration === undefined || dialog.open) return;

      plan.hidden =
        s.milestones.reachedIds.includes("first-crew") ||
        s.crew.bookings.length > 0 ||
        !s.structures.some((t) => t.vault);
      setText(title, celebration.title);
      setText(text, celebration.text);
      speedBefore = loop.speed.id;
      loop.setSpeed("paused");
      dialog.showModal();
    },
  };
}
