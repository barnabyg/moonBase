import { catalogue, batchHoursOf, type PlantRecipe } from "../catalogue";
import { bulkInStock } from "./bulk-resources";
import type { CampaignState } from "./campaign";
import type { StructureState } from "./construction";
import { isOnSale } from "./solar-arrays";

export function workshopRecipes() {
  return (
    catalogue.structureTypes
      .find((t) => t.id === "workshop")
      ?.recipes?.filter((r) => r.orderOnly) ?? []
  );
}

export function availableImport(state: CampaignState, componentId: string) {
  if (!state.unlockedDesignIds.includes("parts-machining")) return;
  return catalogue.launch.items.find(
    (item) =>
      item.brings.kind === "component" &&
      item.brings.componentId === componentId &&
      isOnSale(item, state.unlockedDesignIds),
  );
}

export function validWorkshop(state: CampaignState, structure: StructureState) {
  if (structure.structureTypeId !== "workshop")
    return structure.workshopRemaining === undefined;
  const pending = structure.recipeId !== "spare-components";
  if (
    pending !== (structure.workshopRemaining !== undefined) ||
    structure.workshopRemaining === 0
  )
    return false;
  for (const id of [structure.recipeId, structure.batch?.recipeId]) {
    if (id && id !== "spare-components" && !availableImport(state, id))
      return false;
  }
  const batch = structure.batch;
  const recipe = workshopRecipes().find((r) => r.id === batch?.recipeId);
  return !batch || !recipe || batch.minutesWorked < batchHoursOf(recipe) * 60;
}

export function orderProblem(
  state: CampaignState,
  structure: StructureState,
  recipeId: string,
  quantity: number | undefined,
) {
  if (!quantity || !Number.isSafeInteger(quantity) || quantity < 1)
    return "Choose a positive whole quantity.";
  if (structure.workshopRemaining)
    return "Cancel the unstarted units before placing another order.";
  if (!availableImport(state, recipeId))
    return "Unlock Parts machining and the Component's Import first.";
  if (state.dismantlings.some((d) => d.id === structure.id))
    return "This Workshop is being dismantled.";
  return undefined;
}

export function stopOrders(structure: StructureState) {
  delete structure.workshopRemaining;
  structure.recipeId = "spare-components";
  structure.switchedOff = true;
}

export function freeMetals(state: CampaignState) {
  const pending = state.exportLoading?.collected
    ? 0
    : (state.exportsToLoad.find((line) => line.resourceId === "metals")
        ?.kilograms ?? 0);
  return Math.max(0, bulkInStock(state, "metals") - pending);
}

export function workshopForecast(
  state: CampaignState,
  structure: StructureState,
) {
  const free = freeMetals(state);
  const options = workshopRecipes().flatMap((recipe: PlantRecipe) => {
    const item = availableImport(state, recipe.id);
    if (!item) return [];
    const hours = batchHoursOf(recipe);
    const metals = (recipe.inputs[0]?.kilogramsPerHour ?? 0) * hours;
    return [
      {
        componentId: recipe.id,
        hours,
        metals,
        mass: item.massKilograms,
        price: item.priceMillionDollars,
      },
    ];
  });
  return { free, options, unstarted: structure.workshopRemaining ?? 0 };
}
