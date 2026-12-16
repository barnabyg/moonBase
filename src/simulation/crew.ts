import { readPresence, type PresenceHistory } from "./presence";
import {
  qualified,
  readUniversity,
  releaseCourse,
  type University,
} from "./university";
import { visitDeadline } from "./visitors";
import { stationFor } from "./field-station";
import { hiringRefusal, readPayroll, type Payroll } from "./payroll";
import { availableLocal } from "./fabrication";
import { nightWatch } from "./living-milestones";
import { readSustainability, type SupplyHistory } from "./sustainability";
import { readCare, type Treatment } from "./medical-care";
import { readOxygenRecovery, type OxygenRecovery } from "./oxygen-recovery";
import { readWaterRecovery, type WaterRecovery } from "./water-recovery";
import { expansionForecast } from "./crew-forecast";
import { forecastCrewDose, medicalRemoval, recordEvent } from "./careers";
import { MINUTES_PER_EARTH_DAY } from "./clock";
import { crewWorkFactor, type Exposure } from "./crew-supplies";
import type { GameEvent } from "./events";
import { catalogue } from "../catalogue";
import type { Specialism } from "../catalogue/crew";
import type { CampaignState } from "./campaign";
import { returnRefusal, previewReturn, rescueSeats } from "./exports";
import { setLaunchManifest, readLaunchManifest } from "./launch-manifest";
import {
  communityWindows,
  type CommunityHistory,
} from "./community-milestones";
import { communityCoverage } from "./community";
import { communityFactors, readWellbeing, type Wellbeing } from "./wellbeing";
import { BERTHS, vaultRefusal, type VaultResult } from "./vault";

import {
  departments,
  availability,
  minutesToday,
  readJobs,
  fieldCover,
  staffedSites,
  clinicalStaff,
  readTechnician,
  readLabs,
  type CrewJob,
  type WorkRecord,
} from "./crew-jobs";
const rules = catalogue.crew;
export const transitMinutes = 3 * MINUTES_PER_EARTH_DAY;
const given = [
  "Nia",
  "Esteban",
  "Yuki",
  "Ada",
  "Amir",
  "Mae",
  "Leila",
  "Arun",
  "Iris",
  "Kai",
  "Tomas",
  "Vera",
  "Sana",
  "Jules",
  "Luca",
  "Theo",
  "Min",
  "Zara",
  "Ben",
  "Aisha",
  "Noah",
  "Dara",
  "Alex",
  "Lina",
] as const;
const family = [
  "Okafor",
  "Reyes",
  "Ito",
  "Chen",
  "Khan",
  "Bell",
  "Patel",
  "Singh",
  "Hill",
  "Park",
  "Silva",
  "Costa",
  "Das",
  "Ng",
  "Ali",
  "Shah",
  "Evans",
  "Kim",
  "Roy",
  "Lee",
  "Chenier",
  "Lim",
  "Jones",
] as const;

export function candidate(specialism: Specialism, generation: number) {
  const index =
    rules.specialisms.indexOf(specialism) +
    generation * rules.specialisms.length;
  const round = Math.floor(index / (given.length * family.length));
  return {
    id: `${specialism}-${generation}`,
    specialism,
    name: `${given[index % given.length] ?? "Crew"} ${family[index % family.length] ?? "Member"}${round ? ` ${round + 1}` : ""}`,
    portrait: index,
    experienceDays: 0,
  };
}
export type Candidate = ReturnType<typeof candidate> & {
  qualifications?: Specialism[] | undefined;
  studies?: { role: Specialism; minutes: number }[] | undefined;
  visitor?: boolean | undefined;
  doseMillisieverts?: number | undefined;
  doseWarningDays?: number | undefined;
  history?: { atMinute: number; event: string }[] | undefined;
  work?: WorkRecord | undefined;
  treatment?: Treatment | undefined;
  exposure?: Exposure | undefined;
};
export interface Passenger extends Candidate {
  vaultId: string;
  berth: number;
}
export interface Resident extends Passenger {
  fieldRoverId?: string | undefined;
  wellbeing?: Wellbeing | undefined;
  reservation?: string | undefined;
  arrivedAtMinute: number;
}
export interface CrewState {
  university?: University | undefined;
  fieldEvidence?: number | undefined;
  payroll?: Payroll | undefined;
  presence?: PresenceHistory | undefined;
  community?: CommunityHistory | undefined;
  sustainability?: SupplyHistory | undefined;
  careSeed?: number | undefined;
  arrival?: { minutes: number; interruption?: string | undefined } | undefined;
  oxygenRecovery?: OxygenRecovery | undefined;
  waterRecovery?: WaterRecovery | undefined;
  parallelResearch?: boolean | undefined;
  researchHour?:
    | {
        hour: number;
        projectId: string;
        labId: string;
        changedLab: boolean;
        changedProject: boolean;
      }
    | undefined;
  contractsPaid?: number | undefined;
  projects?: import("./projects").Project[] | undefined;
  acceptedRisk?: string | undefined;
  forecastWarning?: string | undefined;
  jobs?: CrewJob[] | undefined;
  casualties?:
    | (Candidate & {
        arrivedAtMinute: number;
        vaultId?: string | undefined;
        berth?: number | undefined;
        cause: string;
        atMinute: number;
      })[]
    | undefined;
  strandedAtMinute?: number | undefined;
  halfRations?: boolean | undefined;

  generations: number[];
  bookings: Passenger[];
  residents: Resident[];
  stranded: Candidate[];
  returnIds?: string[] | undefined;
  returning?: Candidate[] | undefined;
  alumni?: Candidate[] | undefined;
}
function recruits(state: CampaignState) {
  return rules.specialisms.map((role, i) =>
    candidate(role, state.crew?.generations[i] ?? 0),
  );
}
function copyPerson<T extends Candidate>(p: T): T {
  return {
    ...p,
    ...(p.qualifications && { qualifications: [...p.qualifications] }),
    ...(p.studies && { studies: p.studies.map((s) => ({ ...s })) }),
    ...(p.history && { history: p.history.map((e) => ({ ...e })) }),
    ...(p.work && { work: { ...p.work } }),
    ...(p.treatment && { treatment: { ...p.treatment } }),
    ...(p.exposure && { exposure: { ...p.exposure } }),
  };
}
function roster(state: CampaignState): Candidate[] {
  return [...recruits(state), ...(state.crew?.alumni ?? []).map(copyPerson)];
}
export function readCrew(state: CampaignState) {
  const reserved = rescueSeats(state);
  const booked = state.crew?.bookings ?? [];
  const jobs = readJobs(state);
  const staffed = staffedSites(jobs);
  const factors = communityFactors(state, staffed);
  const university = readUniversity(state, jobs);
  const working = new Set(jobs.flatMap((j) => j.workers));
  return {
    university,
    presence: readPresence(state),
    community: {
      ...communityCoverage(state, staffed),
      windows: communityWindows(state),
    },
    payroll: readPayroll(state),
    care: readCare(state, clinicalStaff(jobs)),
    oxygenRecovery: readOxygenRecovery(state),
    waterRecovery: readWaterRecovery(state),
    sustainability: readSustainability(state),
    night: nightWatch(state),
    forecast: expansionForecast(state, jobs),
    returnPreview:
      !state.lander.trip &&
      (state.crew?.residents.length ?? 0) > (state.crew?.returnIds?.length ?? 0)
        ? previewReturn(state, readLaunchManifest(state).costMillionDollars)
        : undefined,
    returnIds: [...(state.crew?.returnIds ?? [])],
    returning: (state.crew?.returning ?? []).map(copyPerson),
    candidates: roster(state).filter((p) => !booked.some((b) => b.id === p.id)),
    bookings: booked.map(copyPerson),
    casualties: (state.crew?.casualties ?? []).map(copyPerson),
    halfRations: state.crew?.halfRations ?? false,
    departments: state.crew?.residents.length ? departments(state) : [],
    jobs,
    technician: readTechnician(state, jobs),
    labs: readLabs(state, jobs),
    contractsPaid: state.crew?.contractsPaid ?? 0,
    parallelResearch: state.crew?.parallelResearch ?? false,
    advancedInstalled:
      state.production?.find((p) => p.componentId === "thin-film-solar-panel")
        ?.installed ?? 0,
    availableLocal: availableLocal(state),
    furnaceBatch: state.furnaceBatch ?? false,
    fieldStations: state.deposits.map((d) => ({
      kindId: d.kindId,
      ...stationFor(state, d.kindId),
    })),
    fieldEvidence: state.crew?.fieldEvidence ?? 0,
    projects: (state.crew?.projects ?? []).map((p) => ({ ...p })),
    residents: (state.crew?.residents ?? []).map((p) => ({
      ...copyPerson(p),
      visitDeadline: p.visitor ? visitDeadline(p.arrivedAtMinute) : undefined,
      fieldCover: qualified(p, "geologist")
        ? fieldCover(state, p, jobs)
        : undefined,
      wellbeing: readWellbeing(p, factors(p)),
      radiation: forecastCrewDose(
        state,
        p,
        working.has(p.id)
          ? rules.shiftMinutes - minutesToday(p, state.elapsedMinutes)
          : university.course &&
              !university.course.problem &&
              [
                university.course.mentorId,
                university.course.learnerId,
              ].includes(p.id)
            ? Math.min(
                rules.courseMinutes - university.course.minutes,
                rules.shiftMinutes - minutesToday(p, state.elapsedMinutes),
              )
            : 0,
      ),
      availability: working.has(p.id)
        ? ("working" as const)
        : availability(p, state.elapsedMinutes, state.crew?.university?.course),
      minutesToday: minutesToday(p, state.elapsedMinutes),
      workFactor: crewWorkFactor(state, p),
    })),
    stranded: (state.crew?.stranded ?? []).map((p, i) => {
      const deadlineMinute =
        (state.crew?.strandedAtMinute ?? state.elapsedMinutes) + transitMinutes;
      return {
        ...copyPerson(p),
        reserved: i < reserved,
        deadlineMinute,
        remainingMinutes: deadlineMinute - state.elapsedMinutes,
      };
    }),
  };
}

function refuse(message: string): VaultResult {
  return { ok: false, message };
}
function unavailable(state: CampaignState) {
  return state.ended
    ? "The Campaign has ended."
    : state.lander.trip?.leg === "travelling-to-moon"
      ? "The manifest is locked until the Lander lands."
      : undefined;
}
function freeBerth(crew: CrewState, vaultId: string) {
  const taken = new Set(
    [...crew.bookings, ...crew.residents]
      .filter((p) => p.vaultId === vaultId)
      .map((p) => p.berth),
  );
  for (let berth = 1; berth <= BERTHS; berth++)
    if (!taken.has(berth)) return berth;
  return undefined;
}
export function hostVisitor(
  state: CampaignState,
  vaultId: string,
): VaultResult {
  const c = state.crew;
  if (state.lander.trip)
    return refuse("Wait for the Lander to land before arranging a visit.");
  if (
    c &&
    [...c.bookings, ...c.residents, ...c.stranded].some((p) => p.visitor)
  )
    return refuse("Return the current visitor before accepting another visit.");
  const scientist = recruits(state).find((p) => p.specialism === "scientist");
  if (!scientist || c?.bookings.some((p) => p.id === scientist.id))
    return refuse(
      "Remove the new scientist from Launch manifest or wait for the next flight.",
    );
  return bookCrew(state, scientist.id, vaultId, true);
}

export function bookCrew(
  state: CampaignState,
  id: string,
  vaultId: string,
  visitor = false,
): VaultResult {
  const message = unavailable(state);
  if (message) return refuse(message);
  if (state.crew?.payroll?.arrears && !visitor) return refuse(hiringRefusal);
  const crew = state.crew ?? {
    generations: rules.specialisms.map(() => 0),
    bookings: [],
    residents: [],
    stranded: [],
  };
  if (crew.bookings.length >= rules.seats)
    return refuse(
      "No free seats. Remove a passenger or wait for another Launch.",
    );
  const person = roster(state).find((c) => c.id === id);
  if (person && medicalRemoval(person))
    return refuse(
      "Retired from lunar duty after radiation exposure. Book another specialist.",
    );
  if (!person || crew.bookings.some((p) => p.id === id))
    return refuse("Choose an available candidate.");
  const vault = state.structures.find((s) => s.id === vaultId)?.vault;
  if (!vault) return refuse("Choose a commissioned Crew vault.");
  const berth = freeBerth(crew, vaultId);
  if (!berth) return refuse("This vault is full. Choose another vault.");
  const reason = vaultRefusal(
    state,
    vaultId,
    vault.occupiedBerths + vault.bookedBerths + 1,
    true,
  );
  if (reason) return refuse(reason);
  const bookings = [
    ...crew.bookings,
    { ...person, vaultId, berth, ...(visitor && { visitor }) },
  ];
  const check = setLaunchManifest(
    { ...state, crew: { ...crew, bookings } },
    state.launchManifest,
  );
  if (!check.ok) return check;
  state.crew = {
    ...crew,
    bookings,
    careSeed: state.crew?.careSeed ?? state.random.a,
    alumni: crew.alumni?.filter((p) => p.id !== id),
  };
  vault.bookedBerths++;
  return { ok: true };
}
export function cancelCrew(state: CampaignState, id: string): VaultResult {
  const message = unavailable(state);
  if (message) return refuse(message);
  const crew = state.crew;
  const booking = crew?.bookings.find((p) => p.id === id);
  const vault = state.structures.find((s) => s.id === booking?.vaultId)?.vault;
  if (!crew || !booking || !vault) return refuse("Choose a booked passenger.");
  crew.bookings = crew.bookings.filter((p) => p.id !== id);
  restoreCandidate(crew, booking);
  vault.bookedBerths--;
  return { ok: true };
}

/** Preview as an atomic edit. Never leave a partial team or remove existing cargo. */
export function suggestCrew(
  state: CampaignState,
  vaultId: string,
): VaultResult {
  if (state.crew?.payroll?.arrears) return refuse(hiringRefusal);
  if (state.crew?.bookings.length)
    return refuse(
      "Remove the booked passengers before adding the suggested team.",
    );
  const draft = {
    ...state,
    structures: state.structures.map((s) =>
      s.vault ? { ...s, vault: { ...s.vault } } : s,
    ),
  };
  const pack = catalogue.launch.items.find(
    (item) => item.brings.kind === "food",
  );
  if (pack?.brings.kind !== "food") throw Error("Missing food pack");
  const count = Math.ceil(
    (rules.starter.length *
      rules.starterDays *
      catalogue.food.perResidentDayKilograms) /
      pack.brings.kilograms,
  );
  const food = setLaunchManifest(draft, [
    ...state.launchManifest,
    { itemId: pack.id, count },
  ]);
  if (!food.ok) return food;
  for (const person of recruits(state).filter((c) =>
    rules.starter.includes(c.specialism),
  )) {
    const result = bookCrew(draft, person.id, vaultId);
    if (!result.ok)
      return refuse(
        person.name + ": " + result.message + " Try a single recruit.",
      );
  }
  state.crew = draft.crew;
  state.launchManifest = draft.launchManifest;
  state.structures = draft.structures;
  return { ok: true };
}

function notice(state: CampaignState, message: string): GameEvent {
  return { kind: "crew-travel", atMinute: state.elapsedMinutes, message };
}

/** Recheck the agreed destination before charging, preserving earlier bookings first. */
export function lockCrew(state: CampaignState): GameEvent[] {
  const crew = state.crew;
  if (!crew?.bookings.length) return [];
  const events: GameEvent[] = [];
  const requested = crew.bookings;
  crew.bookings = [];
  for (const s of state.structures) if (s.vault) s.vault.bookedBerths = 0;
  for (const passenger of requested) {
    const { vaultId, specialism, name } = passenger;
    const vault = state.structures.find((s) => s.id === vaultId)?.vault;
    const reason = vaultRefusal(
      state,
      vaultId,
      (vault?.occupiedBerths ?? 0) + (vault?.bookedBerths ?? 0) + 1,
      true,
    );
    const check = setLaunchManifest(
      { ...state, crew: { ...crew, bookings: [...crew.bookings, passenger] } },
      state.launchManifest,
    );
    if (reason || !vault || !check.ok) {
      restoreCandidate(crew, passenger);
      events.push(
        notice(
          state,
          name +
            " released from the Launch. " +
            (reason ?? (!check.ok ? check.message : "Choose another vault.")),
        ),
      );
      continue;
    }
    crew.bookings.push(passenger);
    vault.bookedBerths++;
    const i = rules.specialisms.indexOf(specialism);
    if (isNew(crew, passenger))
      crew.generations[i] = (crew.generations[i] ?? 0) + 1;
  }
  return events;
}

function personRecord(p: Candidate): Candidate {
  // Carry the career between flights, leaving the berth and any workplace reservation behind.
  const record: Candidate & Partial<Resident> = { ...p };
  delete record.berth;
  delete record.vaultId;
  delete record.arrivedAtMinute;
  delete record.reservation;
  delete record.wellbeing;
  return record;
}
function isNew(crew: CrewState, p: Candidate) {
  return (
    p.id ===
    candidate(
      p.specialism,
      crew.generations[rules.specialisms.indexOf(p.specialism)] ?? 0,
    ).id
  );
}
function restoreCandidate(crew: CrewState, p: Candidate) {
  if (!isNew(crew, p)) (crew.alumni ??= []).push(personRecord(p));
}

export function setCrewReturn(
  state: CampaignState,
  id: string,
  selected: boolean,
): VaultResult {
  if (state.ended) return refuse("The Campaign has ended.");
  if (state.lander.trip)
    return refuse("Wait for the Lander to land before changing returns.");
  const crew = state.crew;
  if (!crew?.residents.some((p) => p.id === id))
    return refuse("Choose a resident for the return flight.");
  if (crew.residents.some((p) => p.id === id && p.fieldRoverId))
    return refuse(
      "Recall the geologist in Expeditions and wait for the Rover to return.",
    );
  const ids = (crew.returnIds ?? []).filter((other) => other !== id);
  if (selected) {
    ids.push(id);
    const reason = returnRefusal(state, ids.length + crew.stranded.length);
    if (reason) return refuse(reason);
  }
  crew.returnIds = ids;
  return { ok: true };
}

export function relocateCrew(
  state: CampaignState,
  id: string,
  vaultId: string,
): VaultResult {
  if (state.ended) return refuse("The Campaign has ended.");
  const crew = state.crew;
  const resident = crew?.residents.find((person) => person.id === id);
  const p = resident ?? crew?.stranded.find((person) => person.id === id);
  if (!crew || !p) return refuse("Choose a resident or stranded passenger.");
  if (resident?.fieldRoverId)
    return refuse("Wait for the geologist to return from the Expedition.");
  const source = state.structures.find((s) => s.id === resident?.vaultId);
  if (resident && (!source?.vault || source.id === vaultId))
    return refuse("Choose a different powered vault.");
  if (
    state.lander.trip &&
    state.elapsedMinutes === state.lander.trip.legStartedAtMinute
  )
    return refuse("Wait for take-off before moving anyone.");
  const home = state.structures.find((s) => s.id === vaultId)?.vault;
  if (!home) return refuse("Choose a commissioned Crew vault.");
  const berth = freeBerth(crew, vaultId);
  if (!berth) return refuse("This vault is full. Choose another vault.");
  const reason = vaultRefusal(
    state,
    vaultId,
    home.occupiedBerths + home.bookedBerths + 1,
    true,
    source?.id,
  );
  if (reason) return refuse(reason);
  home.occupiedBerths++;
  home.trialBerths = 0;
  if (resident && source?.vault) {
    source.vault.occupiedBerths--;
    resident.vaultId = vaultId;
    resident.berth = berth;
    recordEvent(
      resident,
      state.elapsedMinutes,
      "Moved to " + vaultId + ", berth " + String(berth),
    );
    crew.acceptedRisk = undefined;
    crew.forecastWarning = undefined;
    return { ok: true };
  }
  recordEvent(p, state.elapsedMinutes, "Arrived at berth " + String(berth));
  crew.residents.push({
    ...p,
    vaultId,
    berth,
    arrivedAtMinute: state.elapsedMinutes,
  });
  crew.stranded = crew.stranded.filter((person) => person !== p);
  // Convert the rescue seat only if other stranded passengers still have priority.
  if (p.visitor) setCrewReturn(state, p.id, true);
  if (!crew.stranded.length) crew.strandedAtMinute = undefined;
  crew.acceptedRisk = undefined;
  return { ok: true };
}

export function departCrew(state: CampaignState): GameEvent[] {
  const events: GameEvent[] = [];
  const crew = state.crew;
  if (!crew || (!crew.returnIds?.length && !crew.stranded.length))
    return events;
  const aboard = crew.stranded.splice(0, rescueSeats(state)).map(personRecord);
  for (const p of aboard) recordEvent(p, state.elapsedMinutes, "Left the Moon");
  if (!crew.stranded.length) crew.strandedAtMinute = undefined;
  crew.residents = crew.residents.filter((p) => {
    if (!crew.returnIds?.includes(p.id)) return true;
    releaseCourse(crew, p.id);
    const vault = state.structures.find((s) => s.id === p.vaultId)?.vault;
    if (vault) vault.occupiedBerths--;
    if (p.visitor) {
      const paid =
        state.elapsedMinutes <= visitDeadline(p.arrivedAtMinute) &&
        (p.work?.productiveMinutes ?? 0) >= rules.shiftMinutes;
      if (paid) {
        state.fundingMillionDollars += rules.visit.grantMillionDollars;
        crew.contractsPaid = (crew.contractsPaid ?? 0) + 1;
      }
      events.push(
        notice(
          state,
          p.name +
            " left the Moon. " +
            (paid
              ? `${rules.visit.sponsor} paid $${rules.visit.grantMillionDollars}M.`
              : "Visit ended without payment."),
        ),
      );
    }
    recordEvent(p, state.elapsedMinutes, "Left the Moon");
    aboard.push(personRecord(p));
    return false;
  });
  if (!crew.residents.length) crew.halfRations = false;
  crew.returning = aboard;
  crew.returnIds = [];
  return events;
}

export function reachEarth(state: CampaignState) {
  const crew = state.crew;
  if (!crew?.returning?.length) return;
  for (const p of crew.returning) {
    delete p.visitor;
    recordEvent(p, state.elapsedMinutes, "Reached Earth");
  }
  (crew.alumni ??= []).push(...crew.returning);
  crew.returning = [];
}

/** Preserve working reservations before looking for alternative accommodation. */
export function landCrew(state: CampaignState): GameEvent[] {
  const crew = state.crew;
  if (!crew?.bookings.length) return [];
  const events: GameEvent[] = [];
  const delayed: Passenger[] = [];
  function settle(p: Passenger) {
    const home = state.structures.find((s) => s.id === p.vaultId)?.vault;
    if (!home || vaultRefusal(state, p.vaultId, home.occupiedBerths + 1))
      return false;
    home.occupiedBerths++;
    home.trialBerths = 0;
    recordEvent(p, state.elapsedMinutes, "Arrived at berth " + String(p.berth));
    crew?.residents.push({ ...p, arrivedAtMinute: state.elapsedMinutes });
    return true;
  }
  for (const p of crew.bookings) if (!settle(p)) delayed.push(p);
  crew.bookings = [];
  for (const s of state.structures) if (s.vault) s.vault.bookedBerths = 0;
  for (const p of delayed) {
    const alternative = state.structures.find((s) => {
      if (!s.vault) return false;
      const berth = freeBerth(crew, s.id);
      return berth !== undefined && settle({ ...p, vaultId: s.id, berth });
    });
    if (alternative)
      events.push(
        notice(
          state,
          p.name +
            " moved to " +
            alternative.id +
            " because the booked berth was unavailable.",
        ),
      );
    else {
      recordEvent(p, state.elapsedMinutes, "Stranded at landing");
      crew.stranded.push(personRecord(p));
      crew.strandedAtMinute = state.elapsedMinutes;
      events.push(
        notice(
          state,
          p.name +
            " is waiting aboard with 3 Earth Days of transit supplies. Repair or power a vault, then open Launch manifest to relocate or return.",
        ),
      );
    }
  }
  const guest = crew.residents.find((p) => p.visitor);
  if (guest && guest.arrivedAtMinute === state.elapsedMinutes) {
    const seat = setCrewReturn(state, guest.id, true);
    events.push(
      notice(
        state,
        guest.name +
          (seat.ok
            ? " has a return seat. Reserve the visitor at a laboratory in Crew jobs."
            : " needs a return seat. " + seat.message),
      ),
    );
  }
  return events;
}

export function checkTransit(state: CampaignState): GameEvent[] {
  const crew = state.crew;
  const arrivedAtMinute = crew?.strandedAtMinute;
  if (
    !crew ||
    arrivedAtMinute === undefined ||
    state.elapsedMinutes < arrivedAtMinute + transitMinutes
  )
    return [];
  const cause = "exhausted transit supplies";
  const events = crew.stranded.map((person): GameEvent => {
    recordEvent(person, state.elapsedMinutes, "Died from " + cause);
    (crew.casualties ??= []).push({
      ...person,
      arrivedAtMinute,
      atMinute: state.elapsedMinutes,
      cause,
    });
    return {
      kind: "crew-danger",
      atMinute: state.elapsedMinutes,
      message:
        person.name +
        " died from " +
        cause +
        ". Check vault power before the next Launch.",
    };
  });
  crew.stranded = [];
  crew.strandedAtMinute = undefined;
  return events;
}
