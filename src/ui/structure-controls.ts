import { createMassDriverControls } from "./mass-driver-controls";
import { createWorkshopControls } from "./workshop-controls";
import { facility } from "../catalogue/community";
import { createCropControls } from "./crop-controls";
import { createVaultControls } from "./vault-controls";
import type { Campaign, Snapshot, StructureSnapshot } from "../simulation";
import { dismantlingReturn, structureLabel } from "./labels";
import type { ChoiceResult } from "./refusal";
import { formatDoseRate } from "./format";
import { isHabitat, isHome, isToBeDismantled } from "./structure-state";
import { findStructureType } from "../simulation";

/** The choices the player can make about a commissioned Structure, which the Campaign decides on. */
export type StructureChoices = Pick<
  Campaign,
  | "orderDustScreen"
  | "prioritiseRepair"
  | "setHalfRations"
  | "fitCropKit"
  | "chooseCrop"
  | "refillVault"
  | "connectVault"
  | "testVault"
  | "dismantleStructure"
  | "moveMissionDirectorIn"
  | "setPlantRecipe"
  | "installMassDriverSection"
  | "orderMassDriverShipment"
  | "switchPlant"
>;

export interface StructureControls {
  /** The controls, in order, to place where they go: they keep their place as they show and hide. */
  readonly elements: readonly HTMLElement[];
  /** Keeps the controls in step with the Campaign: which apply now, and what a Plant's are set to. */
  update(snapshot: Snapshot, structure: StructureSnapshot): void;
}

/**
 * The controls for a commissioned Structure, as the Base panel's entry
 * for it and its pop-up on the map both show them: a recipe choice for a
 * Plant with more than one recipe, a switch for every Plant, "Move in"
 * for a Habitat while the Mission Director lives aboard the Lander, and
 * "Move here" for any Habitat but the one they live in. The pop-up has
 * "Dismantle" too, which is rare and can't be undone once the Robot starts,
 * so the Base panel's entry leaves it out. Each sends the choice to the
 * Campaign, which decides whether it is allowed, and passes the result on to
 * say why not.
 */
export function createStructureControls(
  structure: Pick<StructureSnapshot, "id" | "structureTypeId" | "switchedOff">,
  campaign: StructureChoices,
  showResult: (result: ChoiceResult) => void,
  { withDismantle }: { readonly withDismantle: boolean },
): StructureControls {
  const structureId = structure.id;
  const type = findStructureType(structure.structureTypeId);
  const driver = type?.massDriver
    ? createMassDriverControls(
        structureId,
        type.massDriver,
        type.power.drawKilowatts,
        campaign,
        showResult,
      )
    : undefined;
  const crops =
    withDismantle && findStructureType(structure.structureTypeId)?.growing
      ? createCropControls(structureId, campaign, showResult)
      : undefined;
  const vault =
    withDismantle && structure.structureTypeId === "crew-habitat"
      ? createVaultControls(structureId, campaign, showResult)
      : undefined;
  // The recipes of a Plant that has more than one, to choose from.
  const workshop =
    structure.structureTypeId === "workshop"
      ? createWorkshopControls(structureId, campaign, showResult)
      : undefined;
  const recipes =
    findStructureType(structure.structureTypeId)?.recipes?.filter(
      (r) => !r.orderOnly,
    ) ?? [];
  let recipe: HTMLElement | undefined;
  let showRecipe: ((id: string) => void) | undefined;
  const [first, second] = recipes;
  if (
    (structure.structureTypeId === "extraction-plant" ||
      structure.structureTypeId === "large-extraction-plant") &&
    recipes.length === 2 &&
    first &&
    second
  ) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "panel-button";
    showRecipe = (id) => {
      const selected = id === first.id ? first : second;
      const next = selected === first ? second : first;
      if (button.value === next.id) return;
      button.value = next.id;
      button.textContent = selected.label;
      button.title = `Switch to ${next.label} for the next batch.`;
    };
    button.addEventListener("click", () => {
      showResult(campaign.setPlantRecipe(structureId, button.value));
    });
    recipe = button;
  } else if (recipes.length > 1) {
    const select = document.createElement("select");
    select.className = "panel-button";
    select.setAttribute(
      "aria-label",
      `${structureLabel(structure.structureTypeId)} recipe`,
    );
    select.title =
      "Choose what it makes. It switches in the next game-minute, with no work for the Robot.";
    for (const { id, label } of recipes) {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = label;
      select.append(option);
    }
    select.addEventListener("change", () => {
      showResult(campaign.setPlantRecipe(structureId, select.value));
    });
    showRecipe = (id) => {
      if (select.value !== id) select.value = id;
    };
    recipe = select;
  }
  // Every Plant can be switched off and on again; the button says which
  // it will do, and the update keeps it in step with the Campaign.
  let roundAtRisk = false;
  let confirming = false;
  let switcher: HTMLButtonElement | undefined;
  const room = facility(structure.structureTypeId);
  if (recipes.length > 0 || room || driver) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "panel-button";
    showSwitch(button, structure.switchedOff);
    button.addEventListener("click", () => {
      if (roundAtRisk && !confirming) {
        confirming = true;
        button.textContent = "Switch off and lose this round";
        showResult({
          ok: false,
          message:
            "Switching off saves power but loses the current round. Select again to confirm.",
        });
        return;
      }
      confirming = false;
      showResult(
        campaign.switchPlant(
          structureId,
          button.dataset["switchedOff"] === "true" ? "on" : "off",
        ),
      );
    });
    switcher = button;
  }
  const screen =
    withDismantle && type?.solarArray?.screened === false
      ? document.createElement("button")
      : undefined;
  if (screen) {
    screen.type = "button";
    screen.className = "panel-button";
    screen.title =
      "A Robot fits the screen in place. Dust then settles at a quarter of the usual rate.";
    screen.addEventListener("click", () => {
      showResult(campaign.orderDustScreen(structureId));
    });
  }
  const repair = document.createElement("button");
  repair.type = "button";
  repair.className = "panel-button";
  repair.textContent = "Prioritise repair";
  repair.title =
    "Give this job first call on spare parts and the next free Robot. Work under way continues.";
  repair.addEventListener("click", () => {
    showResult(campaign.prioritiseRepair(structureId));
  });
  const moveIn = document.createElement("button");
  moveIn.type = "button";
  moveIn.className = "panel-button panel-button--primary";
  moveIn.textContent = "Move in";
  moveIn.hidden = true;
  moveIn.addEventListener("click", () => {
    showResult(campaign.moveMissionDirectorIn(structureId));
  });
  const dismantle = document.createElement("button");
  dismantle.type = "button";
  dismantle.className = "panel-button";
  dismantle.textContent = "Dismantle";
  const recovered = dismantlingReturn(structure.structureTypeId);
  dismantle.title =
    recovered === undefined
      ? "Have the Robot take it apart. It gives nothing back."
      : `Have the Robot take it apart and carry ${recovered} back into the base's stock.`;
  let sectionsAtRisk = 0;
  let confirmedSections: number | undefined;
  dismantle.addEventListener("click", () => {
    if (sectionsAtRisk > 0 && confirmedSections !== sectionsAtRisk) {
      confirmedSections = sectionsAtRisk;
      dismantle.textContent = "Dismantle and lose sections";
      showResult({
        ok: false,
        message:
          "Dismantling loses all installed mass driver sections. Select again to confirm.",
      });
      return;
    }
    confirmedSections = undefined;
    showResult(campaign.dismantleStructure(structureId));
  });

  return {
    elements: [
      ...(recipe === undefined ? [] : [recipe]),
      ...(switcher === undefined ? [] : [switcher]),
      ...(driver ? [driver.element] : []),
      ...(workshop ? [workshop.element] : []),
      ...(crops ? [crops.element] : []),
      ...(vault ? [vault.element] : []),
      ...(screen ? [screen] : []),
      ...(withDismantle ? [repair] : []),
      moveIn,
      ...(withDismantle ? [dismantle] : []),
    ],
    update(snapshot, current) {
      const toBeDismantled = isToBeDismantled(snapshot, current.id);
      if (screen) {
        screen.hidden =
          toBeDismantled ||
          !snapshot.unlockedDesignIds.includes("electrodynamic-dust-screens");
        screen.disabled = !!current.dustScreen;
        const label =
          current.dustScreen === "installed"
            ? "Dust screen installed"
            : current.dustScreen === "ordered"
              ? "Dust screen ordered"
              : "Fit dust screen · 1 spare Component + Robot";
        if (screen.textContent !== label) screen.textContent = label;
      }
      workshop?.update(current, toBeDismantled);
      if (driver) {
        const forecast = snapshot.massDrivers.find(
          ({ structureId: id }) => id === structureId,
        );
        driver.update(forecast, snapshot.clock.elapsedMinutes);
        dismantle.disabled = forecast?.shipmentMinutes !== undefined;
        sectionsAtRisk = forecast?.sections ?? 0;
        if (dismantle.disabled || confirmedSections !== sectionsAtRisk) {
          confirmedSections = undefined;
          dismantle.textContent = "Dismantle";
        }
      }
      if (crops) {
        crops.element.hidden = toBeDismantled || !snapshot.food.available;
        crops.update(snapshot, current);
      }
      if (vault) {
        vault.element.hidden = toBeDismantled;
        vault.update(snapshot, current);
      }
      // The recipe it runs, which a refused choice leaves as it was.
      if (current.recipeId !== undefined) showRecipe?.(current.recipeId);
      if (switcher !== undefined) {
        roundAtRisk =
          !!snapshot.crew.residents.length &&
          !current.switchedOff &&
          (current.growingMinutes > 0 || current.observedMinutes > 0);
        if (!roundAtRisk && confirming) {
          confirming = false;
          delete switcher.dataset["switchedOff"];
        }
        showSwitch(switcher, current.switchedOff);
        if (driver)
          switcher.title = current.switchedOff
            ? "Resume shipments when power is available."
            : "Pause the shipment and release power. Progress is kept.";
        if (room)
          switcher.title = current.switchedOff
            ? "Restore the service once power and staff are available."
            : "Stop service and release power and staff.";
        // Like Dismantle, there is nothing more to choose for it.
        switcher.hidden = toBeDismantled;
      }
      if (withDismantle) {
        const position = snapshot.crew.residents.length
          ? snapshot.maintenance.findIndex(
              ({ target }) =>
                target.kind === "structure" &&
                target.structureId === current.id,
            )
          : -1;
        repair.hidden = position < 0;
        repair.disabled = position === 0;
        repair.textContent =
          position === 0
            ? "First in Maintenance"
            : snapshot.maintenance[position]?.installScreen
              ? "Prioritise dust screen"
              : "Prioritise repair";
      }
      dismantle.hidden = toBeDismantled;
      moveIn.hidden =
        toBeDismantled ||
        !isHabitat(current.structureTypeId) ||
        isHome(snapshot, current.id);
      if (!moveIn.hidden) {
        const aboard = snapshot.missionDirector.residence === "lander";
        const text = aboard ? "Move in" : "Move here";
        if (moveIn.textContent !== text) moveIn.textContent = text;
        const title = aboard
          ? "Move the Mission Director from the Lander into this Habitat, which needs power. It happens at once, and they can't go back aboard."
          : `Move the Mission Director from the Habitat they live in to this one, which needs power. It happens at once. The dose rate here is ${formatDoseRate(current)} a day; the Radiation Dose they have taken stays.`;
        if (moveIn.title !== title) moveIn.title = title;
      }
    },
  };
}

/**
 * Has a Plant's switch offer to switch it on if it is switched off, or off
 * if it isn't, changing the page only when that changes.
 */
function showSwitch(button: HTMLButtonElement, switchedOff: boolean): void {
  const state = String(switchedOff);
  if (button.dataset["switchedOff"] === state) return;
  button.dataset["switchedOff"] = state;
  button.textContent = switchedOff ? "Switch on" : "Switch off";
  button.title = switchedOff
    ? "Let it start batches again, from the next game-minute, with no work for the Robot."
    : "Stop it starting new batches, so that it takes no inputs and leaves its power to other Plants, with no work for the Robot. A batch under way finishes.";
}
