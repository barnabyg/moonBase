import { gardenAt, nutrientPacks, gardenSupplyProblem } from "./garden";
import { undertakingJobs } from "./undertakings";
import { qualified, attending, teach, type Course } from "./university";
import { facility } from "../catalogue/community";
import { medicalRemoval, recordEvent } from "./careers";
import { crewWorkFactor, incapacitated } from "./crew-supplies";
import { labProblem } from "./projects";
import { technicianTask, technicianPreview } from "./technicians";
import { projectComplete, isStaffedLab, catalogue } from "../catalogue";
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
export function availability(
  person: Resident,
  minute: number,
  course?: Course,
) {
  if (person.fieldRoverId) return "on Expedition";
  if (incapacitated(person)) return "incapacitated";
  if (person.arrivedAtMinute > minute) return "arriving";
  if (minutesToday(person, minute) >= catalogue.crew.shiftMinutes)
    return "resting";
  if (attending(course, person.id)) return "training";
  return "available";
}

export interface Workplace {
  id: string;
  specialism: Specialism;
  clinical?: boolean;
  capacity: number;
  ready: boolean;
}

function workplaces(state: CampaignState): Workplace[] {
  const result: Workplace[] = [];
  for (const s of state.structures) {
    const room = facility(s.structureTypeId);
    if (room) {
      result.push({
        id: s.id,
        specialism: room.specialism,
        capacity: 1,
        ready: s.powered && !s.switchedOff && s.conditionPercent > 0,
      });
      continue;
    }
    if (s.structureTypeId === "infirmary") {
      result.push({
        id: s.id,
        specialism: "medic",
        clinical: true,
        capacity: catalogue.crew.care.medicsPerInfirmary,
        ready: s.powered && s.conditionPercent > 0,
      });
      continue;
    }
    if (isStaffedLab(s.structureTypeId)) {
      result.push({
        id: s.id,
        specialism: "scientist",
        capacity: catalogue.crew.laboratoryCapacity,
        ready:
          !!state.crew?.projects?.some((p) => p.labId === s.id) &&
          !labProblem(state, s),
      });
      continue;
    }
    if (s.crop) {
      const garden = gardenAt(state, s.id);
      result.push({
        id: s.id,
        specialism: "botanist",
        capacity: 1,
        ready:
          s.powered &&
          s.crop.mode !== "science" &&
          (!garden || !gardenSupplyProblem(state)) &&
          (s.growingMinutes > 0 ||
            (state.food?.nutrients ?? 0) >= nutrientPacks(garden)),
      });
      continue;
    }
    const recipe = workingRecipeOf(s);
    if (
      s.structureTypeId === "water-recovery-plant" ||
      s.structureTypeId === "carbon-dioxide-processor"
    )
      continue; // Fixed yield from a finite stream.
    const array = s.structureTypeId === "array-works";
    if (!recipe || (!array && !outputsOf(state, s, recipe).length)) continue;
    result.push({
      id: s.id,
      specialism: "engineer",
      capacity: 1,
      ready:
        (!array || recipe.id === "thin-film-panels") &&
        s.powered &&
        !plantCantRun(state, s, new Map()),
    });
  }
  const field = state.crew?.projects?.find((p) => p.id === "field-geology");
  if (field && field.workedMinutes < catalogue.crew.shiftMinutes * 2) {
    result.push({
      id: field.id,
      specialism: "geologist",
      capacity: 1,
      ready: result.some((j) => j.id === field.labId && j.ready),
    });
  }
  const study = state.crew?.projects?.find(
    (p) => p.id === "advanced-purification",
  );
  if (study) {
    const spec = catalogue.crew.projects.find((p) => p.id === study.id);
    if (spec && !projectComplete(spec, study))
      result.push({
        id: study.id,
        specialism: "engineer",
        capacity: 1,
        ready: result.some((j) => j.id === study.labId && j.ready),
      });
  }
  if (
    state.maintenance.length ||
    state.crew?.jobs?.some(
      (j) => j.id === "technician" || j.id === "maintenance",
    ) ||
    state.crew?.residents.some((p) => p.reservation === "maintenance")
  ) {
    result.push({
      id: "maintenance",
      specialism: "technician",
      capacity: 1,
      ready:
        !!technicianTask(state) &&
        state.structures.some((s) => s.vault && s.powered),
    });
  }
  if (state.undertakings) result.push(...undertakingJobs(state));
  return result;
}

/** Readiness can change during play. A blocked workplace still holds its reservations. */
export function validReservations(state: CampaignState) {
  const people = state.crew?.residents.filter(
    (p) => p.reservation !== undefined,
  );
  if (!people?.length) return true;
  const sites = workplaces(state);
  return people.every((person) => {
    const site = sites.find((s) => s.id === person.reservation);
    if (!site || !qualified(person, site.specialism) || site.capacity <= 0)
      return false;
    site.capacity--;
    return true;
  });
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
    if (attending(state.crew?.university?.course, personId))
      return {
        ok: false as const,
        message: "Pause the university course first.",
      };
    if (medicalRemoval(person))
      return {
        ok: false as const,
        message:
          "Removed from duty for radiation exposure. Choose another specialist.",
      };
    const places = workplaces(state);
    const site = places.find((s) => s.id === id);
    if (!site || !qualified(person, site.specialism))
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
    // Choosing a named workplace should work even when staffing started at zero.
    const reserved = (state.crew?.residents ?? []).filter(
      (p) =>
        p.id !== personId &&
        p.reservation !== undefined &&
        places.some(
          (j) => j.id === p.reservation && j.specialism === site.specialism,
        ),
    );
    const job = plan(state).find((j) => j.id === id);
    const department = departments(state).find((g) => g.id === site.specialism);
    const needed = 1 + reserved.filter((p) => p.reservation === id).length;
    if (job && job.target < needed) setCrewJob(state, id, needed, job.priority);
    if (department && department.target <= reserved.length)
      setCrewJob(
        state,
        department.id,
        reserved.length + 1,
        department.priority,
      );
  }
  person.reservation = id;
  return { ok: true as const };
}

function allocate(state: CampaignState, minute: number, previewSite?: string) {
  const jobs = plan(state);
  const first = allocateWorkers(state, minute, jobs, previewSite);
  // If only one specialism is available, release those workers for other sites.
  const study = state.crew?.projects?.find(
    (p) => p.id === "advanced-purification",
  );
  if (!study?.labId) return first;
  const engineer = !!first.assignments.get(study.id)?.length;
  const scientists = !!first.assignments.get(study.labId)?.length;
  if (engineer === scientists) return first;
  const other = allocateWorkers(
    state,
    minute,
    jobs.filter((j) => j.id !== study.labId && j.id !== study.id),
    previewSite,
  );
  return { jobs, assignments: other.assignments };
}

export function scheduledSites(state: CampaignState) {
  const { assignments } = allocate(state, state.elapsedMinutes - 1);
  return new Set(
    [...assignments].filter(([, workers]) => workers.length).map(([id]) => id),
  );
}
export function fieldCover(
  state: CampaignState,
  person: Resident,
  jobs: ReturnType<typeof readJobs>,
) {
  if (
    !jobs.some(
      (j) => j.id === "field-geology" && j.workers.includes(person.id),
    ) ||
    !state.crew
  )
    return;
  const crew = {
    ...state.crew,
    residents: state.crew.residents.filter((p) => p !== person),
  };
  const cover = allocate(
    { ...state, crew },
    state.elapsedMinutes,
  ).assignments.get("field-geology")?.[0];
  return cover
    ? cover.name + " takes over sample analysis."
    : "Leaves sample analysis uncovered. Field geology continues with scientists alone.";
}
function allocateWorkers(
  state: CampaignState,
  minute: number,
  jobs: ReturnType<typeof plan>,
  previewSite?: string,
) {
  const people = (state.crew?.residents ?? [])
    .filter(
      (p) =>
        availability(p, minute, state.crew?.university?.course) === "available",
    )
    .sort(
      (a, b) =>
        b.experienceDays - a.experienceDays || a.id.localeCompare(b.id, "en"),
    );
  const assignments = new Map<string, Resident[]>();
  const remaining = new Map(
    departments(state, jobs).map((g) => [g.id, g.target]),
  );
  if (previewSite) {
    const site = jobs.find((j) => j.id === previewSite);
    if (site) {
      site.target = 1;
      remaining.set(site.specialism, 1);
    }
  }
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
        (p) => p.reservation === job.id && qualified(p, job.specialism),
      );
      if (index < 0)
        index = people.findIndex(
          (p) => p.reservation === undefined && qualified(p, job.specialism),
        );
      if (index < 0) break;
      workers.push(...people.splice(index, 1));
    }
    remaining.set(job.specialism, needed - workers.length);
    assignments.set(job.id, workers);
  }
  const field = state.crew?.projects?.find((p) => p.id === "field-geology");
  if (field?.labId && !assignments.get(field.labId)?.length)
    assignments.delete(field.id);
  return { jobs, assignments };
}
/** Hold Robot speed and supplies constant, allowing for the specialist's remaining shift. */
export function readTechnician(
  state: CampaignState,
  jobs: ReturnType<typeof readJobs>,
) {
  const job = jobs.find((j) => j.id === "maintenance");
  if (!job) return;
  const task = technicianTask(state);
  if (!task || !job.ready) return;
  const person = job.workers.length
    ? state.crew?.residents.find((p) => p.id === job.workers[0])
    : allocate(state, state.elapsedMinutes, job.id).assignments.get(
        job.id,
      )?.[0];
  return technicianPreview(
    state,
    task,
    person,
    person ? minutesToday(person, state.elapsedMinutes) : 0,
    !!job.workers.length,
  );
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
  const working = new Set<string>();
  const clinicians = new Set<string>();
  const graduateRoles = new Set<Specialism>();
  if (!state.crew?.jobs?.length && !state.crew?.university?.course)
    return { rates, working, clinicians, graduateRoles };
  const minute = state.elapsedMinutes - 1;
  const { jobs, assignments } = allocate(state, minute);
  for (const job of jobs)
    for (const person of assignments.get(job.id) ?? []) {
      if (job.clinical) clinicians.add(person.id);
      if (person.qualifications?.includes(job.specialism))
        graduateRoles.add(job.specialism);
    }
  if (state.crew.university?.course)
    assignments.set("university", teach(state));
  for (const [id, workers] of assignments) {
    for (const person of workers) {
      if (id !== "university")
        rates.set(id, (rates.get(id) ?? 0) + crewWorkFactor(state, person));
      working.add(person.id);
      person.work = {
        day: dayOf(minute),
        minutes: minutesToday(person, minute) + 1,
        productiveMinutes: (person.work?.productiveMinutes ?? 0) + 1,
      };
      if (person.work.productiveMinutes % catalogue.crew.shiftMinutes === 0) {
        person.experienceDays++;
        if (person.experienceDays === 1)
          recordEvent(person, state.elapsedMinutes, "Completed first shift");
        if (
          person.experienceDays * catalogue.crew.experiencePercentPerShift ===
          catalogue.crew.maxExperiencePercent
        )
          recordEvent(
            person,
            state.elapsedMinutes,
            "Reached maximum work bonus",
          );
      }
    }
  }
  return { rates, working, clinicians, graduateRoles };
}

/** Price the opportunity cost with the same allocation and shifts as a real acceptance.
 * No sample or work is spent by inspecting an offer. */
export function previewContract(
  state: CampaignState,
  id: string,
  labId: string,
) {
  const crew = state.crew;
  const current = crew?.projects ?? [];
  if (
    !crew ||
    current.some((p) => p.labId === labId) ||
    !catalogue.crew.projects.some((p) => p.id === id && "sponsor" in p)
  )
    return [];
  const work = current.find(
    (p) => p.id === id && p.deadlineMinute !== undefined,
  );
  const projects = [
    ...current.filter((p) => p.id !== id),
    { id, labId, workedMinutes: work?.workedMinutes ?? 0 },
  ];
  const projected = { ...state, crew: { ...crew, projects } };
  return readLabs(projected, readJobs(projected));
}

/** Hold current jobs and supplies fixed, but refill seats when shifts end.
 * The copy only changes work totals and experience at shift boundaries. */
function projectedFinish(state: CampaignState, id: string, remaining: number) {
  if (!state.crew) return;
  const crew = {
    ...state.crew,
    residents: state.crew.residents.map((p) => ({ ...p })),
  };
  const draft = { ...state, crew };
  const day = MINUTES_PER_EARTH_DAY,
    shift = catalogue.crew.shiftMinutes;
  const start = state.elapsedMinutes;
  // At least one full shift every day at the minimum work rate.
  const limit =
    start +
    day *
      (2 +
        Math.ceil(
          remaining /
            (shift *
              catalogue.crew.halfRationWorkFactor *
              catalogue.crew.wellbeing.impairedFactor),
        ));
  for (let now = start; now < limit;) {
    const { assignments } = allocate(draft, now);
    const working = [...assignments.values()].flat();
    const interval = Math.min(
      day - (now % day),
      ...working.map((p) => shift - minutesToday(p, now)),
    );
    const scientists = [...(assignments.get(id) ?? [])];
    if (crew.projects?.some((p) => p.labId === id && p.id === "field-geology"))
      scientists.push(...(assignments.get("field-geology") ?? []));
    for (let m = 0; m < interval && scientists.length; m++) {
      let rate = 0;
      for (const p of scientists) rate += crewWorkFactor(draft, p, m);
      remaining -= rate;
      if (remaining <= 1e-8) return now - start + m + 1;
    }
    for (const p of working) {
      const past = p.work?.productiveMinutes ?? 0;
      p.experienceDays += Math.floor(((past % shift) + interval) / shift);
      p.work = {
        day: dayOf(now),
        minutes: minutesToday(p, now) + interval,
        productiveMinutes: past + interval,
      };
    }
    now += interval;
  }
}

export function readLabs(
  state: CampaignState,
  jobs: ReturnType<typeof readJobs>,
) {
  const labs = state.structures.filter((s) => isStaffedLab(s.structureTypeId));
  if (!labs.length) return [];
  const start = state.elapsedMinutes;
  const untilTomorrow = MINUTES_PER_EARTH_DAY - (start % MINUTES_PER_EARTH_DAY);
  const next = allocate(state, start + untilTomorrow);
  return labs.map((s) => {
    const job = jobs.find((j) => j.id === s.id);
    const project = state.crew?.projects?.find((p) => p.labId === s.id);
    const spec = catalogue.crew.projects.find((p) => p.id === project?.id);
    const workers =
      state.crew?.residents.filter((p) => job?.workers.includes(p.id)) ?? [];
    const tomorrow = next.assignments.get(s.id) ?? [];
    const rate = tomorrow.reduce((sum, p) => sum + crewWorkFactor(state, p), 0);
    const problem =
      (state.crew?.university?.course?.labId === s.id
        ? "Lunar university. Pause the course in Crew jobs to free this laboratory."
        : labProblem(state, s)) ??
      (project?.id === "advanced-purification" &&
      job?.target &&
      state.crew?.jobs?.find((j) => j.id === "scientist")?.target &&
      !next.assignments.get(project.id)?.length
        ? "Assign an engineer to Advanced purification in Crew jobs. Check both specialists’ health and reservations."
        : !project
          ? "Choose a project in Research Tasks → Staffed projects."
          : !job?.target ||
              !state.crew?.jobs?.find((j) => j.id === "scientist")?.target
            ? "Assign a scientist in Crew jobs and check the laboratory limit."
            : !workers.length
              ? rate
                ? "Resting until next Earth Day."
                : "Book a scientist or check health, priorities and reservations in Crew jobs."
              : undefined);
    return {
      id: s.id,
      problem,
      rate,
      finishInMinutes:
        spec && project && rate
          ? projectedFinish(
              state,
              s.id,
              spec.personDays * catalogue.crew.shiftMinutes -
                project.workedMinutes,
            )
          : undefined,
      workers: workers.length,
    };
  });
}

export function staffedSites(jobs: ReturnType<typeof readJobs>) {
  return new Set(jobs.filter((j) => j.workers.length).map((j) => j.id));
}
export function clinicalStaff(jobs: ReturnType<typeof readJobs>) {
  return new Set(jobs.filter((j) => j.clinical).flatMap((j) => j.workers));
}
