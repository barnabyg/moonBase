import type { StructureSnapshot } from "../simulation";
import { componentInSentence } from "./labels";
import { formatMillionDollars } from "./format";
import type { ChoiceResult } from "./refusal";
import type { StructureChoices } from "./structure-controls";

export function createWorkshopControls(
  id: string,
  campaign: StructureChoices,
  show: (result: ChoiceResult) => void,
) {
  const element = document.createElement("details");
  element.className = "workshop-order";
  const summary = document.createElement("summary");
  const label = document.createElement("label");
  label.textContent = "Quantity ";
  const quantity = document.createElement("input");
  quantity.type = "number";
  quantity.min = "1";
  quantity.step = "1";
  quantity.value = "1";
  label.append(quantity);
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "panel-button";
  cancel.textContent = "Cancel unstarted units";
  cancel.onclick = () => {
    show(campaign.setPlantRecipe(id, "spare-components"));
  };
  element.append(summary, cancel, label);
  const choices = new Map<
    string,
    { button: HTMLButtonElement; info: HTMLElement }
  >();
  return {
    element,
    update(structure: StructureSnapshot, dismantling: boolean) {
      const plant = structure.plant;
      const forecast = plant?.workshop;
      element.hidden = dismantling || !forecast?.options.length;
      if (!forecast || element.hidden) return;
      const { free, unstarted } = forecast;
      const current = plant.batch?.recipeId;
      const active =
        current && current !== "spare-components" ? current : undefined;
      const waiting = unstarted > 0;
      const queued =
        waiting && structure.recipeId
          ? `${unstarted} queued · ${componentInSentence(structure.recipeId)}`
          : "";
      const underway = active
        ? "1 " + componentInSentence(active) + " in progress"
        : "";
      const title =
        [underway, queued].filter(Boolean).join(" · ") || "Order Components";
      if (summary.textContent !== title) summary.textContent = title;
      label.hidden = waiting;
      cancel.hidden = !waiting;
      for (const option of forecast.options) {
        const { componentId, hours, metals, mass, price } = option;
        let controls = choices.get(componentId);
        if (!controls) {
          const info = document.createElement("p");
          const button = document.createElement("button");
          button.type = "button";
          button.className = "panel-button";
          button.textContent = "Order " + componentInSentence(componentId);
          button.onclick = () => {
            show(
              campaign.setPlantRecipe(id, componentId, quantity.valueAsNumber),
            );
          };
          controls = { button, info };
          element.append(info, button);
          choices.set(componentId, controls);
        }
        controls.button.hidden = waiting;
        controls.info.hidden = waiting && componentId !== structure.recipeId;
        const units = waiting ? unstarted : quantity.valueAsNumber;
        const valid = Number.isSafeInteger(units) && units > 0;
        const balance = Number((free - metals * units).toFixed(3));
        const status = !valid
          ? "choose a positive whole quantity"
          : balance < 0
            ? `${-balance} kg short`
            : `${balance} kg left after this order`;
        const text = `${metals} kg metals · ${hours} h at full Condition · saves ${mass} kg Payload Mass and ${formatMillionDollars(price)} each. ${Number(free.toFixed(3))} kg free, ${status}.`;
        if (controls.info.textContent !== text)
          controls.info.textContent = text;
      }
    },
  };
}
