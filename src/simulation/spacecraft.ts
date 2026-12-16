import { assembly } from "../catalogue/resources";
import { addBulk } from "./bulk-resources";
import type { CampaignState } from "./campaign";
import type { StructureState } from "./construction";
import { availableLocal } from "./fabrication";
import { workingRecipeOf } from "./plants";
import { takeFromStock } from "./stockpile";
import type { Definition, Undertaking } from "./undertakings";

const panel = { componentId: "solar-panel", count: 1 };
const spare = { componentId: "spare-component", count: 1 };
const workMinutes = 240;

export const spacecraftWorks: Definition = {
  kilowatts: 4,
  workMinutes,
  kind: "works",
  host: assembly.host,
  label: "Spacecraft works",
  specialism: "engineer",
  details: `Run Solar panels (4 kW). One local solar panel + ${workMinutes / 60} engineer-hours → ${assembly.kilograms} kg assembly. Load in Launch manifest → Exports. Each delivery to Earth earns $120M.`,
  stages: [
    [{ componentId: "array-mast", count: 1 }, spare],
    [panel, spare],
    [{ componentId: "spare-component", count: 2 }],
    [panel, spare],
  ],
};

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
