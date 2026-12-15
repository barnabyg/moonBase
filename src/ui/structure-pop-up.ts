import type { Renderer } from "../render/renderer";
import type { Snapshot } from "../simulation";
import { onClick } from "./click";
import { setText } from "./dom";
import { holdHeight } from "./hold";
import type { ChoiceResult } from "./refusal";
import { createStatLine, type StatLine } from "./stat";
import {
  createStructureControls,
  type StructureChoices,
  type StructureControls,
} from "./structure-controls";
import {
  popUpFor,
  structureDetails,
  type DetailLine,
  type StructureLink,
} from "./structure-details";

/** How far the pop-up stands to the side of the Structure, in pixels. */
const OFFSET_PX = 28;
/** How close the pop-up comes to the edge of the screen, in pixels. */
const EDGE_PX = 12;
/** How close it comes to the top, below the top bar, in pixels. */
const TOP_PX = 76;

export interface StructurePopUp {
  /**
   * Opens it for a Structure, or switches it to that one, as clicking the
   * Structure on the map does.
   */
  open(structureId: string): void;
  focus(): void;
  /** Shows the latest snapshot, beside where the Structure was last drawn. Call after drawing the frame. */
  update(snapshot: Snapshot): void;
  /** Closes it, for a Campaign loaded in place of the last, which may give the same ids to other Structures. */
  startAfresh(): void;
}

/** The lines and controls built for the Structure the pop-up is open for. */
interface BuiltPopUp {
  readonly structureId: string;
  readonly structureTypeId: string;
  readonly lines: Map<string, StatLine>;
  controls: StructureControls | undefined;
}

/**
 * The pop-up beside a Structure the player clicks on the map, commissioned,
 * under Construction or being dismantled: what it is and does, the state
 * it is in, and the same controls as its entry in the Base panel, with
 * "Dismantle", which only it has. It
 * updates live while open. Clicking another Structure switches to it;
 * clicking empty ground, pressing Esc or its close button closes it, and
 * so does the Structure going, once dismantled. Dragging to move the
 * camera isn't a click, and while a Structure is being placed, a click
 * places it rather than opening the pop-up. Without a view of the map, as
 * when the browser can't draw it, it opens only when asked to, and stands
 * in the middle of the screen.
 */
export function createStructurePopUp(
  container: HTMLElement,
  campaign: StructureChoices,
  showResult: (result: ChoiceResult) => void,
  view:
    | Pick<Renderer, "canvas" | "pickStructure" | "structureOnScreen">
    | undefined,
  isPlacing: () => boolean,
): StructurePopUp {
  const popUp = document.createElement("section");
  popUp.className = "structure-pop-up";
  popUp.setAttribute("role", "dialog");
  popUp.hidden = true;
  const head = document.createElement("header");
  head.className = "structure-pop-up__head";
  const title = document.createElement("h2");
  title.className = "structure-pop-up__title";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "screen__close structure-pop-up__close";
  close.setAttribute("aria-label", "Close");
  close.title = "Close (Esc)";
  close.textContent = "×";
  head.append(title, close);
  const description = document.createElement("p");
  description.className = "structure-pop-up__description";
  const lines = document.createElement("div");
  lines.className = "structure-pop-up__lines";
  // Buttons to switch to the other Structures on the same spot, such as
  // the Regolith shielding over a Habitat.
  const links = document.createElement("div");
  links.className = "structure-pop-up__links";
  links.hidden = true;
  const actions = document.createElement("div");
  actions.className = "structure-pop-up__actions";
  popUp.append(head, description, lines, links, actions);
  container.append(popUp);

  /** The Structure the pop-up is open for, if it is open. */
  let openStructureId: string | undefined;
  let built: BuiltPopUp | undefined;
  let latest: Snapshot | undefined;
  /** The ids of the Structures the links switch to, as shown. */
  let linked = "";

  function hide(): void {
    openStructureId = undefined;
    built = undefined;
    popUp.hidden = true;
    lines.replaceChildren();
    links.replaceChildren();
    links.hidden = true;
    linked = "";
    actions.replaceChildren();
  }

  /** Opens the pop-up for a Structure, or switches it to that one. */
  function open(structureId: string): void {
    openStructureId = structureId;
    if (latest !== undefined) {
      show(latest);
      place(structureId);
    }
  }

  /** Shows a button for each Structure to switch to, changing the page only when they change. */
  function showLinks(switchTo: readonly StructureLink[]): void {
    const ids = switchTo.map(({ structureId }) => structureId).join(" ");
    if (ids === linked) return;
    linked = ids;
    links.replaceChildren(
      ...switchTo.map(({ structureId, title: name }) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "panel-button";
        button.textContent = `${name} ›`;
        button.title = `Show the ${name.toLowerCase()} instead`;
        button.addEventListener("click", () => {
          open(structureId);
        });
        return button;
      }),
    );
    links.hidden = switchTo.length === 0;
  }

  /** Builds the pop-up afresh for a Structure, with a line for each of its type's. */
  function build(
    structureId: string,
    structureTypeId: string,
    detailLines: readonly DetailLine[],
  ): BuiltPopUp {
    lines.replaceChildren();
    actions.replaceChildren();
    // As tall as it has been for this Structure, so that it stays put beside
    // it as its lines change at high game speed; its lines are held too.
    holdHeight(popUp, structureId);
    const statLines = new Map<string, StatLine>();
    // A line's bar means the same whatever stage the Structure is at.
    for (const { label, meter } of detailLines) {
      const line = createStatLine(label, label, meter);
      statLines.set(label, line);
      lines.append(line.element);
    }
    return {
      structureId,
      structureTypeId,
      lines: statLines,
      controls: undefined,
    };
  }

  function show(snapshot: Snapshot): void {
    if (openStructureId === undefined) return;
    const details = structureDetails(snapshot, openStructureId);
    if (details === undefined) {
      hide();
      return;
    }
    if (
      built?.structureId !== details.structureId ||
      built.structureTypeId !== details.structureTypeId ||
      details.lines.some(({ label }) => !built?.lines.has(label))
    ) {
      built = build(
        details.structureId,
        details.structureTypeId,
        details.lines,
      );
      setText(title, details.title);
      popUp.setAttribute("aria-label", details.title);
      setText(description, details.description);
    }
    for (const line of details.lines) {
      const statLine = built.lines.get(line.label);
      if (statLine === undefined) continue;
      statLine.show(line.stat);
      statLine.fill(line.fraction);
      statLine.warn(line.warning === true);
      statLine.element.classList.toggle("stat--low", line.low === true);
      // In full on hover, for when it is too long for the pop-up.
      const text =
        line.stat.note === undefined
          ? line.stat.value
          : `${line.stat.value} · ${line.stat.note}`;
      if (statLine.element.title !== text) statLine.element.title = text;
    }
    showLinks(details.switchTo);
    const { commissioned } = details;
    if (commissioned !== undefined && built.controls === undefined) {
      built.controls = createStructureControls(
        commissioned,
        campaign,
        showResult,
        { withDismantle: true },
      );
      actions.append(...built.controls.elements);
    }
    if (commissioned !== undefined) {
      built.controls?.update(snapshot, commissioned);
    }
    actions.hidden = commissioned === undefined;
    popUp.hidden = false;
  }

  /** Places the pop-up beside where the Structure is drawn, on the screen. */
  function place(structureId: string): void {
    const bounds = container.getBoundingClientRect();
    const width = popUp.offsetWidth;
    const height = popUp.offsetHeight;
    if (view === undefined) {
      const middle = `translate(${Math.round((bounds.width - width) / 2)}px, ${TOP_PX}px)`;
      if (popUp.style.transform !== middle) popUp.style.transform = middle;
      return;
    }
    const at = view.structureOnScreen(structureId);
    if (at === undefined) return;
    const x = at.x - bounds.left;
    const y = at.y - bounds.top;
    // To the right of it, or to the left where there is no room.
    let left = x + OFFSET_PX;
    if (left + width > bounds.width - EDGE_PX) left = x - OFFSET_PX - width;
    left = clamp(left, EDGE_PX, bounds.width - EDGE_PX - width);
    const top = clamp(y - height / 2, TOP_PX, bounds.height - EDGE_PX - height);
    const transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    if (popUp.style.transform !== transform) popUp.style.transform = transform;
  }

  close.addEventListener("click", hide);
  // Esc closes it only when nothing else wants it: placing a Structure
  // cancels instead, and a screen open over the map closes first.
  window.addEventListener("keydown", (event) => {
    if (
      event.key === "Escape" &&
      openStructureId !== undefined &&
      !event.defaultPrevented &&
      !isPlacing() &&
      document.querySelector("dialog[open]") === null
    ) {
      hide();
    }
  });
  if (view !== undefined) {
    onClick(
      view.canvas,
      (event) => {
        if (event.button !== 0) return;
        const clicked = view.pickStructure(event.clientX, event.clientY);
        if (clicked === undefined) {
          hide();
          return;
        }
        open(latest === undefined ? clicked : popUpFor(latest, clicked));
      },
      // A click while placing a Structure places it.
      () => !isPlacing(),
    );
  }

  return {
    open,
    focus() {
      close.focus();
    },
    update(snapshot) {
      latest = snapshot;
      show(snapshot);
      if (openStructureId !== undefined) place(openStructureId);
    },
    startAfresh() {
      hide();
    },
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}
