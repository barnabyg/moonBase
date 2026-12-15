import type { CommunityGoal } from "../catalogue";
import { communityCoverage } from "./community";
import type { MilestoneMeasure } from "./milestones";
import { readCare } from "./medical-care";
import { readJobs, staffedSites, clinicalStaff } from "./crew-jobs";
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

function count(item: string, n: number, target: number): MilestoneMeasure {
  return { kind: "live-count", item, count: n, target };
}
function panelProduction(state: CampaignState) {
  return state.production?.find(
    (p) => p.componentId === "thin-film-solar-panel",
  );
}
function windowMeasures(
  state: CampaignState,
  health: boolean,
): MilestoneMeasure[] {
  const w = communityWindows(state);
  return [
    {
      kind: "arrival-time",
      minutes: health ? w.healthy : w.minutes,
      total: w.period,
      residents: w.population,
      required: minimum,
      interruption: health ? w.healthInterruption : w.interruption,
    },
    ...(health
      ? [count("Good wellbeing", w.good, Math.max(1, w.required))]
      : []),
  ];
}

// Panels can show progress towards a different event, such as installing a fabricated panel.
// Keep display calculations lazy. Tick checks already have the actual workers for this minute.
interface Goal {
  measures: (state: CampaignState) => MilestoneMeasure[];
  reached: (
    state: CampaignState,
    clinicians: Set<string>,
    staffed: ReadonlyMap<string, number>,
  ) => boolean;
}
const goals: Record<CommunityGoal, Goal> = {
  "place-to-gather": {
    measures: (s) => [
      count(
        "Served together",
        communityCoverage(s, staffedSites(readJobs(s))).together,
        catalogue.crew.teamsResidents,
      ),
    ],
    reached: (s, _clinicians, staffed) =>
      (s.crew?.residents.length ?? 0) >= catalogue.crew.teamsResidents &&
      staffed.size > 0 &&
      communityCoverage(s, staffed).together >= catalogue.crew.teamsResidents,
  },
  "two-programmes": {
    measures: (s) => [
      count(
        "Projects assigned",
        s.crew?.projects?.filter((p) => p.labId).length ?? 0,
        2,
      ),
    ],
    reached: (s) => !!s.crew?.parallelResearch,
  },
  "research-for-earth": {
    measures: (s) => [count("Contracts paid", s.crew?.contractsPaid ?? 0, 1)],
    reached: (s) => (s.crew?.contractsPaid ?? 0) > 0,
  },
  "field-team-home": {
    measures: (s) => [count("Field evidence", s.crew?.fieldEvidence ?? 0, 1)],
    reached: (s) =>
      s.crew?.projects?.some((p) => p.id === "field-geology") ?? false,
  },
  "made-on-the-moon": {
    measures: (s) => [
      count("Panels fabricated", panelProduction(s)?.made ?? 0, 1),
    ],
    reached: (s) => (panelProduction(s)?.installed ?? 0) > 0,
  },
  "care-for-every-habitat": {
    measures: (s) => {
      const { staffedBeds, requiredBeds } = readCare(
        s,
        clinicalStaff(readJobs(s)),
      );
      return [
        count(
          "Residents",
          wellbeing(s).population,
          catalogue.crew.care.coverResidents,
        ),
        count("Supplied beds", staffedBeds, Math.max(1, requiredBeds)),
      ];
    },
    reached: (s, clinicians) =>
      clinicians.size > 0 && readCare(s, clinicians).covered,
  },
  "hundred-residents": {
    measures: (s) => windowMeasures(s, false),
    reached: (s) => s.crew?.community?.minutes === period,
  },
  "community-in-good-health": {
    measures: (s) => windowMeasures(s, true),
    reached: (s) => s.crew?.community?.healthy === period,
  },
};
export function communityMeasures(state: CampaignState, goal: CommunityGoal) {
  return goals[goal].measures(state);
}
export function communityReached(
  state: CampaignState,
  goal: CommunityGoal,
  clinicians: Set<string>,
  staffed: ReadonlyMap<string, number>,
) {
  return !!state.crew && goals[goal].reached(state, clinicians, staffed);
}
