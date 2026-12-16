import { gardenPacks } from "../catalogue/undertakings";
import { commissioned, requiredStages } from "./commissioning";
import type { CampaignState } from "./campaign";
import { reserveKilograms } from "./life-support-reserve";
export function nutrientPacks(garden: ReturnType<typeof gardenAt>) {
  return garden ? gardenPacks : 1;
}
export function gardenAt(state: CampaignState, id: string) {
  return state.undertakings?.find(
    (p) => p.kind === "garden" && p.siteId === id && commissioned(p),
  );
}

export function gardenSupplyProblem(state: CampaignState) {
  const shared = state.lifeSupport.some(
    (s) => s.stockId === "oxygen" && s.kilograms > reserveKilograms("oxygen"),
  );
  if (
    !state.structures.some(
      (s) =>
        s.vault?.occupiedBerths &&
        s.powered &&
        s.conditionPercent > 0 &&
        (shared || s.vault.oxygenKilograms > 0),
    )
  )
    return "Restore power and oxygen to an occupied Crew vault.";
}

export function gardenProblem(
  state: CampaignState,
  site: CampaignState["structures"][number],
  index: number,
) {
  if (site.switchedOff) return "Switch the growing hall on.";
  if (!site.powered || site.plantStop?.reason === "no-input")
    return "Restore power and water above reserves to the growing hall.";
  if (index < requiredStages - 1) return;
  const supply = gardenSupplyProblem(state);
  if (supply) return supply;
  if (!site.crop) return "Fit a cultivation kit in the growing hall.";
  if (index === requiredStages - 1 && site.crop.mode !== "science")
    return "Finish the edible crop or switch to Science before commissioning.";
  if (
    index === requiredStages - 1 &&
    (state.food?.nutrients ?? 0) < gardenPacks
  )
    return `Recover or import ${gardenPacks} packs of nutrients for sowing.`;
}
export function gardenOperationProblem(
  state: CampaignState,
  site: CampaignState["structures"][number],
) {
  if (site.crop?.mode === "science")
    return "Select an edible crop in the growing hall.";
  if (!site.growingMinutes && (state.food?.nutrients ?? 0) < gardenPacks)
    return `Recover or import ${gardenPacks} packs of nutrients for sowing.`;
}
