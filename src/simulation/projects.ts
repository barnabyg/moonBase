import { isStaffedLab, catalogue } from "../catalogue";
import { addBulk, bulkInStock } from "./bulk-resources";
import type { CampaignState } from "./campaign";
import type { GameEvent } from "./events";
import { isBroken, type StructureState } from "./construction";
import { isDueToBeDismantled } from "./dismantling";
import { readLunation } from "./lunation";

export interface Project {
  id: string;
  labId?: string | undefined;
  workedMinutes: number;
}

const { projects, shiftMinutes } = catalogue.crew;

export function labProblem(state: CampaignState, s: StructureState) {
  if (isDueToBeDismantled(state, s.id))
    return "Dismantling. Move this project to another laboratory.";
  if (isBroken(s)) return "Broken. Repair the laboratory.";
  if (
    !s.powered ||
    (!s.lit &&
      readLunation(Math.max(0, state.elapsedMinutes - 1), catalogue.lunation)
        .part === "night")
  )
    return "No power. Connect this laboratory and check Night reserves.";
  return undefined;
}

function takeSample(state: CampaignState, spec: (typeof projects)[number]) {
  if ("wastewaterKilograms" in spec) {
    if (bulkInStock(state, "wastewater") < spec.wastewaterKilograms)
      return "Supply Crew with water until they produce 1 kg of domestic wastewater.";
    addBulk(state, "wastewater", -spec.wastewaterKilograms);
    return undefined;
  }
  if (bulkInStock(state, "regolith") < spec.regolithKilograms)
    return `Dig ${spec.regolithKilograms} kg Regolith with the excavator first.`;
  addBulk(state, "regolith", -spec.regolithKilograms);
  return undefined;
}

export function startProject(state: CampaignState, id: string, labId: string) {
  const refuse = (message: string) => ({ ok: false as const, message });
  const crew = state.crew;
  if (state.ended || !crew?.residents.length)
    return refuse("Bring Crew to a running base first.");
  const spec = projects.find((p) => p.id === id);
  if (!spec) return refuse("Choose a listed project.");
  const lab = state.structures.find(
    (s) => s.id === labId && isStaffedLab(s.structureTypeId),
  );
  if (!lab || isDueToBeDismantled(state, labId))
    return refuse("Build a staffed laboratory first.");
  const project = crew.projects?.find((p) => p.id === id);
  const finished = project?.workedMinutes === spec.personDays * shiftMinutes;
  if (finished && !spec.repeatable)
    return refuse("Discovery already recorded.");
  if (crew.projects?.some((p) => p.labId === labId))
    return refuse("Choose an idle laboratory.");
  if (project && !finished) project.labId = labId;
  else {
    const missing = takeSample(state, spec);
    if (missing) return refuse(missing);
    if (project) {
      project.labId = labId;
      project.workedMinutes = 0;
    } else (crew.projects ??= []).push({ id, labId, workedMinutes: 0 });
  }
  return { ok: true as const };
}

export function runProjects(
  state: CampaignState,
  rates: ReadonlyMap<string, number>,
): GameEvent[] {
  const events: GameEvent[] = [];
  for (const project of state.crew?.projects ?? []) {
    if (!project.labId) continue;
    const rate = rates.get(project.labId);
    if (!rate) continue;
    const spec = projects.find((p) => p.id === project.id);
    if (!spec) continue;
    const required = spec.personDays * shiftMinutes;
    project.workedMinutes = Math.min(required, project.workedMinutes + rate);
    if (project.workedMinutes === required) {
      project.labId = undefined;
      state.science += spec.science;
      state.fundingMillionDollars += spec.grantMillionDollars;
      events.push({
        kind: "project-completed",
        atMinute: state.elapsedMinutes,
        message: `${spec.label} complete. ${spec.result} · +${spec.science} Science.${spec.grantMillionDollars ? ` Funding +$${spec.grantMillionDollars}M.` : ""}`,
      });
    }
  }
  return events;
}
