import { structurePerformance } from "./condition";
import { workingRecipeOf, outputsOf } from "./plants";
import { catalogue } from "../catalogue";
import type { CampaignState } from "./campaign";
import { addWithinLimit, amountOf } from "./storage-limits";

const respiration = {
  kind: "bulk-resource",
  resourceId: "respiration",
} as const;
const empty = {
  grossKilograms: 0,
  overflowKilograms: 0,
  returnedKilograms: 0,
  processedKilograms: 0,
};
export type OxygenRecovery = typeof empty;

export function collectBreath(state: CampaignState, kg: number) {
  if (!state.crew) return;
  const totals = (state.crew.oxygenRecovery ??= { ...empty });
  totals.grossKilograms += kg;
  totals.overflowKilograms += kg - addWithinLimit(state, respiration, kg);
}

export function readOxygenRecovery(state: CampaignState) {
  const totals = state.crew?.oxygenRecovery ?? empty;
  const grossPerDay =
    (state.crew?.residents.length ?? 0) * catalogue.crew.oxygen;
  let recoveryPerDay = 0;
  for (const site of state.structures) {
    if (
      site.structureTypeId !== "carbon-dioxide-processor" ||
      !site.powered ||
      site.switchedOff
    )
      continue;
    const recipe = workingRecipeOf(site);
    if (recipe)
      recoveryPerDay +=
        24 *
        structurePerformance(site) *
        (outputsOf(state, site, recipe)[0]?.kilogramsPerHour ?? 0);
  }
  return {
    ...totals,
    grossPerDay,
    recoveryPerDay,
    freshKilograms: totals.grossKilograms - totals.returnedKilograms,
    storedKilograms: amountOf(state, respiration),
    capacityKilograms: catalogue.crew.respirationCapacityKilograms,
  };
}
