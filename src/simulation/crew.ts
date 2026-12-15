import { crewWorkFactor, type Exposure } from "./crew-supplies";
import type { GameEvent } from "./events";
import { catalogue } from "../catalogue";
import type { Specialism } from "../catalogue/crew";
import type { CampaignState } from "./campaign";
import { setLaunchManifest } from "./launch-manifest";
import { BERTHS, vaultRefusal, type VaultResult } from "./vault";

import {
  departments,
  availability,
  minutesToday,
  readJobs,
  type CrewJob,
  type WorkRecord,
} from "./crew-jobs";
const rules = catalogue.crew;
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
  work?: WorkRecord | undefined;
};
export interface Passenger extends Candidate {
  vaultId: string;
  berth: number;
}
export interface Resident extends Passenger {
  reservation?: string | undefined;
  exposure?: Exposure | undefined;
  arrivedAtMinute: number;
}
export interface CrewState {
  jobs?: CrewJob[] | undefined;
  casualties?: (Resident & { cause: string; atMinute: number })[] | undefined;
  halfRations?: boolean | undefined;

  generations: number[];
  bookings: Passenger[];
  residents: Resident[];
  stranded: Candidate[];
}
function roster(state: CampaignState) {
  return rules.specialisms.map((role, i) =>
    candidate(role, state.crew?.generations[i] ?? 0),
  );
}
export function readCrew(state: CampaignState) {
  const booked = state.crew?.bookings ?? [];
  const jobs = readJobs(state);
  const working = new Set(jobs.flatMap((j) => j.workers));
  return {
    candidates: roster(state).filter((p) => !booked.some((b) => b.id === p.id)),
    bookings: booked.map((b) => ({ ...b })),
    casualties: (state.crew?.casualties ?? []).map((p) => ({
      ...p,
      work: p.work && { ...p.work },
      ...(p.exposure && { exposure: { ...p.exposure } }),
    })),
    halfRations: state.crew?.halfRations ?? false,
    departments: state.crew?.residents.length ? departments(state) : [],
    jobs,
    residents: (state.crew?.residents ?? []).map((p) => ({
      ...p,
      availability: working.has(p.id)
        ? ("working" as const)
        : availability(p, state.elapsedMinutes),
      minutesToday: minutesToday(p, state.elapsedMinutes),
      work: p.work && { ...p.work },
      ...(p.exposure && { exposure: { ...p.exposure } }),
      workFactor: crewWorkFactor(state, p),
    })),
    stranded: (state.crew?.stranded ?? []).map((p) => ({ ...p })),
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
export function bookCrew(
  state: CampaignState,
  id: string,
  vaultId: string,
): VaultResult {
  const message = unavailable(state);
  if (message) return refuse(message);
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
  const bookings = [...crew.bookings, { ...person, vaultId, berth }];
  const check = setLaunchManifest(
    { ...state, crew: { ...crew, bookings } },
    state.launchManifest,
  );
  if (!check.ok) return check;
  state.crew = { ...crew, bookings };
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
  vault.bookedBerths--;
  return { ok: true };
}

/** Preview as an atomic edit. Never leave a partial team or remove existing cargo. */
export function suggestCrew(
  state: CampaignState,
  vaultId: string,
): VaultResult {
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
  for (const person of roster(state).filter((c) =>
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
    crew.generations[i] = (crew.generations[i] ?? 0) + 1;
  }
  return events;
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
      crew.stranded.push(
        candidate(
          p.specialism,
          (crew.generations[rules.specialisms.indexOf(p.specialism)] ?? 1) - 1,
        ),
      );
      events.push(
        notice(
          state,
          p.name +
            " is waiting aboard. Restore vault power or repair the vault.",
        ),
      );
    }
  }
  return events;
}
