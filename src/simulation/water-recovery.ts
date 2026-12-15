import { structurePerformance } from "./condition";
import { takeFromStock } from "./stockpile";
import { isBroken } from "./construction";
import { isDueToBeDismantled } from "./dismantling";
import { outputsOf, workingRecipeOf } from "./plants";
import { projectComplete, catalogue } from "../catalogue";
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

export function upgradePurification(state: CampaignState, id: string) {
  const refuse = (message: string) => ({ ok: false as const, message });
  const spec = catalogue.crew.projects.find(
    (p) => p.id === "advanced-purification",
  );
  if (
    state.ended ||
    !spec ||
    !projectComplete(
      spec,
      state.crew?.projects?.find((p) => p.id === spec.id),
    )
  )
    return refuse("Finish Advanced purification in a running Campaign first.");
  const site = state.structures.find(
    (s) => s.id === id && s.structureTypeId === "water-recovery-plant",
  );
  if (!site || isDueToBeDismantled(state, id))
    return refuse("Choose a commissioned water recovery plant.");
  if (site.purified)
    return refuse("This plant already has advanced purification.");
  if (isBroken(site)) return refuse("Repair the Broken plant first.");
  if (!takeFromStock(state, [{ componentId: "water-purifier", count: 1 }]))
    return refuse("Import one water purifier on the next Launch.");
  site.purified = true;
  return { ok: true as const };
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
        hours * (outputsOf(state, site, recipe)[0]?.kilogramsPerHour ?? 0);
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
