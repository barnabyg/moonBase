import type { GameEvent } from "./events";
import { MINUTES_PER_EARTH_DAY as day } from "./clock";
import { catalogue } from "../catalogue";
import type { CampaignState } from "./campaign";
import { arrivalMinutes as period } from "./arrival-milestones";
import { committedFunding, readManifestFunds } from "./launch-manifest";

export interface Payroll {
  startedAtMinute: number;
  arrears?: { since: number; millionDollars: number } | undefined;
}

const rate = catalogue.crew.payMillionDollarsPerLunation;

export function graceMinutes(state: CampaignState) {
  const arrears = state.crew?.payroll?.arrears;
  return arrears
    ? Math.max(
        0,
        arrears.since + catalogue.crew.graceDays * day - state.elapsedMinutes,
      )
    : undefined;
}
export const hiringRefusal =
  "Hiring paused. Clear wage arrears with Exports, research income or a smaller manifest.";

export function readPayroll(state: CampaignState) {
  const now = state.elapsedMinutes;
  const start = state.crew?.payroll?.startedAtMinute ?? now;
  let minutesUntilPay: number | undefined;
  let nextMillionDollars = 0;
  let perLunation = 0;
  let projectedRate =
    (state.crew?.bookings.filter((p) => !p.visitor).length ?? 0) * rate;
  for (const person of state.crew?.residents ?? []) {
    if (person.visitor) continue;
    perLunation += rate;
    if (!state.crew?.returnIds?.includes(person.id)) projectedRate += rate;
    const remaining =
      period - ((now - Math.max(start, person.arrivedAtMinute)) % period);
    if (minutesUntilPay === undefined || remaining < minutesUntilPay) {
      minutesUntilPay = remaining;
      nextMillionDollars = 0;
    }
    if (remaining === minutesUntilPay) nextMillionDollars += rate;
  }
  const arrearsMillionDollars =
    state.crew?.payroll?.arrears?.millionDollars ?? 0;
  const committed = committedFunding(state);
  const funds = readManifestFunds(state, committed);
  const coverage = (balance: number, cost: number) =>
    cost
      ? Math.floor(
          Math.max(0, balance - committed - arrearsMillionDollars) / cost,
        )
      : undefined;
  return {
    minutesUntilPay,
    nextMillionDollars,
    perLunation,
    arrearsMillionDollars,
    graceMinutes: graceMinutes(state),
    committed,
    coveredLunations: coverage(state.fundingMillionDollars, perLunation),
    projectedLunations: coverage(funds.totalMillionDollars, projectedRate),
    projectedRate,
  };
}

export function runPayroll(state: CampaignState, events: GameEvent[]) {
  const crew = state.crew;
  if (!crew || (!crew.residents.length && !crew.payroll?.arrears)) return;
  const now = state.elapsedMinutes;
  const pay: Payroll = (crew.payroll ??= { startedAtMinute: now - 1 });
  let due = 0;
  for (const person of crew.residents) {
    const elapsed = now - Math.max(pay.startedAtMinute, person.arrivedAtMinute);
    if (!person.visitor && elapsed > 0 && elapsed % period === 0) due += rate;
  }
  const previous = pay.arrears;
  due += previous?.millionDollars ?? 0;
  if (!due) return;
  const available = Math.max(
    0,
    state.fundingMillionDollars - committedFunding(state),
  );
  const paid = Math.min(due, available);
  state.fundingMillionDollars -= paid;
  // Export proceeds can leave a sub-cent floating point residue.
  if (due - paid < 1e-9) {
    delete pay.arrears;
    if (previous)
      events.push({
        kind: "crew-travel",
        atMinute: now,
        message: "Wage arrears cleared. Hiring is open again.",
      });
  } else {
    pay.arrears = { since: previous?.since ?? now, millionDollars: due - paid };
    if (!previous)
      events.push({
        kind: "crew-warning",
        atMinute: now,
        message: `${hiringRefusal} Wellbeing grace period of ${catalogue.crew.graceDays} Earth Days.`,
      });
  }
}
