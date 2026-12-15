import { sheltered, shelterWindow } from "./field-station";
import { catalogue } from "../catalogue";
import type { CampaignState } from "./campaign";
import { MINUTES_PER_EARTH_DAY as day } from "./clock";
import {
  doseRateMultiplier,
  readSolarParticleEvent,
} from "./solar-particle-events";
import type { Candidate, Resident } from "./crew";

export function recordEvent(
  person: Candidate,
  atMinute: number,
  event: string,
) {
  (person.history ??= []).push({ atMinute, event });
}

export function bonusPercent(person: Candidate, extraMinutes = 0) {
  const { maxExperiencePercent, experiencePercentPerShift, shiftMinutes } =
    catalogue.crew;
  const shifts =
    person.experienceDays +
    Math.floor(
      (((person.work?.productiveMinutes ?? 0) % shiftMinutes) + extraMinutes) /
        shiftMinutes,
    );
  return Math.min(maxExperiencePercent, shifts * experiencePercentPerShift);
}

const {
  doseRateMillisievertsPerEarthDay: rates,
  doseLimitMillisieverts: limit,
} = catalogue.radiation;
export const removalDose = limit * catalogue.crew.medicalRemovalFraction;
export function medicalRemoval(person: Candidate) {
  return (person.doseMillisieverts ?? 0) >= removalDose;
}
function homeRate(
  state: CampaignState,
  p: Resident,
  minute = state.elapsedMinutes,
) {
  if (p.fieldRoverId && sheltered(state, p.fieldRoverId, minute))
    return rates.buriedHabitat;
  if (p.fieldRoverId) return rates.shieldedHabitat;
  return state.structures.find((s) => s.id === p.vaultId)?.conditionPercent ===
    0
    ? rates.habitat
    : rates.buriedHabitat;
}

// Assume only the remaining current shift, followed by shelter. If a duty
// threshold is reached mid-shift, shelter begins the very next minute.
export function forecastCrewDose(
  state: CampaignState,
  p: Resident,
  shift: number,
) {
  const now = state.elapsedMinutes;
  const home = homeRate(state, p);
  const working = shift > 0 && !medicalRemoval(p);
  const storm = readSolarParticleEvent(state);
  let dose = p.doseMillisieverts ?? 0;
  let from = now;
  const end = Math.min(now + shift, now + day - (now % day));
  const trip = p.fieldRoverId
    ? state.expeditions.find((e) => e.roverId === p.fieldRoverId)
    : undefined;
  const window = trip && shelterWindow(trip);
  const changes = [
    window?.start ?? now,
    window?.end ?? now,
    end,
    storm?.startsAtMinute ?? now,
    storm?.endsAtMinute ?? now,
    Infinity,
  ]
    .filter((t) => t > now)
    .sort((a, b) => a - b);
  for (const until of changes) {
    while (from < until) {
      const duty = from < end && dose < removalDose;
      const base = duty
        ? rates.shieldedHabitat
        : window
          ? homeRate(state, p, from)
          : home;
      const rate = (base * (storm ? doseRateMultiplier(state, from) : 1)) / day;
      const target = duty ? removalDose : limit;
      const duration = Math.min(
        until - from,
        Math.max(1, Math.ceil((target - dose) / rate - 1e-6)),
      );
      dose += duration * rate;
      from += duration;
      if (limit - dose <= rate * 1e-6)
        return {
          limitAtMinute: from,
          lastSafeReturnAtMinute: from - 1,
          millisievertsPerEarthDay:
            (working ? rates.shieldedHabitat : home) *
            doseRateMultiplier(state, now),
          shielding: p.fieldRoverId
            ? home === rates.buriedHabitat
              ? "Field station"
              : "Rover"
            : working
              ? "Shielded workplace"
              : home === rates.habitat
                ? "Broken vault"
                : "Buried vault",
        };
    }
  }
  throw Error("Missing Crew dose limit");
}
export function absorbCrewDose(
  state: CampaignState,
  p: Resident,
  working: boolean,
) {
  const before = medicalRemoval(p);
  const rate =
    ((working
      ? rates.shieldedHabitat
      : homeRate(state, p, state.elapsedMinutes - 1)) *
      doseRateMultiplier(state, state.elapsedMinutes - 1)) /
    day;
  const dose = (p.doseMillisieverts ?? 0) + rate;
  p.doseMillisieverts = limit - dose <= rate * 1e-6 ? limit : dose;
  if (!before && medicalRemoval(p)) {
    delete p.reservation;
    recordEvent(
      p,
      state.elapsedMinutes,
      "Removed from duty for radiation exposure",
    );
  }
  return p.doseMillisieverts === limit;
}
