import { qualified } from "./university";
import { nextFraction, seedRandom } from "./random";
import { catalogue } from "../catalogue";
import { inStock, takeFromStock } from "./stockpile";
import type { CampaignState } from "./campaign";
import type { Resident } from "./crew";
import { recordEvent } from "./careers";
const { care } = catalogue.crew;

export interface Treatment {
  cause: "dehydration" | "hunger" | "oxygen loss" | "work injury";
  remaining: number;
  supplied: boolean;
}

// One minute of full supply clears one minute of debt. Work can only
// resume strictly below every threshold, even after treatment is complete.
function deficitMinutes(p: Resident) {
  const e = p.exposure;
  if (!e) return 0;
  const limits = catalogue.crew.survivalMinutes;
  return Math.max(
    0,
    1 +
      Math.floor(
        Math.max(
          e.airUsed - care.emergencyAirMinutes,
          e.waterDebt - limits.waterIncapacity,
          e.foodDebt - limits.foodIncapacity,
        ),
      ),
  );
}

export function readCare(state: CampaignState, working: Set<string>) {
  const residents = state.crew?.residents ?? [];
  const medics = residents
    .filter((p) => qualified(p, "medic") && working.has(p.id))
    .map((p) => p.name);
  const supplies = inStock(state, "medical-kit");
  const capacity = medics.length * care.bedsPerMedic;
  const population = residents.filter((p) => !p.visitor).length;
  const requiredBeds = Math.ceil(population / care.residentsPerBed);
  let free = capacity,
    kits = Math.floor(supplies / care.kitsPerAdmission);
  const patients = residents
    .filter((p) => p.treatment)
    .sort(
      (a, b) => Number(b.treatment?.supplied) - Number(a.treatment?.supplied),
    )
    .flatMap((p) => {
      const t = p.treatment;
      if (!t) return [];
      const admitted = free > 0 && (t.supplied || kits > 0);
      if (admitted) {
        free--;
        if (!t.supplied) kits--;
      }
      return [
        {
          id: p.id,
          name: p.name,
          cause: t.cause,
          admitted,
          paid: t.supplied,
          minutes: Math.max(
            deficitMinutes(p),
            Math.ceil(t.remaining / (admitted ? care.treatmentSpeed : 1)),
          ),
        },
      ];
    });
  const availableBeds = Math.min(free, kits);
  const staffedBeds = capacity - free + availableBeds;
  return {
    patients,
    medics,
    capacity,
    supplies,
    staffedBeds,
    availableBeds,
    population,
    requiredBeds,
    covered: population >= care.coverResidents && staffedBeds >= requiredBeds,
  };
}

export function admitPatients(state: CampaignState, working: Set<string>) {
  const admitted = new Set<string>();
  if (!working.size || !state.crew?.residents.some((p) => p.treatment))
    return admitted;
  for (const p of readCare(state, working).patients) {
    if (
      p.admitted &&
      (p.paid ||
        takeFromStock(state, [
          { componentId: "medical-kit", count: care.kitsPerAdmission },
        ]))
    )
      admitted.add(p.id);
  }
  return admitted;
}

// A separate draw per person and complete hour. Reopening a save, an
// unrelated hire or a different roster order must not reroll the outcome.
function injured(state: CampaignState, p: Resident) {
  const minutes = p.work?.productiveMinutes;
  if (
    !minutes ||
    minutes % 60 ||
    (p.specialism !== "engineer" && p.specialism !== "technician") ||
    !state.crew
  )
    return false;
  const seed = (state.crew.careSeed ??= state.random.a);
  return (
    nextFraction(seedRandom((seed + p.portrait * 10000 + minutes / 60) >>> 0)) <
    care.injuryChancePerHour
  );
}

export function settleCare(
  state: CampaignState,
  p: Resident,
  admitted: boolean,
  food: number,
  worked: boolean,
) {
  const e = p.exposure;
  if (!e) return;
  if (p.treatment) {
    if (admitted) p.treatment.supplied = true;
    if (e.airShort || e.waterShort || food < 1 - 1e-8) return;
    p.treatment.remaining -= admitted ? care.treatmentSpeed : 1;
    if (p.treatment.remaining <= 0 && deficitMinutes(p) > 0)
      p.treatment.remaining = 1;
    if (p.treatment.remaining <= 0) {
      p.treatment = undefined;
      recordEvent(p, state.elapsedMinutes, "Finished recovery");
    }
    return;
  }
  const limits = catalogue.crew.survivalMinutes;
  const cause =
    e.airUsed >= care.emergencyAirMinutes
      ? "oxygen loss"
      : e.waterDebt >= limits.waterIncapacity
        ? "dehydration"
        : e.foodDebt >= limits.foodIncapacity
          ? "hunger"
          : worked && injured(state, p)
            ? "work injury"
            : undefined;
  if (cause) {
    p.treatment = {
      cause,
      remaining: care.vaultRecoveryMinutes,
      supplied: false,
    };
    recordEvent(p, state.elapsedMinutes, "Off duty from " + cause);
  }
}
