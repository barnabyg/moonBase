import { availableImport, validWorkshop, workshopRecipes } from "./workshop";
import { componentsFor, type ConstructionState } from "./construction";
import { catalogue, projectComplete, type ComponentCount } from "../catalogue";
import type { CampaignState } from "./campaign";

export function fabricationProblem(
  state: Pick<CampaignState, "crew" | "unlockedDesignIds">,
) {
  const spec = catalogue.crew.projects.find((p) => p.id === "materials-study");
  if (
    !spec ||
    !projectComplete(
      spec,
      state.crew?.projects?.find((p) => p.id === spec.id),
    )
  )
    return "Complete Materials study under Research Tasks → Staffed projects first.";
  if (!state.unlockedDesignIds.includes("thin-film-solar-cells"))
    return "Unlock Thin-film solar cells in the Tech Tree first.";
  return undefined;
}
// Dismantling returns generic spares,
// so installation permanently removes a part from the available local supply.
export interface Production {
  componentId: string;
  made: number;
  installed: number;
  discarded: number;
}

export function recordProduction(
  state: CampaignState,
  outputs: readonly ComponentCount[],
) {
  const records = (state.production ??= []);
  for (const { componentId, count } of outputs) {
    const record = records.find((p) => p.componentId === componentId);
    if (record) record.made += count;
    else records.push({ componentId, made: count, installed: 0, discarded: 0 });
  }
}

function countOf(parts: readonly ComponentCount[] | undefined, id: string) {
  return parts?.find((p) => p.componentId === id)?.count ?? 0;
}

// Ownership follows the Construction throughout loading, transit and assembly.
// A Robot's cargo describes the same parts, never a second stock.
export function availableLocal(
  state: CampaignState,
  until?: ConstructionState,
) {
  return (state.production ?? []).map(
    ({ componentId, made, installed, discarded }) => {
      let count = made - installed - discarded;
      for (const c of state.constructions)
        count -= countOf(c.localComponents, componentId);
      for (const c of state.constructions) {
        if (c === until) break;
        if (!c.componentsTaken)
          count = Math.max(
            0,
            count - countOf(componentsFor(c.structureTypeId), componentId),
          );
      }
      return { componentId, count };
    },
  );
}

export function localFor(state: CampaignState, c: ConstructionState) {
  if (c.componentsTaken) return c.localComponents ?? [];
  const needed = componentsFor(c.structureTypeId);
  return availableLocal(state, c)
    .map(({ componentId, count }) => ({
      componentId,
      count: Math.min(count, countOf(needed, componentId)),
    }))
    .filter((p) => p.count > 0);
}

export function install(state: CampaignState, c: ConstructionState) {
  for (const p of state.production ?? [])
    p.installed += countOf(c.localComponents, p.componentId);
}

// Assembly consumes local parts first within each catalogue line.
export function discardUsed(
  state: CampaignState,
  c: ConstructionState,
  returned: readonly ComponentCount[],
) {
  const needed = componentsFor(c.structureTypeId);
  for (const p of state.production ?? []) {
    const used =
      countOf(needed, p.componentId) - countOf(returned, p.componentId);
    p.discarded += Math.min(used, countOf(c.localComponents, p.componentId));
  }
}

export function validProduction(state: CampaignState) {
  if (!state.structures.every((s) => validWorkshop(state, s))) return false;
  const records = state.production ?? [];
  const ids = new Set(records.map((r) => r.componentId));
  if (ids.size !== records.length) return false;
  if (
    state.crew?.projects?.some((p) => p.id === "materials-study") &&
    !state.furnaceBatch
  )
    return false;
  const locked = fabricationProblem(state);
  if (
    locked &&
    (ids.has("thin-film-solar-panel") ||
      state.structures.some(
        (s) =>
          s.recipeId === "thin-film-panels" ||
          s.batch?.recipeId === "thin-film-panels",
      ))
  )
    return false;
  for (const site of [...state.constructions, ...state.structures]) {
    if (!site.localComponents) continue;
    if (
      "componentsTaken" in site &&
      (!site.componentsTaken || site.stage === "site-preparation")
    )
      return false;
    const needed = componentsFor(site.structureTypeId);
    const seen = new Set<string>();
    for (const { componentId, count } of site.localComponents) {
      if (
        !ids.has(componentId) ||
        seen.has(componentId) ||
        count < 1 ||
        count > countOf(needed, componentId)
      )
        return false;
      seen.add(componentId);
    }
  }
  for (const { componentId, made, installed, discarded } of records) {
    if (
      !(
        workshopRecipes().some((r) => r.id === componentId) &&
        availableImport(state, componentId)
      ) &&
      !["solar-panel", "thin-film-solar-panel", "array-mast"].includes(
        componentId,
      )
    )
      return false;
    const installedHere =
      (state.undertakings ?? [])
        .flatMap((p) => p.stages)
        .reduce((n, s) => n + countOf(s.localComponents, componentId), 0) +
      state.structures.reduce(
        (sum, s) => sum + countOf(s.localComponents, componentId),
        0,
      );
    const inTransit = state.constructions.reduce(
      (sum, c) => sum + countOf(c.localComponents, componentId),
      0,
    );
    const stock = made - installed - discarded - inTransit;
    if (
      installedHere > installed ||
      stock < 0 ||
      stock > countOf(state.stockpile.components, componentId)
    )
      return false;
  }
  return true;
}
