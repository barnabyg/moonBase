import { localShare } from "./fabrication";
import { catalogue, type StructureType } from "../catalogue";
import { formatDepositFor } from "./deposits-text";
import { formatSiteFor } from "./observing-sites-text";
import type { Renderer } from "../render/renderer";
import {
  batteryBankKind,
  canShieldBatteryBanks,
  hasDesignsFor,
  isInBuildMenu,
  nextSolarArray,
  SOLAR_ARRAY_ID,
  solarArraysInStock,
  structuresInTheWay,
  type Campaign,
  type GroundPosition,
  type Snapshot,
  findStructureType,
} from "../simulation";
import { describeBuild, describeStructure, designOf } from "./describe";
import { onClick } from "./click";
import { setText } from "./dom";
import { formatInTheWay } from "./keep-clear-text";
import { inSentence } from "./labels";
import { createPanelSection } from "./panel-section";
import {
  BUILDABLE_NOW_MEANING,
  buildableNow,
  groupBuildOptions,
  type BuildOptionStock,
} from "./build-menu-text";

export interface BuildMenu {
  cancelPlacement(): void;
  focus(id: string): void;
  update(snapshot: Snapshot): void;
  /** Whether the player is placing a Structure, so that a click on the map plans it. */
  isPlacing(): boolean;
}

/**
 * The build menu. It lists the Structures in the groups the Base panel
 * uses, by what they are for, each of which the player can fold away, and
 * dims one whose Components aren't in the base's stock, so that what can be
 * built now stands out. Hovering over a Structure says what it does. Once
 * Whipple shielding is unlocked, a tick in the Power group puts the battery
 * banks planned from then on, of either size, in a Whipple-shielded cabinet. The
 * player picks one, moves its translucent preview over the map, and clicks
 * to plan a Construction there. A Structure whose Design isn't unlocked
 * isn't offered until it is, nor a group until it offers one. The menu only
 * sends the plan to the Campaign; the simulation decides whether it is
 * allowed.
 */
export function createBuildMenu(
  container: HTMLElement,
  campaign: Campaign,
  renderer: Renderer,
): BuildMenu {
  const panel = document.createElement("aside");
  panel.className = "build-menu";
  panel.setAttribute("aria-label", "Build menu");
  const options = document.createElement("div");
  options.className = "build-menu__groups";
  const hint = document.createElement("p");
  hint.className = "build-menu__hint";
  hint.setAttribute("role", "status");
  hint.setAttribute("aria-label", "Placement");
  panel.append(options, hint);
  container.append(panel);

  let placing: StructureType | undefined;
  /** Where the next take-off or landing blasts Plume Ejecta, as of the latest snapshot. */
  let plumeEjecta: Snapshot["plumeEjecta"];
  /** The commissioned Structures, as of the latest snapshot. */
  let structures: Snapshot["structures"] = [];
  /** The observing sites Surveys have found, as of the latest snapshot. */
  let observingSites: Snapshot["observingSites"] = [];
  /** The Deposits Surveys have found, as of the latest snapshot. */
  let deposits: Snapshot["deposits"] = [];
  /** How many more of each Structure the base's stock can supply, as of the latest snapshot. */
  const available = new Map<string, number>();
  /** What each Structure's badge shows, as of the latest snapshot. */
  const stocks = new Map<string, BuildOptionStock>();
  // A solar array is planned as one, and its parts decide its kind; a
  // battery bank's cabinet is the tick under them.
  const offered = catalogue.structureTypes.filter(isInBuildMenu);
  /** What the next solar array will be, as of the latest snapshot. */
  let nextArray = "";
  /** The latest snapshot, to show a change of cabinet at once. */
  let latest: Snapshot | undefined;
  /** Whether a battery bank is to be planned in a Whipple-shielded cabinet. */
  let shielded = false;
  /** What planning a Structure from the build menu makes of it now. */
  const kindOf = (type: StructureType): StructureType =>
    batteryBankKind(type, shielded, latest?.unlockedDesignIds ?? []);
  // Each group keeps its place and each Structure its place in it, whatever
  // the stock, so that a button never moves under the pointer.
  const groups = groupBuildOptions(offered).map((group) => {
    const section = createPanelSection(`build:${group.id}`, group.label);
    section.element.classList.add("build-group");
    const grid = document.createElement("div");
    grid.className = "build-menu__options";
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", group.label);
    section.body.append(grid);
    options.append(section.element);
    return { section, grid, types: group.types };
  });
  // The cabinet is a choice for both sizes of battery bank, so it goes
  // under them in their group rather than on either.
  const shielding = document.createElement("label");
  shielding.className = "build-menu__choice";
  shielding.hidden = true;
  const shieldingBox = document.createElement("input");
  shieldingBox.type = "checkbox";
  shieldingBox.title =
    "Plans battery banks of either size in a Whipple-shielded cabinet, which takes a quarter of the wear from Micrometeorites, for more mass and money. Banks already planned or built keep their cabinet.";
  shielding.append(shieldingBox, " Whipple-shielded cabinet");
  shieldingBox.addEventListener("change", () => {
    shielded = shieldingBox.checked;
    if (latest !== undefined) update(latest);
    if (placing !== undefined) startPlacing(placing);
  });
  groups
    .find(({ types }) => types.some((type) => type.batteryBank !== undefined))
    ?.section.body.append(shielding);
  const buttons = groups.flatMap(({ grid, types }) =>
    types.map((type) => {
      const button = document.createElement("button");
      button.type = "button";
      // What it does, on hover, so that the choice needs no other screen.
      button.title = [
        type.massDriver ? undefined : designOf(type.designId)?.description,
        describeStructure(type),
        describeBuild(type),
      ]
        .filter((text) => text !== undefined)
        .join(" ");
      const name = document.createElement("span");
      name.textContent = type.label;
      // Show the source when the stock is shared with repairs.
      const stock = document.createElement("span");
      stock.className = "build-menu__stock";
      const count = document.createElement("span");
      const meaning = document.createElement("span");
      if (type.massDriver) button.classList.add("build-menu__option--driver");
      else meaning.className = "visually-hidden";
      stock.append(count, meaning);
      button.append(name, " ", stock);
      button.addEventListener("click", () => {
        if (placing === type) stopPlacing("");
        else startPlacing(type);
      });
      grid.append(button);
      return { type, button, stock, count, meaning };
    }),
  );

  function showPlacing(): void {
    for (const { type, button } of buttons) {
      button.setAttribute("aria-pressed", String(placing === type));
    }
  }

  function startPlacing(type: StructureType): void {
    placing = type;
    showPlacing();
    const kind = kindOf(type);
    setText(
      hint,
      `Click the map to place the ${inSentence(kind.label)}. Right-click or press Esc to cancel.${type.id === SOLAR_ARRAY_ID ? nextArray : ""}${kind.id === "field-station" ? " Within 40 m of a known Deposit centre. Needs a power cable, 1 kW, Regolith cover, 1 vault section and 1 airlock. Pack 1 spare Component per extended visit." : ""}${stockWarning(kind)}`,
    );
  }

  /** Warns that a Structure's Construction will wait, because the base's stock can't supply it. */
  function stockWarning(type: StructureType): string {
    return (available.get(type.id) ?? 0) > 0
      ? ""
      : " Its Components aren't in the base's stock, so its Construction will wait for them.";
  }

  /** Warns that a Structure placed here would be worn down by Plume Ejecta. */
  function plumeWarning(type: StructureType, position: GroundPosition): string {
    return plumeEjecta !== undefined &&
      Math.hypot(
        position.x - plumeEjecta.position.x,
        position.y - plumeEjecta.position.y,
      ) <
        plumeEjecta.radiusMetres + type.footprintRadiusMetres
      ? " Plume Ejecta from the Lander's take-offs and landings will wear it down here."
      : "";
  }

  /**
   * Says what, within the radius a Structure must be kept clear within, would
   * stop it working here, or that nothing would.
   */
  function keepClearWarning(type: StructureType, at: GroundPosition): string {
    const words = formatInTheWay(type.id, at, structures);
    if (words === undefined) return "";
    return structuresInTheWay(type.id, at, structures).length === 0
      ? ` Nothing stops it working here: ${words}.`
      : ` It won't work here: ${words}.`;
  }

  /**
   * Says whether a telescope a site suits would stand on one here, or an
   * extraction plant on a Deposit.
   */
  function siteNote(type: StructureType, at: GroundPosition): string {
    const words =
      formatSiteFor(type.id, at, observingSites) ??
      formatDepositFor(type.id, at, deposits);
    return words === undefined
      ? ""
      : ` ${words.charAt(0).toUpperCase()}${words.slice(1)}.`;
  }

  function stopPlacing(message: string): void {
    placing = undefined;
    showPlacing();
    renderer.showPlacementPreview(undefined);
    setText(hint, message);
  }

  /** Previews the Structure under the pointer and says whether it may go there. */
  function preview(
    clientX: number,
    clientY: number,
  ): { type: StructureType; position: GroundPosition } | undefined {
    if (placing === undefined) return undefined;
    const kind = kindOf(placing);
    const position = renderer.pickGround(clientX, clientY);
    if (position === undefined) {
      renderer.showPlacementPreview(undefined);
      return undefined;
    }
    const check = campaign.checkPlacement({
      structureTypeId: kind.id,
      position,
    });
    // Shown where it would stand, such as centred on the Habitat it shields.
    const at = check.ok ? check.position : position;
    const rule = placing.keepClear;
    renderer.showPlacementPreview({
      structureTypeId: kind.id,
      position: at,
      allowed: check.ok,
      plumeEjecta,
      ...(rule === undefined
        ? {}
        : {
            keepClear: {
              radiusMetres: rule.radiusMetres,
              inTheWay: structuresInTheWay(placing.id, at, structures).map(
                (other) => ({
                  position: other.position,
                  footprintRadiusMetres:
                    findStructureType(other.structureTypeId)
                      ?.footprintRadiusMetres ?? 1,
                }),
              ),
            },
          }),
    });
    setText(
      hint,
      check.ok
        ? `Click to place the ${inSentence(kind.label)} here.${check.stationPreview ? " " + check.stationPreview : ""}${keepClearWarning(kind, at)}${siteNote(kind, at)}${plumeWarning(kind, check.position)}${placing.id === SOLAR_ARRAY_ID ? nextArray : ""}${stockWarning(kind)}`
        : check.message,
    );
    return { type: kind, position };
  }

  const { canvas } = renderer;
  canvas.addEventListener("pointermove", (event) => {
    preview(event.clientX, event.clientY);
  });
  canvas.addEventListener("pointerleave", () => {
    renderer.showPlacementPreview(undefined);
  });
  onClick(canvas, (event) => {
    if (placing === undefined) return;
    if (event.button === 2) {
      stopPlacing("");
      return;
    }
    if (event.button !== 0) return;
    const target = preview(event.clientX, event.clientY);
    if (target === undefined) return;
    const result = campaign.planConstruction({
      structureTypeId: target.type.id,
      position: target.position,
    });
    if (result.ok) {
      stopPlacing(
        `${target.type.label} planned. The Robot will carry out its Construction.`,
      );
    } else {
      setText(hint, result.message);
    }
  });
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && placing !== undefined) {
      // Claims the Esc, so that nothing else closes on it too.
      event.preventDefault();
      stopPlacing("");
    }
  });

  showPlacing();

  function update(snapshot: Snapshot): void {
    latest = snapshot;
    ({ plumeEjecta, structures, observingSites, deposits } = snapshot);
    shielding.hidden = !canShieldBatteryBanks(snapshot.unlockedDesignIds);
    const unlocked = (type: StructureType) =>
      hasDesignsFor(type, snapshot.unlockedDesignIds);
    for (const { type, button, stock, count, meaning } of buttons) {
      button.hidden = !unlocked(type);
      const kind = kindOf(type);
      const sets =
        type.id === SOLAR_ARRAY_ID
          ? solarArraysInStock(snapshot)
          : setsAvailable(kind, snapshot);
      if (type.id === SOLAR_ARRAY_ID) {
        const next = nextSolarArray(snapshot, snapshot.launchManifest.items);
        nextArray =
          next === undefined
            ? ""
            : ` The next one will be a ${inSentence(next.label)}, from what the base has and what is on sale.`;
        if (
          next &&
          (snapshot.crew.furnaceBatch || snapshot.crew.availableLocal.length)
        )
          nextArray +=
            " " +
            localShare(next, snapshot.crew.availableLocal) +
            " Allocation can change until pickup.";
        const about = [
          designOf(next?.designId ?? type.designId)?.description,
          describeStructure(next ?? type),
          describeBuild(next ?? type),
          nextArray.trim(),
        ]
          .filter((text) => text !== undefined)
          .join(" ");
        if (button.title !== about) button.title = about;
      }
      if (type.batteryBank !== undefined) {
        // What the next one will be, as the tick in the group chooses.
        const about = [
          designOf(kind.designId)?.description,
          describeStructure(kind),
          describeBuild(kind),
          `The next one will be a ${inSentence(kind.label)}.`,
        ]
          .filter((text) => text !== undefined)
          .join(" ");
        if (button.title !== about) button.title = about;
      }
      available.set(type.id, sets);
      // One made from Regolith alone never runs short.
      const unlimited = type.components.length === 0;
      setText(count, unlimited ? "–" : String(sets));
      const source = type.massDriver ? " from shared spares" : " available";
      setText(meaning, unlimited ? " no Components needed" : source);
      // Dimmed, while the badge's "0" says so in words.
      const short = !unlimited && sets === 0;
      stock.classList.toggle("build-menu__stock--none", short);
      button.classList.toggle("build-menu__option--short", short);
      stock.title = unlimited ? "No Components needed" : `${sets}${source}`;
      stocks.set(type.id, { sets, unlimited });
    }
    // A group shows only while it offers something, and its heading says how
    // many of those the base's stock could build now.
    for (const { section, types } of groups) {
      const shown = types.filter(unlocked);
      section.element.hidden = shown.length === 0;
      section.count(
        buildableNow(
          // Shared maintenance spares count only on the Mass driver button.
          shown
            .filter((type) => !type.massDriver)
            .map(({ id }) => stocks.get(id) ?? { sets: 0, unlimited: false }),
        ),
        BUILDABLE_NOW_MEANING,
      );
    }
  }

  return {
    cancelPlacement() {
      if (placing) stopPlacing("");
    },
    focus(id) {
      const group = groups.find((g) => g.types.some((t) => t.id === id));
      if (group) group.section.element.open = true;
      buttons.find((b) => b.type.id === id)?.button.focus();
    },
    isPlacing() {
      return placing !== undefined;
    },
    update,
  };
}

/**
 * How many more of a Structure the base's stock can supply, leaving aside the
 * Components already promised to planned Constructions that haven't taken
 * them yet. Planning more than this leaves a Construction waiting for
 * Components. One with no Components has no limit.
 */
function setsAvailable(type: StructureType, snapshot: Snapshot): number {
  const promised = (componentId: string) =>
    snapshot.constructions
      .filter((construction) => !construction.componentsTaken)
      .flatMap(
        (construction) =>
          findStructureType(construction.structureTypeId)?.components ?? [],
      )
      .filter((need) => need.componentId === componentId)
      .reduce((total, need) => total + need.count, 0);
  return Math.min(
    ...type.components.map((need) => {
      const inStock =
        snapshot.stockpile.components.find(
          (stock) => stock.componentId === need.componentId,
        )?.count ?? 0;
      return Math.max(
        Math.floor((inStock - promised(need.componentId)) / need.count),
        0,
      );
    }),
  );
}
