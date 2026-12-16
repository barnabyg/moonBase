import { assembly } from "../catalogue/resources";
import { addBulk } from "./bulk-resources";
import type { CampaignState } from "./campaign";
import type { StructureState } from "./construction";
import { availableLocal } from "./fabrication";
import { workingRecipeOf } from "./plants";
import { takeFromStock } from "./stockpile";
import { panel, spacecraftWorks } from "../catalogue/undertakings";
import type { Undertaking } from "./undertakings";

export function assemblyProblem(state: CampaignState, site: StructureState) {
  if (workingRecipeOf(site)?.id !== "solar-panels")
    return "Choose Solar panels at the Array works and let the current batch finish.";
  if (
    !availableLocal(state).some(
      (p) => p.componentId === panel.componentId && p.count >= 1,
    )
  )
    return "Finish a local solar panel at the Array works. Imported panels and panels reserved for Construction cannot be used.";
  return undefined;
}

export function assemble(
  state: CampaignState,
  project: Undertaking,
  rate: number,
) {
  project.minutes += rate;
  if (project.minutes < spacecraftWorks.workMinutes) return;
  const record = state.production?.find(
    (p) => p.componentId === panel.componentId,
  );
  if (!record || !takeFromStock(state, [panel])) return;
  record.discarded++;
  project.fabricated = (project.fabricated ?? 0) + 1;
  addBulk(state, assembly.resourceId, assembly.kilograms);
  project.minutes -= spacecraftWorks.workMinutes;
}
