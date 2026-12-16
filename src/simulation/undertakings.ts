import { commissioned, requiredStages } from "./commissioning";
import { gardenProblem, gardenOperationProblem } from "./garden";
import { catalogue, type ComponentCount } from "../catalogue";
import type { Specialism } from "../catalogue/crew";
import type { CampaignState } from "./campaign";
import {
  componentsFor,
  findStructureType,
  type StructureState,
} from "./construction";
import { availableLocal } from "./fabrication";
import { plantsInTheWay } from "./radio-telescope-arrays";
import { inStock, takeFromStock } from "./stockpile";
import { isDueToBeDismantled } from "./dismantling";
import { spacecraftWorks, assemblyProblem, assemble } from "./spacecraft";

export type Kind = "observatory" | "works" | "garden";
export interface Definition {
  kilowatts?: number;
  workMinutes: number;
  kind: Kind;
  host: string;
  label: string;
  specialism: Specialism;
  details: string;
  stages: [
    ComponentCount[],
    ComponentCount[],
    ComponentCount[],
    ComponentCount[],
  ];
}
const surveyMinutes = 240;
export const observatory: Definition = {
  workMinutes: surveyMinutes,
  kind: "observatory",
  host: "radio-telescope-array",
  label: "Radio observatory",
  specialism: "scientist",
  details: `Keep the array and all antenna fields clear of active Plants within 120 m. Each ${surveyMinutes} scientist-minutes completes a survey round.`,
  stages: [
    [{ componentId: "array-mast", count: 4 }],
    [{ componentId: "antenna-tile", count: 16 }],
    [{ componentId: "array-correlator", count: 1 }],
    [{ componentId: "solar-panel", count: 4 }],
  ],
};
export const definitions: Definition[] = [
  observatory,
  spacecraftWorks,
  {
    workMinutes: 0,
    kind: "garden",
    host: "growing-hall",
    label: "Pressurised garden",
    specialism: "botanist",
    details:
      "Cover Night at 3.5 kW, daylight at 1 kW and 2 kg water/h. Fit a cultivation kit. Keep an occupied Crew vault powered with oxygen. Sow with 2 nutrient packs for double food in 9 days.",
    stages: [
      [{ componentId: "hall-vault-section", count: 4 }],
      [{ componentId: "light-pipe", count: 6 }],
      [{ componentId: "airlock", count: 1 }],
      [{ componentId: "solar-panel", count: 4 }],
    ],
  },
];
interface Stage {
  localComponents: ComponentCount[];
  localKilograms: number;
  kilograms: number;
}
export interface Undertaking {
  kind: Kind;
  siteId: string;
  stages: Stage[];
  minutes: number;
  results: number;
  fabricated?: number | undefined;
  lastResultMinute?: number | undefined;
}
function countOf(parts: readonly ComponentCount[], id: string) {
  return parts.find((p) => p.componentId === id)?.count ?? 0;
}
export function freeParts(state: CampaignState, id: string) {
  return Math.max(
    0,
    inStock(state, id) -
      state.constructions.reduce(
        (n, c) =>
          n +
          (c.componentsTaken
            ? 0
            : countOf(componentsFor(c.structureTypeId), id)),
        0,
      ),
  );
}
function mass(parts: readonly ComponentCount[]) {
  return parts.reduce(
    (sum, p) =>
      sum +
      p.count *
        (catalogue.launch.items.find(
          (i) =>
            i.brings.kind === "component" &&
            i.brings.componentId === p.componentId,
        )?.massKilograms ?? 0),
    0,
  );
}
function siteProblem(
  state: CampaignState,
  site: StructureState,
  index = requiredStages,
) {
  if (isDueToBeDismantled(state, site.id)) return "Cancel dismantling first.";
  if (!site.conditionPercent) return "Repair this site first.";
  if (site.structureTypeId === "growing-hall")
    return gardenProblem(state, site, index);
  if (site.structureTypeId === spacecraftWorks.host && !site.powered)
    return "Switch on Solar panels and supply 4 kW, metals and silicon.";
  if (!site.powered) return "Connect enough power for this site.";
  if (site.structureTypeId === "radio-telescope-array") {
    const noisy = plantsInTheWay(state, site)[0];
    if (noisy)
      return `Switch off ${findStructureType(noisy.structureTypeId)?.label} at ${noisy.position.x}, ${noisy.position.y} m to restore quiet.`;
  }
}
function preview(
  state: CampaignState,
  def: Definition,
  site: StructureState | undefined,
  project: Undertaking | undefined,
) {
  const stages = project?.stages ?? [];
  const index = Math.min(requiredStages, stages.length);
  const local = availableLocal(state);
  const bills = def.stages.map((parts, i) => {
    const components = parts.map((p) => ({
      ...p,
      free: freeParts(state, p.componentId),
    }));
    const localComponents = parts
      .map((p) => ({
        ...p,
        count: Math.min(p.count, countOf(local, p.componentId)),
      }))
      .filter((p) => p.count > 0);
    return {
      label:
        ["Foundation", "Installation", "Commissioning", "Extension"][i] ??
        "Extension",
      components,
      installed: i < requiredStages ? stages[i] : undefined,
      localComponents,
      localKilograms: mass(localComponents),
      kilograms: mass(parts),
    };
  });
  const host = findStructureType(def.host);
  const problem = site
    ? siteProblem(state, site, index)
    : `Build a ${host?.label} first.`;
  const operation =
    site && project && index === requiredStages
      ? def.kind === "garden"
        ? gardenOperationProblem(state, site)
        : operationProblem(state, site)
      : undefined;
  const next = bills[index];
  const missing = next?.components.find((p) => p.free < p.count);
  return {
    kind: def.kind,
    label: def.label,
    specialism: def.specialism,
    details: def.details,
    host: def.host,
    kilowatts:
      def.kilowatts ??
      host?.power.nightDrawKilowatts ??
      host?.power.drawKilowatts,
    siteId: site?.id,
    position: site?.position,
    stages,
    commissioned: commissioned({ stages }),
    extensions: stages.slice(requiredStages),
    next,
    bills,
    minutes:
      def.kind === "garden" &&
      index === requiredStages &&
      site?.crop?.mode !== "science"
        ? (site?.growingMinutes ?? 0)
        : (project?.minutes ?? 0),
    results: project?.results ?? 0,
    lastResultMinute: project?.lastResultMinute,
    problem: problem ?? operation,
    refusal:
      problem ??
      (missing
        ? `Supply ${missing.count - missing.free} more ${catalogue.componentTypes.find((t) => t.id === missing.componentId)?.label} beyond Construction orders.`
        : undefined),
  };
}
function byKind(kind: string) {
  return (value: { kind: Kind }) => value.kind === kind;
}
export function readUndertakings(state: CampaignState) {
  return definitions.flatMap((def) => {
    const project = state.undertakings?.find(byKind(def.kind));
    const sites = state.structures.filter(
      (s) =>
        s.structureTypeId === def.host && (!project || s.id === project.siteId),
    );
    return (sites.length ? sites : [undefined]).map((site) =>
      preview(state, def, site, project),
    );
  });
}
export function installStage(state: CampaignState, siteId: string) {
  const plan = readUndertakings(state).find((p) => p.siteId === siteId);
  if (state.ended || !plan)
    return {
      ok: false as const,
      message: "Choose an available site in a running Campaign.",
    };
  if (plan.refusal) return { ok: false as const, message: plan.refusal };
  const next = plan.next;
  if (!next || !takeFromStock(state, next.components))
    return { ok: false as const, message: "Supply the listed Components." };
  if (state.crew?.presence)
    state.crew.presence.used += countOf(
      next.components,
      catalogue.maintenance.spareComponentId,
    );
  const projects = (state.undertakings ??= []);
  let project = projects.find(byKind(plan.kind));
  if (!project) {
    project = { kind: plan.kind, siteId, stages: [], minutes: 0, results: 0 };
    projects.push(project);
  }
  const { localComponents, localKilograms, kilograms } = next;
  for (const record of state.production ?? [])
    record.installed += countOf(localComponents, record.componentId);
  project.stages.push({ localComponents, localKilograms, kilograms });
  return { ok: true as const };
}
export function validUndertakings(state: CampaignState) {
  const seen = new Set<Kind>();
  for (const p of state.undertakings ?? []) {
    const def = definitions.find(byKind(p.kind));
    if (
      !def ||
      seen.has(p.kind) ||
      !state.structures.some(
        (s) => s.id === p.siteId && s.structureTypeId === def.host,
      ) ||
      isDueToBeDismantled(state, p.siteId) ||
      !p.stages.length ||
      p.minutes < 0 ||
      (def.workMinutes > 0 && p.minutes >= def.workMinutes) ||
      (p.kind === "garden" &&
        (p.minutes !== 0 ||
          (commissioned(p) &&
            !state.structures.find((s) => s.id === p.siteId)?.crop))) ||
      (!commissioned(p) && (p.results || p.minutes)) ||
      p.results > 0 !== (p.lastResultMinute !== undefined) ||
      (p.lastResultMinute ?? 0) > state.elapsedMinutes
    )
      return false;
    seen.add(p.kind);
    for (const [i, stage] of p.stages.entries()) {
      const parts = def.stages[Math.min(i, requiredStages)];
      const local = stage.localComponents;
      if (
        !parts ||
        mass(parts) !== stage.kilograms ||
        mass(local) !== stage.localKilograms ||
        new Set(local.map((l) => l.componentId)).size !== local.length ||
        local.some(
          (l) =>
            !state.production?.some((r) => r.componentId === l.componentId) ||
            !l.count ||
            l.count > countOf(parts, l.componentId),
        )
      )
        return false;
    }
  }
  return true;
}

function operationProblem(state: CampaignState, site: StructureState) {
  return (
    siteProblem(state, site) ??
    (site.structureTypeId === spacecraftWorks.host
      ? assemblyProblem(state, site)
      : undefined)
  );
}
export function undertakingJobs(state: CampaignState) {
  return (state.undertakings ?? []).flatMap((p) => {
    if (p.kind === "garden" || !commissioned(p)) return [];
    const site = state.structures.find((s) => s.id === p.siteId);
    const def = definitions.find(byKind(p.kind));
    return site && def
      ? [
          {
            id: p.kind,
            specialism: def.specialism,
            capacity: 1,
            ready: !operationProblem(state, site),
          },
        ]
      : [];
  });
}
export function recordResult(
  state: CampaignState,
  project: Undertaking,
  count = 1,
) {
  project.results += count;
  project.lastResultMinute = state.elapsedMinutes;
}
function workMinute(state: CampaignState, project: Undertaking, rate: number) {
  if (project.kind === "works") {
    assemble(state, project, rate);
    return;
  }
  project.minutes += rate;
  if (project.minutes >= observatory.workMinutes) {
    project.minutes -= observatory.workMinutes;
    recordResult(state, project);
  }
}
export function advanceUndertakings(
  state: CampaignState,
  rates: Map<string, number>,
) {
  for (const p of state.undertakings ?? []) {
    if (p.kind === "garden" || !commissioned(p)) continue;
    const site = state.structures.find((s) => s.id === p.siteId);
    if (!site || operationProblem(state, site)) {
      if (p.kind === "observatory") p.minutes = 0;
      continue;
    }
    const rate = rates.get(p.kind);
    if (rate) workMinute(state, p, rate);
  }
}
