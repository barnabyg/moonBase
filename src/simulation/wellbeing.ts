import { varietyUntil } from "./food";
import { roomBenefits } from "./community";
import { arrivalMinutes as period } from "./arrival-milestones";
import { catalogue } from "../catalogue";
import type { CampaignState } from "./campaign";
import { MINUTES_PER_EARTH_DAY as day } from "./clock";
import { graceMinutes } from "./payroll";
import type { Resident } from "./crew";

const rules = catalogue.crew.wellbeing;
// Fixed point makes each threshold exact, including after a reload.
const units = day / rules.pointsPerDay;
export interface Wellbeing {
  units: number;
  lowMinutes: number;
  fullShifts?: number | undefined;
  restrictedMinutes?: number | undefined;
}
export interface WellbeingFactor {
  label: string;
  points: number;
  remedy: string;
}
function score(p: Resident) {
  return (p.wellbeing?.units ?? rules.initial * units) / units;
}
export function wellbeingWorkFactor(p: Resident) {
  return score(p) < rules.impairedBelow ? rules.impairedFactor : 1;
}
export function goodWellbeing(p: Resident) {
  return score(p) >= rules.good;
}

export function communityFactors(
  state: CampaignState,
  staffed: Pick<ReadonlySet<string>, "size" | "has">,
): (person: Resident) => WellbeingFactor[] {
  if (!state.crew?.residents.length) return () => [];
  const services = roomBenefits(state, staffed);
  const fresh = varietyUntil(state) !== undefined;
  const overdue = graceMinutes(state) === 0;
  const restricted = state.crew.halfRations;
  const full = new Set<string>();
  for (const s of state.structures)
    if (s.vault?.occupiedBerths === catalogue.crewVault.berths) full.add(s.id);
  return (p) => {
    const factors: WellbeingFactor[] = services.get(p.id)?.slice() ?? [];
    if (fresh && !p.fieldRoverId)
      factors.push({
        label: "Dietary variety",
        points: rules.varietyBonus,
        remedy: "Harvest Fresh again to renew.",
      });
    if (overdue && !p.visitor)
      factors.push({
        label: "Wage arrears",
        points: -rules.arrearsPenalty,
        remedy: "Sell Exports, finish paid research or reduce the manifest.",
      });
    if (restricted && !p.fieldRoverId)
      factors.push({
        label: "Half rations",
        points: -rules.rationPenalty,
        remedy: "Restore Full rations in an occupied vault.",
      });
    if (!p.fieldRoverId && full.has(p.vaultId))
      factors.push({
        label: "Full vault",
        points: -rules.crowdedPenalty,
        remedy: "Move one resident to a vault with spare berths.",
      });
    if ((p.wellbeing?.fullShifts ?? 0) >= rules.sustainedShifts)
      factors.push({
        label: "Sustained work",
        points: -rules.workloadPenalty,
        remedy: "Reduce staffing for a day or reserve a replacement.",
      });
    return factors;
  };
}

function target(factors: WellbeingFactor[]) {
  return Math.max(
    0,
    Math.min(
      100,
      factors.reduce<number>((sum, f) => sum + f.points, rules.baseline),
    ),
  );
}
export function readWellbeing(p: Resident, factors: WellbeingFactor[]) {
  const lowMinutes = p.wellbeing?.lowMinutes ?? 0;
  return {
    restrictedMinutes: p.wellbeing?.restrictedMinutes ?? 0,
    fullShifts: p.wellbeing?.fullShifts ?? 0,
    score: score(p),
    good: goodWellbeing(p),
    lowMinutes,
    requestedReturn: lowMinutes === period,
    remainingMinutes: period - lowMinutes,
    workFactor: wellbeingWorkFactor(p),
    factors,
    target: target(factors),
  };
}
export function settleWellbeing(
  state: CampaignState,
  p: Resident,
  factors: WellbeingFactor[],
) {
  const w = (p.wellbeing ??= { units: rules.initial * units, lowMinutes: 0 });
  w.units += Math.sign(target(factors) * units - w.units);
  w.restrictedMinutes =
    !p.fieldRoverId && state.crew?.halfRations
      ? (w.restrictedMinutes ?? 0) + 1
      : 0;
  if (state.elapsedMinutes % day === 0) {
    const full =
      p.work?.day === state.elapsedMinutes / day - 1 &&
      p.work.minutes === catalogue.crew.shiftMinutes;
    w.fullShifts = full
      ? Math.min(rules.sustainedShifts, (w.fullShifts ?? 0) + 1)
      : 0;
  }
  if (score(p) >= rules.requestBelow) w.lowMinutes = 0;
  else if (w.lowMinutes < period) {
    w.lowMinutes++;
    return w.lowMinutes === period;
  }
  return false;
}
export function validWellbeing(w: Wellbeing, minutes: number) {
  return (
    (w.fullShifts ?? 0) <= rules.sustainedShifts &&
    (w.restrictedMinutes ?? 0) <= minutes &&
    w.units <= 100 * units &&
    w.lowMinutes <= Math.min(period, minutes) &&
    (!w.lowMinutes || w.units < rules.requestBelow * units)
  );
}
