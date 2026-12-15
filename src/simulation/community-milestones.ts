import type { CommunityGoal } from "../catalogue";
import { communityCoverage } from "./community";
import type { MilestoneMeasure } from "./milestones";
import { readCare } from "./medical-care";
import { readJobs } from "./crew-jobs";
import { catalogue } from "../catalogue";
import { arrivalMinutes as period } from "./arrival-milestones";
import type { CampaignState } from "./campaign";
import { goodWellbeing } from "./wellbeing";

const { communityResidents: minimum, goodPercent } = catalogue.crew;
export interface CommunityHistory {
  minutes: number;
  healthy: number;
  interruption?: string | undefined;
  healthInterruption?: string | undefined;
}

function wellbeing(state: Pick<CampaignState, "crew">) {
  let population = 0,
    good = 0;
  for (const p of state.crew?.residents ?? []) {
    if (p.visitor) continue;
    population++;
    if (goodWellbeing(p)) good++;
  }
  return {
    population,
    good,
    required: Math.ceil((population * goodPercent) / 100),
  };
}
export function communityWindows(state: CampaignState) {
  const h = state.crew?.community;
  return {
    ...wellbeing(state),
    minutes: h?.minutes ?? 0,
    healthy: h?.healthy ?? 0,
    interruption: h?.interruption,
    healthInterruption: h?.healthInterruption,
    period,
  };
}

// Both clocks start together. Keep checking after an award so a later
// interruption is still visible, without revoking the Milestone.
export function recordCommunity(
  state: CampaignState,
  count: number,
  supplyFailure: string | undefined,
) {
  const crew = state.crew;
  if (!crew || (!crew.community && count < minimum)) return;
  const h = (crew.community ??= { minutes: 0, healthy: 0 });
  const reason =
    supplyFailure ??
    (count < minimum ? `Fewer than ${minimum} residents` : undefined);
  if (reason) {
    h.minutes = h.healthy = 0;
    h.interruption = h.healthInterruption = reason;
    return;
  }
  h.minutes = Math.min(period, h.minutes + 1);
  const { good, required } = wellbeing(state);
  if (good < required) {
    h.healthy = 0;
    h.healthInterruption = `Below ${goodPercent}% good wellbeing`;
  } else h.healthy = Math.min(period, h.healthy + 1);
}

export function validCommunity(
  state: Pick<CampaignState, "crew" | "elapsedMinutes">,
) {
  const h = state.crew?.community;
  if (!h) return true;
  const { population, good, required } = wellbeing(state);
  let supplied = 0;
  for (const run of state.crew?.sustainability?.runs ?? [])
    supplied = run.residents >= minimum ? supplied + run.minutes : 0;
  return (
    h.healthy <= h.minutes &&
    h.minutes <= Math.min(period, state.elapsedMinutes, supplied) &&
    (!h.minutes || population >= minimum) &&
    (!h.healthy || good >= required)
  );
}

export function communityMeasures(
  state: CampaignState,
  goal: CommunityGoal,
): MilestoneMeasure[] {
  const count = (
    item: string,
    n: number,
    target: number,
  ): MilestoneMeasure => ({ kind: "live-count", item, count: n, target });
  const { crew } = state;
  const w = communityWindows(state);
  switch (goal) {
    case "place-to-gather": {
      const staffed = new Set(
        readJobs(state)
          .filter((j) => j.workers.length)
          .map((j) => j.id),
      );
      return [
        count(
          "Served together",
          communityCoverage(state, staffed).together,
          catalogue.crew.teamsResidents,
        ),
      ];
    }
    case "two-programmes":
      return [
        count(
          "Projects assigned",
          crew?.projects?.filter((p) => p.labId).length ?? 0,
          2,
        ),
      ];
    case "research-for-earth":
      return [count("Contracts paid", crew?.contractsPaid ?? 0, 1)];
    case "field-team-home":
      return [count("Field evidence", crew?.fieldEvidence ?? 0, 1)];
    case "made-on-the-moon":
      return [
        count(
          "Panels fabricated",
          state.production?.find(
            (p) => p.componentId === "thin-film-solar-panel",
          )?.made ?? 0,
          1,
        ),
      ];
    case "care-for-every-habitat": {
      const clinicians = new Set(
        readJobs(state)
          .filter((j) => j.clinical)
          .flatMap((j) => j.workers),
      );
      const { staffedBeds, requiredBeds } = readCare(state, clinicians);
      return [
        count("Residents", w.population, catalogue.crew.care.coverResidents),
        count("Supplied beds", staffedBeds, Math.max(1, requiredBeds)),
      ];
    }
    case "hundred-residents":
    case "community-in-good-health": {
      const health = goal === "community-in-good-health";
      return [
        {
          kind: "arrival-time",
          minutes: health ? w.healthy : w.minutes,
          total: w.period,
          residents: w.population,
          required: catalogue.crew.communityResidents,
          interruption: health ? w.healthInterruption : w.interruption,
        },
        ...(health
          ? [count("Good wellbeing", w.good, Math.max(1, w.required))]
          : []),
      ];
    }
  }
}

export function communityReached(
  state: CampaignState,
  goal: CommunityGoal,
  clinicians: Set<string>,
  staffed: ReadonlyMap<string, number>,
): boolean {
  const crew = state.crew;
  if (!crew) return false;
  switch (goal) {
    case "place-to-gather":
      return (
        crew.residents.length >= catalogue.crew.teamsResidents &&
        staffed.size > 0 &&
        communityCoverage(state, staffed).together >=
          catalogue.crew.teamsResidents
      );
    case "care-for-every-habitat":
      return clinicians.size > 0 && readCare(state, clinicians).covered;
    case "two-programmes":
      return crew.parallelResearch === true;
    case "research-for-earth":
      return (crew.contractsPaid ?? 0) > 0;
    case "field-team-home":
      return crew.projects?.some((p) => p.id === "field-geology") ?? false;
    case "made-on-the-moon":
      return (
        (state.production?.find(
          (p) => p.componentId === "thin-film-solar-panel",
        )?.installed ?? 0) > 0
      );
    case "hundred-residents":
      return crew.community?.minutes === period;
    case "community-in-good-health":
      return crew.community?.healthy === period;
  }
}
