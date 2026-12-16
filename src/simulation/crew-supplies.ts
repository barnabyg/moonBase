import { releaseCourse } from "./university";
import { visitDeadline } from "./visitors";
import { fieldWindow } from "./field-station";
import { recallFieldwork } from "./fieldwork";
import {
  communityFactors,
  settleWellbeing,
  wellbeingWorkFactor,
} from "./wellbeing";
import { collectOrganics } from "./nutrient-recovery";
import { settleCare, admitPatients } from "./medical-care";
import {
  medicalRemoval,
  forecastCrewDose,
  absorbCrewDose,
  bonusPercent,
  recordEvent,
} from "./careers";
import { collectBreath } from "./oxygen-recovery";
import { collectWastewater } from "./water-recovery";
import type { GameEvent } from "./events";
import { catalogue } from "../catalogue";
import type { Resident } from "./crew";
import type { CampaignState } from "./campaign";
import { MINUTES_PER_EARTH_DAY } from "./clock";
import { reserveKilograms } from "./life-support-reserve";

const day = MINUTES_PER_EARTH_DAY;
/** All deadlines and deficits use game-minutes. */
export const survival = { day, ...catalogue.crew.survivalMinutes };

export interface CrewSupply {
  /** Fractions of one minute's needs met, per resident of this vault. */
  oxygen: number;
  water: number;
  food: number;
  power?: "backup" | "failed" | "broken";
}

/** Account for the elapsed minute before newly landed people or cargo join the base. */
export function useCrewSupplies(state: CampaignState): Map<string, CrewSupply> {
  const served = new Map<string, CrewSupply>();
  const onboard = state.crew?.residents.filter((p) => p.fieldRoverId) ?? [];
  const count = (state.crew?.residents.length ?? 0) - onboard.length;
  if (!count) return served;
  const foodDemand =
    (count *
      (state.crew?.halfRations ? 0.5 : 1) *
      catalogue.food.perResidentDayKilograms) /
    MINUTES_PER_EARTH_DAY;
  const food = Math.min(1, (state.food?.kilograms ?? 0) / foodDemand);
  if (state.food) {
    collectOrganics(state.food, Math.min(foodDemand, state.food.kilograms));
    state.food.kilograms = Math.max(0, state.food.kilograms - foodDemand);
  }
  const homes = state.structures.flatMap(({ id, vault }) => {
    if (!vault?.occupiedBerths) return [];
    const occupants =
      vault.occupiedBerths - onboard.filter((p) => p.vaultId === id).length;
    if (!occupants) return [];
    const supply = { oxygen: 0, water: 0, food };
    served.set(id, supply);
    return [{ vault, supply, occupants }];
  });
  for (const stock of state.lifeSupport) {
    const id = stock.stockId;
    if (id !== "oxygen" && id !== "water") continue;
    const field = id === "oxygen" ? "oxygenKilograms" : "waterKilograms";
    const demandPerPerson = catalogue.crew[id] / MINUTES_PER_EARTH_DAY;
    const requests = homes.map(({ vault, supply, occupants }) => {
      const need = demandPerPerson * occupants;
      const missing = Math.max(0, need - vault[field]);
      return { vault, supply, need, missing };
    });
    const short = requests.reduce((sum, r) => sum + r.missing, 0);
    const demand = demandPerPerson * count;
    const common = Math.min(
      demand,
      Math.max(0, stock.kilograms - reserveKilograms(id)),
    );
    stock.kilograms -= common;
    // When common supplies are scarce, share them among homes unable to cover their own demand first.
    for (const { vault, supply, need, missing } of requests) {
      const shared =
        common >= demand
          ? need
          : common < short
            ? (common * missing) / short
            : missing +
              ((common - short) * (need - missing)) / (demand - short);
      const local = Math.min(vault[field], Math.max(0, need - shared));
      vault[field] -= local;
      if (id === "water") collectWastewater(state, shared + local);
      supply[id] = Math.min(1, (shared + local) / need);
    }
  }
  return served;
}

export interface Exposure {
  foodDebt: number;
  waterDebt: number;
  airUsed: number;
  danger?: string | undefined;
  airShort?: boolean | undefined;
  waterShort?: boolean | undefined;
}

export function incapacitated(person: Resident) {
  return (
    !!person.treatment ||
    medicalRemoval(person) ||
    !!(
      person.exposure &&
      (person.exposure.foodDebt >= survival.foodIncapacity ||
        person.exposure.waterDebt >= survival.waterIncapacity)
    )
  );
}
export function crewWorkFactor(
  state: CampaignState,
  person: Resident,
  extraMinutes = 0,
) {
  if (incapacitated(person)) return 0;
  return (
    wellbeingWorkFactor(person) *
    (1 + bonusPercent(person, extraMinutes) / 100) *
    (state.crew?.halfRations ? catalogue.crew.halfRationWorkFactor : 1)
  );
}

function alert(state: CampaignState, message: string): GameEvent {
  return { kind: "crew-danger", atMinute: state.elapsedMinutes, message };
}

export function recordCasualty(
  state: CampaignState,
  person: Resident,
  cause: string,
): GameEvent {
  const crew = state.crew;
  const home = state.structures.find((s) => s.id === person.vaultId)?.vault;
  if (!crew || !home || !crew.residents.includes(person))
    throw Error("Missing resident or vault");
  releaseCourse(crew, person.id);
  home.occupiedBerths--;
  crew.residents = crew.residents.filter((p) => p !== person);
  if (crew.returnIds?.includes(person.id))
    crew.returnIds = crew.returnIds.filter((id) => id !== person.id);
  recordEvent(person, state.elapsedMinutes, "Died from " + cause);
  delete person.wellbeing;
  (crew.casualties ??= []).push({
    ...person,
    cause,
    atMinute: state.elapsedMinutes,
  });
  if (!crew.residents.length) crew.halfRations = false;
  return alert(
    state,
    person.name +
      " died from " +
      cause +
      ". Berth released. Review staffing and supplies.",
  );
}

function restoreAir(state: CampaignState, person: Resident, airUsed: number) {
  const home = state.structures.find((s) => s.id === person.vaultId)?.vault;
  const oxygen = state.lifeSupport.find((s) => s.stockId === "oxygen");
  if (!home || !oxygen || !airUsed) return airUsed;
  const rate = catalogue.crew.oxygen / day;
  const need = Math.min(1, airUsed) * rate;
  const shared = Math.min(
    need,
    Math.max(0, oxygen.kilograms - reserveKilograms("oxygen")),
  );
  oxygen.kilograms -= shared;
  const local = Math.min(need - shared, home.oxygenKilograms);
  home.oxygenKilograms -= local;
  return Math.max(0, airUsed - (shared + local) / rate);
}

function deficit(debt: number, served: number) {
  return Math.max(0, debt + (served >= 1 - 1e-8 ? -1 : 1 - served));
}

export function settleCrew(
  state: CampaignState,
  supplies: Map<string, CrewSupply>,
  working: Set<string>,
  rates: ReadonlyMap<string, number>,
  clinicians: Set<string>,
  forecast = false,
) {
  const events: GameEvent[] = [];
  const requests: string[] = [];
  const factors = communityFactors(state, rates);
  function updateWellbeing(p: Resident) {
    if (settleWellbeing(state, p, factors(p))) {
      recordEvent(p, state.elapsedMinutes, "Requested a return to Earth");
      requests.push(p.name);
    }
  }
  const admitted = admitPatients(state, clinicians);
  const warnings = new Map<string, string[]>();
  let breathedKilograms = 0;
  for (const { id, vault, powered, conditionPercent } of state.structures) {
    const supply = supplies.get(id);
    if (!supply || !vault || powered) continue;
    const available = vault.backupMinutes ?? survival.backup;
    if (conditionPercent <= 0) {
      supply.power = "broken";
      supply.oxygen = 0;
    } else {
      vault.backupMinutes = Math.max(0, available - 1);
      supply.power = available >= 1 ? "backup" : "failed";
      supply.oxygen *= Math.min(1, available);
    }
  }
  for (const p of state.crew?.residents ?? []) {
    if (p.fieldRoverId) {
      const previouslyRemoved = medicalRemoval(p);
      if (absorbCrewDose(state, p, false))
        events.push(
          recordCasualty(
            state,
            p,
            "reaching the Radiation Dose limit in the Rover",
          ),
        );
      else {
        updateWellbeing(p);
        if (!previouslyRemoved && medicalRemoval(p)) {
          const trip = state.expeditions.find(
            (e) => e.roverId === p.fieldRoverId,
          );
          const work = trip && fieldWindow(trip);
          if (!work || state.elapsedMinutes < work.end)
            recallFieldwork(state, p.fieldRoverId);
          events.push(
            alert(
              state,
              p.name +
                " removed from duty for radiation exposure. Check return in Expeditions and send home in Launch manifest.",
            ),
          );
        }
      }
      continue;
    }
    const supply = supplies.get(p.vaultId);
    if (!supply || p.arrivedAtMinute === state.elapsedMinutes) continue;
    if (p.visitor && !forecast) {
      const remaining = visitDeadline(p.arrivedAtMinute) - state.elapsedMinutes;
      if (remaining === day || !remaining)
        events.push({
          kind: "crew-warning",
          atMinute: state.elapsedMinutes,
          message: remaining
            ? p.name +
              "'s visit expires in one Earth Day. Check work in Contracts and the return seat in Launch manifest."
            : p.name +
              " missed the return window. No payment. Keep supplying the visitor and send them home in Launch manifest.",
        });
    }
    const e: Exposure = (p.exposure ??= {
      foodDebt: 0,
      waterDebt: 0,
      airUsed: 0,
    });
    breathedKilograms += (supply.oxygen * catalogue.crew.oxygen) / day;
    const food = supply.food * (state.crew?.halfRations ? 0.5 : 1);
    e.foodDebt = deficit(e.foodDebt, food);
    e.waterDebt = deficit(e.waterDebt, supply.water);
    e.airUsed =
      supply.oxygen >= 1 - 1e-8
        ? restoreAir(state, p, e.airUsed)
        : e.airUsed + 1 - supply.oxygen;
    e.airShort = supply.oxygen < 1 - 1e-8;
    e.waterShort = supply.water < 1 - 1e-8;
    const wasRemoved = medicalRemoval(p);
    const cause = absorbCrewDose(state, p, working.has(p.id))
      ? "reaching the Radiation Dose limit"
      : e.airUsed >= survival.air - 1e-8
        ? supply.power === "broken"
          ? "air loss in a Broken vault"
          : supply.power === "failed"
            ? "air loss after backup power failed"
            : "oxygen loss after emergency air ran out"
        : e.waterDebt >= survival.waterDeath - 1e-8
          ? "dehydration after water ran out"
          : e.foodDebt >= survival.foodDeath - 1e-8
            ? "starvation after insufficient food"
            : undefined;
    if (cause) {
      events.push(recordCasualty(state, p, cause));
      continue;
    }
    updateWellbeing(p);
    settleCare(
      state,
      p,
      admitted.has(p.id),
      food,
      !forecast && working.has(p.id),
    );
    const issues = [];
    if (supply.power === "backup")
      issues.push(
        "on backup power. Switch off optional Plants on this network to conserve power",
      );
    if (supply.power === "broken")
      issues.push("Broken vault. Prioritise repair and check spare Components");
    if (supply.power === "failed")
      issues.push("power exhausted. Restore power");
    if (e.airUsed > 0 && supply.oxygen < 1 - 1e-8)
      issues.push(
        supply.power === "failed" || supply.power === "broken"
          ? "emergency air in use"
          : "emergency air in use. Restore oxygen",
      );
    if (supply.water < 1 - 1e-8) issues.push("no water. Refill stores");
    if (supply.food < 1 - 1e-8) issues.push("food shortfall. Import food");
    if (medicalRemoval(p)) {
      if (!wasRemoved)
        issues.push(
          "removed from duty for radiation exposure. Return to Earth",
        );
      const left =
        forecastCrewDose(state, p, 0).limitAtMinute - state.elapsedMinutes;
      const threshold = catalogue.radiation.warningEarthDaysLeft
        .filter((d) => left <= d * day)
        .at(-1);
      if (threshold !== undefined && threshold !== p.doseWarningDays) {
        p.doseWarningDays = threshold;
        const message =
          "Radiation Dose limit within " +
          String(threshold) +
          (threshold === 1 ? " day. " : " days. ") +
          (state.lander.trip
            ? "Compare landing against Last safe return in Crew jobs."
            : "Choose Return in Launch manifest and send the Lander immediately.");
        const names = warnings.get(message) ?? [];
        names.push(p.name);
        warnings.set(message, names);
      }
    } else if (p.treatment)
      issues.push(
        "off duty from " + p.treatment.cause + ". Check treatment in Crew jobs",
      );
    else if (!crewWorkFactor(state, p))
      issues.push("unable to work. Restore full supplies");
    const danger = issues.join(". ");
    if (danger && danger !== e.danger) {
      const people = warnings.get(danger) ?? [];
      people.push(p.name);
      warnings.set(danger, people);
    }
    e.danger = danger || undefined;
  }
  for (const [issue, names] of warnings)
    events.push(
      alert(
        state,
        names.join(", ") + " - " + issue + ". Check the Crew vault.",
      ),
    );
  if (requests.length)
    events.push(
      alert(
        state,
        "Return requested by " +
          requests.join(", ") +
          ". Check Wellbeing in Crew jobs or choose Return under Imports.",
      ),
    );
  if (breathedKilograms) collectBreath(state, breathedKilograms);
  return events;
}
