import type { Renderer, ScreenPoint } from "../render/renderer";
import type { FoundPlace } from "../render/found-place-views";
import type { Snapshot } from "../simulation";
import { describeFoundDeposit } from "./deposits-text";
import { setText } from "./dom";
import { describeFoundSite } from "./observing-sites-text";

export function createPlaceTooltip(container: HTMLElement, renderer: Renderer) {
  const tip = document.createElement("div");
  tip.className = "place-tooltip";
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  container.append(tip);

  let pointer: ScreenPoint | undefined;
  function clear(): void {
    pointer = undefined;
    tip.hidden = true;
  }
  const { canvas } = renderer;
  canvas.addEventListener("pointerleave", clear);
  canvas.addEventListener("pointerdown", clear);
  canvas.addEventListener("pointermove", (event) => {
    if (event.buttons || event.pointerType === "touch") return;
    const { clientX: x, clientY: y } = event;
    pointer = { x, y };
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
    tip.classList.toggle("place-tooltip--left", x > window.innerWidth / 2);
    tip.classList.toggle("place-tooltip--above", y > window.innerHeight / 2);
  });

  // The camera can move under a stationary pointer.
  function description({
    deposits,
    observingSites,
  }: Snapshot): string | undefined {
    if (!pointer || (!deposits.length && !observingSites.length)) return;
    const point = renderer.pickGround(pointer.x, pointer.y);
    if (!point) return;
    const contains = ({ position, radiusMetres }: FoundPlace) =>
      Math.hypot(position.x - point.x, position.y - point.y) <= radiusMetres;
    const deposit = deposits.find(contains);
    if (deposit) return describeFoundDeposit(deposit);
    const site = observingSites.find(contains);
    if (site) return describeFoundSite(site);
  }

  return {
    update(snapshot: Snapshot) {
      const text = description(snapshot);
      if (text !== undefined) setText(tip, text);
      if (tip.hidden !== (text === undefined)) tip.hidden = text === undefined;
    },
  };
}
