import type { ExpeditionSnapshot } from "../simulation";
import { setText } from "./dom";
import {
  describeExpeditionLeg,
  describeExpeditionProgress,
  EXPEDITION_LEG_LABELS,
  EXPEDITION_LEGS,
  expeditionPercent,
  readExpeditionProgress,
  type ExpeditionSurroundings,
} from "./expedition-track-text";

export interface ExpeditionTrack {
  /** The track, for a card to hold. */
  readonly element: HTMLElement;
  /** Shows how far along its legs an Expedition is. */
  update(
    expedition: ExpeditionSnapshot,
    surroundings: ExpeditionSurroundings,
  ): void;
}

/**
 * The progress track of one Expedition (#356): its legs side by side, out,
 * away and back, each a bar that fills as the Rover goes along it, with a
 * mark where it is and, under each, how long is left. Whoever can't see it
 * hears the same from the progress bar's text. Every line of it is one line
 * high whatever it says, so that the card holding it keeps its height as the
 * track moves.
 */
export function createExpeditionTrack(): ExpeditionTrack {
  const element = document.createElement("div");
  element.className = "expedition-track";
  element.setAttribute("role", "progressbar");
  element.setAttribute("aria-label", "Expedition progress");
  element.setAttribute("aria-valuemin", "0");
  element.setAttribute("aria-valuemax", "100");
  const legs = EXPEDITION_LEGS.map((leg) => {
    const item = document.createElement("div");
    item.className = "expedition-track__leg";
    item.dataset["leg"] = leg;
    const bar = document.createElement("span");
    bar.className = "expedition-track__bar";
    const fill = document.createElement("span");
    fill.className = "expedition-track__fill";
    bar.append(fill);
    const label = document.createElement("span");
    label.className = "expedition-track__label";
    label.textContent = EXPEDITION_LEG_LABELS[leg];
    const note = document.createElement("span");
    note.className = "expedition-track__note";
    item.append(bar, label, note);
    element.append(item);
    return { leg, item, fill, note };
  });

  return {
    element,
    update(expedition, surroundings) {
      const progress = readExpeditionProgress(expedition, surroundings);
      setAttribute(element, "aria-valuenow", `${expeditionPercent(progress)}`);
      setAttribute(
        element,
        "aria-valuetext",
        describeExpeditionProgress(expedition, progress),
      );
      const underWay = EXPEDITION_LEGS.indexOf(progress.leg);
      for (const [order, { leg, item, fill, note }] of legs.entries()) {
        const state =
          order < underWay
            ? "done"
            : order > underWay
              ? "to-come"
              : "under-way";
        if (item.dataset["state"] !== state) item.dataset["state"] = state;
        // To a tenth of a percent, so that it is set no more often than it shows.
        const width = `${(progress.along[leg] * 100).toFixed(1)}%`;
        if (fill.style.width !== width) fill.style.width = width;
        setText(note, describeExpeditionLeg(leg, expedition, progress));
      }
    },
  };
}

/** Changes an attribute only when it differs, to spare the browser needless work. */
function setAttribute(element: HTMLElement, name: string, value: string): void {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value);
}
