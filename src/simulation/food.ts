import { readRecovery } from "./nutrient-recovery";
import { catalogue } from "../catalogue";
import type { CampaignState } from "./campaign";
import { isBroken } from "./construction";

export function readFood(state: CampaignState) {
  const { kilograms, stores } = state.food ?? { kilograms: 0, stores: 0 };
  const vaults = state.structures.filter(
    (s) => s.structureTypeId === "crew-habitat",
  );
  const available =
    vaults.length > 0 ||
    state.reachedMilestoneIds.includes("crew-habitat-commissioned");
  const capacityKilograms =
    vaults.filter((s) => !isBroken(s)).length *
      catalogue.food.perVaultKilograms +
    stores * catalogue.food.perStoreKilograms;
  // Install empty stores first, including those sharing a flight with food.
  let incomingKilograms = 0;
  let incomingStores = 0;
  for (const { itemId, count } of state.launchManifest) {
    const brings = catalogue.launch.items.find(
      (item) => item.id === itemId,
    )?.brings;
    if (brings?.kind === "food") incomingKilograms += brings.kilograms * count;
    if (brings?.kind === "food-store") incomingStores += count;
  }
  const landingCapacityKilograms =
    capacityKilograms + incomingStores * catalogue.food.perStoreKilograms;
  const room = Math.max(0, landingCapacityKilograms - kilograms);
  const overflowKilograms = Math.max(0, incomingKilograms - room);
  return {
    available,
    recovery: readRecovery(state),
    kits: state.food?.kits ?? 0,
    nutrients: state.food?.nutrients ?? 0,
    harvestedKilograms: state.food?.harvestedKilograms ?? 0,
    recentVarieties: [...(state.food?.recentVarieties ?? [])],
    kilograms,
    stores,
    capacityKilograms,
    incomingKilograms,
    incomingStores,
    landingCapacityKilograms,
    overflowKilograms,
    landingKilograms: kilograms + incomingKilograms - overflowKilograms,
  };
}
