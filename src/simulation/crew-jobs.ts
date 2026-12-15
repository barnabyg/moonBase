import { crewWorkFactor, incapacitated } from "./crew-supplies";
import { catalogue } from "../catalogue";
import type { Specialism } from "../catalogue/crew";
import type { CampaignState } from "./campaign";
import type { Resident } from "./crew";
import { MINUTES_PER_EARTH_DAY } from "./clock";
import { outputsOf, workingRecipeOf, plantCantRun } from "./plants";

export interface CrewJob {
  id: string;
  target: number;
  priority: number;
}

export interface WorkRecord {
  day: number;
  minutes: number;
  productiveMinutes: number;
}

function dayOf(minute: number) {
  return Math.floor(minute / MINUTES_PER_EARTH_DAY);
}
export function minutesToday(person: Resident, minute: number) {
  return person.work?.day === dayOf(minute) ? person.work.minutes : 0;
}
export function availability(person: Resident, minute: number) {
  if (incapacitated(person)) return "incapacitated";
  if (person.arrivedAtMinute > minute) return "arriving";
  if (minutesToday(person, minute) >= catalogue.crew.shiftMinutes)
    return "resting";
  return "available";
}

export interface Workplace {
  id: string;
  specialism: Specialism;
  capacity: number;
  ready: boolean;
}

function workplaces(state: CampaignState): Workplace[] {
  const result: Workplace[] = [];
  for (const s of state.structures) {
    const recipe = workingRecipeOf(s);
    if (!recipe || !outputsOf(state, s, recipe).length) continue;
    result.push({
      id: s.id,
      specialism: "engineer",
      capacity: 1,
      ready: s.powered && !plantCantRun(state, s, new Map()),
    });
  }
  return result;
}

export function departments(state: CampaignState, sites = workplaces(state)) {
  return catalogue.crew.specialisms.flatMap((specialism) => {
    const places = sites.filter((s) => s.specialism === specialism);
    const config = state.crew?.jobs?.find((j) => j.id === specialism);
    if (!places.length && !config) return [];
    return [
      {
        id: specialism,
        capacity: places.reduce((sum, s) => sum + s.capacity, 0),
        target: config?.target ?? 0,
        priority: config?.priority ?? 1,
      },
    ];
  });
}

function plan(state: CampaignState) {
  const choices = state.crew?.jobs;
  const sites = workplaces(state);
  const groups = departments(state, sites);
  return sites.map((site) => {
    const choice = choices?.find((p) => p.id === site.id);
    const group = groups.find((g) => g.id === site.specialism);
    return {
      ...site,
      target: choice?.target ?? site.capacity,
      priority: choice?.priority ?? 1,
      departmentPriority: group?.priority ?? 1,
    };
  });
}

export function setCrewJob(
  state: CampaignState,
  id: string,
  target: number,
  priority: number,
) {
  const crew = state.crew;
  if (state.ended || !crew?.residents.length)
    return {
      ok: false as const,
      message: "Choose a running Campaign with resident Crew.",
    };
  const site =
    departments(state).find((s) => s.id === id) ??
    workplaces(state).find((s) => s.id === id);
  if (!site)
    return { ok: false as const, message: "Choose a commissioned workplace." };
  if (!Number.isInteger(target) || target < 0 || target > site.capacity)
    return {
      ok: false as const,
      message: `Choose a target from 0 to ${site.capacity}.`,
    };
  if (![1, 2, 3].includes(priority))
    return { ok: false as const, message: "Choose priority 1, 2 or 3." };
  crew.jobs = [
    ...(crew.jobs ?? []).filter((j) => j.id !== id),
    { id, target, priority },
  ];
  return { ok: true as const };
}

export function reserveCrew(
  state: CampaignState,
  personId: string,
  id: string | undefined,
) {
  const person = state.crew?.residents.find((p) => p.id === personId);
  if (!person || state.ended)
    return {
      ok: false as const,
      message: "Choose a resident in an active Campaign.",
    };
  if (id !== undefined) {
    const site = workplaces(state).find((s) => s.id === id);
    if (!site || site.specialism !== person.specialism)
      return {
        ok: false as const,
        message: "Choose a workplace matching this person's specialism.",
      };
    if (
      (state.crew?.residents.filter(
        (p) => p.id !== personId && p.reservation === id,
      ).length ?? 0) >= site.capacity
    )
      return {
        ok: false as const,
        message: "Release another reservation here first.",
      };
  }
  person.reservation = id;
  return { ok: true as const };
}

function allocate(state: CampaignState, minute: number) {
  const jobs = plan(state);
  const people = (state.crew?.residents ?? [])
    .filter((p) => availability(p, minute) === "available")
    .sort(
      (a, b) =>
        b.experienceDays - a.experienceDays || a.id.localeCompare(b.id, "en"),
    );
  const assignments = new Map<string, Resident[]>();
  const remaining = new Map(
    departments(state, jobs).map((g) => [g.id, g.target]),
  );
  const reserved = (job: Workplace) =>
    Number(people.some((p) => p.reservation === job.id));
  for (const job of [...jobs].sort(
    (a, b) =>
      b.departmentPriority - a.departmentPriority ||
      reserved(b) - reserved(a) ||
      b.priority - a.priority,
  )) {
    if (!job.ready || !job.target) continue;
    const workers: Resident[] = [];
    const needed = remaining.get(job.specialism) ?? 0;
    for (let i = 0; i < Math.min(job.target, needed); i++) {
      let index = people.findIndex(
        (p) => p.reservation === job.id && p.specialism === job.specialism,
      );
      if (index < 0)
        index = people.findIndex(
          (p) => p.reservation === undefined && p.specialism === job.specialism,
        );
      if (index < 0) break;
      workers.push(...people.splice(index, 1));
    }
    remaining.set(job.specialism, needed - workers.length);
    assignments.set(job.id, workers);
  }
  return { jobs, assignments };
}
export function readJobs(state: CampaignState) {
  if (!state.crew?.residents.length) return [];
  const { jobs, assignments } = allocate(state, state.elapsedMinutes);
  return jobs.map((job) => {
    const site = state.structures.find((s) => s.id === job.id);
    const outputs = site ? outputsOf(state, site, workingRecipeOf(site)) : [];
    return {
      ...job,
      outputs: outputs.map((flow) => ({
        ...flow,
        resource: { ...flow.resource },
      })),
      workers: (assignments.get(job.id) ?? []).map((p) => p.id),
    };
  });
}

/** Decide once, after power and input allocation. The elapsed minute belongs to its starting day. */
export function workCrew(state: CampaignState) {
  const rates = new Map<string, number>();
  if (!state.crew?.jobs?.length) return rates;
  const minute = state.elapsedMinutes - 1;
  const { assignments } = allocate(state, minute);
  for (const [id, workers] of assignments) {
    for (const person of workers) {
      person.work = {
        day: dayOf(minute),
        minutes: minutesToday(person, minute) + 1,
        productiveMinutes: (person.work?.productiveMinutes ?? 0) + 1,
      };
      rates.set(id, (rates.get(id) ?? 0) + crewWorkFactor(state, person));
    }
  }
  return rates;
}
