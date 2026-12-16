import { projectComplete, isStaffedLab, catalogue } from "../catalogue";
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
  deadlineMinute?: number | undefined;
}

const { projects, shiftMinutes } = catalogue.crew;

function purificationPlant(state: CampaignState) {
  return state.structures.find(
    (s) =>
      s.structureTypeId === "water-recovery-plant" &&
      !isBroken(s) &&
      !isDueToBeDismantled(state, s.id),
  );
}

export function labProblem(state: CampaignState, s: StructureState) {
  if (isDueToBeDismantled(state, s.id))
    return "Dismantling. Move this project to another laboratory.";
  if (
    state.crew?.projects?.some(
      (p) => p.id === "advanced-purification" && p.labId === s.id,
    ) &&
    !purificationPlant(state)
  )
    return "Build or repair a water recovery plant to resume testing.";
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
  if ("furnaceBatch" in spec)
    return state.furnaceBatch
      ? undefined
      : "Complete a casting furnace Batch. Power a Workshop with metals, or choose Array masts at the Array works.";
  if ("cropEvidence" in spec) {
    if (!state.food?.cropEvidence)
      return "Choose Experimental in a fitted Greenhouse or growing hall and store some of its harvest first.";
    state.food.cropEvidence -= spec.cropEvidence;
    return undefined;
  }
  if ("fieldEvidence" in spec) {
    const crew = state.crew;
    if (!crew?.fieldEvidence)
      return "In Expeditions, send a geologist to a known Deposit. Wait for field evidence to be unloaded.";
    crew.fieldEvidence -= spec.fieldEvidence;
    return undefined;
  }
  if ("evidenceKilograms" in spec) {
    if (!purificationPlant(state))
      return "Build or repair a water recovery plant first.";
    if (
      (state.crew?.waterRecovery?.returnedKilograms ?? 0) <
      spec.evidenceKilograms
    )
      return "Let the plant return at least 1 kg to shared water tanks first.";
    if (state.science < spec.scienceCost)
      return "Earn 10 Science first. Repeat Thermal study with Regolith.";
    state.science -= spec.scienceCost;
    return undefined;
  }
  if ("respirationKilograms" in spec) {
    if (bulkInStock(state, "respiration") < spec.respirationKilograms)
      return "Supply the vault with oxygen and power until exhaled gas holds 1 kg of oxygen equivalent.";
    addBulk(state, "respiration", -spec.respirationKilograms);
    return undefined;
  }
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
  if (crew.university?.course?.labId === labId)
    return refuse("Pause the Lunar university course in Crew jobs first.");
  const project = crew.projects?.find((p) => p.id === id);
  const finished = projectComplete(spec, project);
  if (finished && !spec.repeatable)
    return refuse("Discovery already recorded.");
  if (crew.projects?.some((p) => p.labId === labId))
    return refuse("Choose an idle laboratory.");
  if (
    project &&
    !finished &&
    (!("sponsor" in spec) || project.deadlineMinute !== undefined)
  )
    project.labId = labId;
  else {
    const missing = takeSample(state, spec);
    if (missing) return refuse(missing);
    const round: Project = project ?? { id, workedMinutes: 0 };
    round.labId = labId;
    round.workedMinutes = 0;
    if ("sponsor" in spec)
      round.deadlineMinute = state.elapsedMinutes + spec.deadlineMinutes;
    if (!project) (crew.projects ??= []).push(round);
  }
  return { ok: true as const };
}

/** Use the starting minute, including the last minute of each clock hour.
 * Keep the first pair so moving a single study cannot earn credit. */
function recordWork(state: CampaignState, projectId: string, labId: string) {
  const crew = state.crew;
  if (!crew || crew.parallelResearch) return;
  const hour = Math.floor((state.elapsedMinutes - 1) / 60);
  const mark = crew.researchHour;
  if (!mark || mark.hour !== hour) {
    crew.researchHour = {
      hour,
      projectId,
      labId,
      changedLab: false,
      changedProject: false,
    };
    return;
  }
  mark.changedLab ||= labId !== mark.labId;
  mark.changedProject ||= projectId !== mark.projectId;
  if (mark.changedLab && mark.changedProject) {
    crew.parallelResearch = true;
    crew.researchHour = undefined;
  }
}

export function runProjects(
  state: CampaignState,
  rates: ReadonlyMap<string, number>,
): GameEvent[] {
  const events: GameEvent[] = [];
  for (const project of state.crew?.projects ?? []) {
    if (!project.labId) continue;
    const rate =
      (rates.get(project.labId) ?? 0) +
      (project.id === "field-geology" ? (rates.get(project.id) ?? 0) : 0);
    if (!rate) continue;
    const spec = projects.find((p) => p.id === project.id);
    if (!spec) continue;
    recordWork(state, project.id, project.labId);
    const required = spec.personDays * shiftMinutes;
    project.workedMinutes = Math.min(required, project.workedMinutes + rate);
    if (projectComplete(spec, project)) {
      project.labId = undefined;
      if (
        (project.id === "advanced-purification" ||
          project.id === "field-geology") &&
        state.crew
      ) {
        for (const person of state.crew.residents)
          if (person.reservation === project.id) person.reservation = undefined;
        state.crew.jobs = state.crew.jobs?.filter((j) => j.id !== project.id);
      }
      if ("sponsor" in spec && state.crew) {
        project.deadlineMinute = undefined;
        state.crew.contractsPaid = (state.crew.contractsPaid ?? 0) + 1;
      }
      state.science += spec.science;
      state.fundingMillionDollars += spec.grantMillionDollars;
      events.push({
        kind: "project-completed",
        atMinute: state.elapsedMinutes,
        message: `${spec.label} complete. ${spec.result}${spec.science ? ` · +${spec.science} Science` : ""}.${spec.grantMillionDollars ? ` Funding +$${spec.grantMillionDollars}M.` : ""}`,
      });
    }
  }
  // Settle after work so the last minute counts, even if a lab was moved.
  // Keep the project ID as evidence of any parallel research it earned.
  for (const project of state.crew?.projects ?? []) {
    if (
      project.deadlineMinute === undefined ||
      project.deadlineMinute > state.elapsedMinutes
    )
      continue;
    project.labId = undefined;
    project.deadlineMinute = undefined;
    project.workedMinutes = 0;
    const spec = projects.find((p) => p.id === project.id);
    events.push({
      kind: "crew-warning",
      atMinute: state.elapsedMinutes,
      message:
        (spec?.label ?? "Contract") +
        " expired without payment. Accept a fresh brief in Research Tasks → Contracts.",
    });
  }
  return events;
}
