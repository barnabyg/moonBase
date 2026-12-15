import { catalogue, type MilestoneCondition } from "../catalogue";
import type { CampaignState } from "./campaign";
import { readCare } from "./medical-care";
import { readSustainability } from "./sustainability";
import { powerNetworks } from "./power";
import { lunationMinutes, readLunation } from "./lunation";

const { lunation, daylight } = lunationMinutes(catalogue.lunation);
const night = lunation - daylight;
const { nightResidents, dawnReserve } = catalogue.crew;

// The rolling ledger already drops every minute up to an interruption.
// Read only the suffix since dusk, excluding arrivals on the minute they land.
export function nightWatch(state: CampaignState) {
  const phase = readLunation(state.elapsedMinutes, catalogue.lunation);
  const dawn = phase.part === "daylight" && phase.minutesRemaining === daylight;
  const elapsed = dawn
    ? night
    : phase.part === "night"
      ? night - phase.minutesRemaining
      : 0;
  let supplied = 0;
  const runs = state.crew?.sustainability?.runs ?? [];
  for (let i = runs.length - 1; i >= 0 && supplied < elapsed; i--) {
    const r = runs[i];
    if (!r || r.residents < nightResidents) break;
    supplied += r.minutes;
  }
  let weakest:
    | { vaultId: string; stored: number; capacity: number; share: number }
    | undefined;
  const seen = new Set(state.crew?.sustainability?.nightVaults);
  for (const n of powerNetworks(state)) {
    const vault = n.structures.find(
      (s) => s.vault?.occupiedBerths || seen.has(s.id),
    );
    for (const site of n.structures) seen.delete(site.id);
    if (!vault) continue;
    const capacity = n.storageCapacityKilowattHours;
    const stored = n.storedKilowattHours;
    const share = capacity > 0 ? stored / capacity : 0;
    if (!weakest || share < weakest.share)
      weakest = { vaultId: vault.id, stored, capacity, share };
  }
  return {
    weakest,
    elapsed,
    night,
    unbroken: supplied >= elapsed,
    complete:
      dawn &&
      !seen.size &&
      supplied >= night &&
      (weakest?.share ?? 0) >= dawnReserve - 1e-10,
  };
}
export function operationalHomes(state: CampaignState) {
  return state.structures.filter(
    (s) => s.vault?.occupiedBerths && s.powered && s.conditionPercent > 0,
  ).length;
}
export function livingReached(
  state: CampaignState,
  goal: Extract<MilestoneCondition, { kind: "sustain" }>["goal"],
  working: Set<string>,
  dawn: boolean,
) {
  const crew = state.crew;
  if (!crew) return false;
  switch (goal) {
    case "medical-cover":
      return working.size > 0 && readCare(state, working).availableBeds > 0;
    case "second-home":
      return operationalHomes(state) >= 2;
    case "night-reserve":
      return dawn && nightWatch(state).complete;
    default: {
      if (crew.sustainability?.minutes !== lunation) return false;
      const s = readSustainability(state);
      switch (goal) {
        case "food-for-everyone":
          return s.food.covered;
        case "recover-four-fifths":
          return s.water.covered;
        case "breathe-again":
          return s.oxygen.covered;
        case "two-full-teams":
          return s.teams.complete;
        case "between-flights":
          return s.independent.complete;
      }
    }
  }
}
