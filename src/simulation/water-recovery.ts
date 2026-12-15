import { structurePerformance } from "./condition";
import { workingRecipeOf } from "./plants";
import { resourceOutputs, catalogue } from "../catalogue";
import type { CampaignState } from "./campaign";
import { addWithinLimit, amountOf } from "./storage-limits";

const wastewater = { kind: "bulk-resource", resourceId: "wastewater" } as const;
const empty = { grossKilograms: 0, overflowKilograms: 0, returnedKilograms: 0 };
export type WaterRecovery = typeof empty;

export function collectWastewater(state: CampaignState, kilograms: number) {
  if (!state.crew) return;
  const totals = (state.crew.waterRecovery ??= { ...empty });
  totals.grossKilograms += kilograms;
  totals.overflowKilograms +=
    kilograms - addWithinLimit(state, wastewater, kilograms);
}

export function readWaterRecovery(state: CampaignState) {
  let opticsPerDay = 0;
  let recoveryPerDay = 0;
  for (const site of state.structures) {
    if (
      site.structureTypeId !== "water-recovery-plant" &&
      site.structureTypeId !== "optics-works" &&
      site.structureTypeId !== "grinding-line"
    )
      continue;
    if (!site.powered || site.switchedOff) continue;
    const recipe = workingRecipeOf(site);
    const hours = 24 * structurePerformance(site);
    if (recipe?.id === "precision-optics")
      opticsPerDay +=
        hours *
        (recipe.inputs.find(
          (f) =>
            f.resource.kind === "life-support" &&
            f.resource.stockId === "water",
        )?.kilogramsPerHour ?? 0);
    if (recipe?.id === "recover-water")
      recoveryPerDay +=
        hours * (resourceOutputs(recipe)[0]?.kilogramsPerHour ?? 0);
  }
  const grossPerDay =
    (state.crew?.residents.length ?? 0) * catalogue.crew.water;
  const totals = state.crew?.waterRecovery ?? empty;
  return {
    ...totals,
    grossPerDay,
    recoveryPerDay,
    opticsPerDay,
    freshKilograms: totals.grossKilograms - totals.returnedKilograms,
    storedKilograms: amountOf(state, wastewater),
    capacityKilograms: catalogue.crew.wastewaterCapacityKilograms,
  };
}
