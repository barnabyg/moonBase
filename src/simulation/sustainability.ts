import { recordCommunity } from "./community-milestones";
import { catalogue } from "../catalogue";
import type { CampaignState } from "./campaign";
import type { CrewSupply } from "./crew-supplies";
import { MINUTES_PER_EARTH_DAY as day } from "./clock";
import {
  arrivalMinutes as period,
  requiredResidents,
  supplyInterruption,
} from "./arrival-milestones";

interface Amounts {
  food: number;
  water: number;
  oxygen: number;
}
interface Run extends Amounts {
  minutes: number;
  residents: number;
  consumers: number;
}
interface Balance extends Amounts {
  minutes: number;
  change: Amounts;
}
export interface SupplyHistory {
  nightVaults?: string[] | undefined;
  minutes: number;
  totals: Amounts & { minimum: number; consumerMinutes: number };
  runs: Run[];
  balances: Balance[];
  imports: (Amounts & { atMinute: number })[];
  belowTeamsAt?: number | undefined;
  interruption?: string | undefined;
  interruptedAt?: number | undefined;
}

const teamsRequired = catalogue.crew.teamsResidents;
function stocks(state: CampaignState) {
  const total = { food: state.food?.kilograms ?? 0, water: 0, oxygen: 0 };
  for (const stock of state.lifeSupport)
    if (stock.stockId === "water" || stock.stockId === "oxygen")
      total[stock.stockId] = Math.max(0, stock.kilograms);
  for (const { vault, conditionPercent } of state.structures)
    if (vault && conditionPercent > 0) {
      total.water += vault.waterKilograms;
      total.oxygen += vault.oxygenKilograms;
    }
  return total;
}

// Count every pack landed, including the starter team's supplies and overflow.
// Transit reserves stay on the Lander and never enter usable stocks.
function landing(state: CampaignState) {
  const trip = state.lander.trip;
  if (
    trip?.leg !== "travelling-to-moon" ||
    trip.legEndsAtMinute !== state.elapsedMinutes + 1
  )
    return;
  const cargo = {
    food: 0,
    water: 0,
    oxygen: 0,
    atMinute: trip.legEndsAtMinute,
  };
  for (const { itemId, count } of state.launchManifest) {
    const brings = catalogue.launch.items.find((i) => i.id === itemId)?.brings;
    if (brings?.kind === "food") cargo.food += count * brings.kilograms;
    if (
      brings?.kind === "life-support" &&
      (brings.stockId === "water" || brings.stockId === "oxygen")
    )
      cargo[brings.stockId] += count * brings.kilograms;
  }
  if (cargo.food || cargo.water || cargo.oxygen) return cargo;
}

function production(state: Pick<CampaignState, "food" | "crew">) {
  const crew = state.crew;
  return {
    food: state.food?.harvestedKilograms ?? 0,
    water: crew?.waterRecovery?.returnedKilograms ?? 0,
    oxygen: crew?.oxygenRecovery?.returnedKilograms ?? 0,
  };
}

function residents(state: Pick<CampaignState, "crew">) {
  let count = 0;
  for (const p of state.crew?.residents ?? []) if (!p.visitor) count++;
  return count;
}

export function openSupplyMinute(state: CampaignState) {
  const consumers = state.crew?.residents.length ?? 0;
  if (consumers < requiredResidents && !state.crew?.sustainability?.minutes)
    return;
  return {
    consumers,
    residents: residents(state),
    ...production(state),
    cargo: landing(state),
    stocks: consumers >= teamsRequired ? stocks(state) : undefined,
  };
}

const epsilon = 1e-8;
const goods = ["food", "water", "oxygen"] as const;

// A steady draw takes one entry. A landing restarts only the import-free clock.
function trackBalances(h: SupplyHistory, start: Amounts, now: number) {
  const last = h.balances.at(-1);
  if (last?.minutes === 1) {
    for (const id of goods) last.change[id] = start[id] - last[id];
    last.minutes++;
  } else if (
    last &&
    goods.every(
      (id) =>
        Math.abs(start[id] - last[id] - last.change[id] * last.minutes) <
        epsilon,
    )
  ) {
    last.minutes++;
  } else
    h.balances.push({
      ...start,
      minutes: 1,
      change: { food: 0, water: 0, oxygen: 0 },
    });
  const first = h.balances[0];
  if (
    first &&
    h.minutes === period &&
    now - Math.max(h.belowTeamsAt ?? 0, h.imports.at(-1)?.atMinute ?? 0) >
      period
  ) {
    if (--first.minutes === 0) h.balances.shift();
    else
      for (const id of goods)
        first[id] = Math.max(0, first[id] + first.change[id]);
  }
}

function empty(): SupplyHistory {
  return {
    minutes: 0,
    runs: [],
    balances: [],
    imports: [],
    totals: { minimum: 0, consumerMinutes: 0, food: 0, water: 0, oxygen: 0 },
  };
}
export function recordSupplyMinute(
  state: CampaignState,
  opening: NonNullable<ReturnType<typeof openSupplyMinute>>,
  supplies: Map<string, CrewSupply>,
  night: boolean,
) {
  const crew = state.crew;
  if (!crew) return;
  const count = Math.min(opening.residents, residents(state));
  const reason = supplyInterruption(state, supplies, count);
  recordCommunity(state, count, reason);
  if (reason) {
    if (
      crew.sustainability?.minutes ||
      crew.sustainability?.interruption !== reason
    )
      crew.sustainability = {
        ...empty(),
        interruption: reason,
        interruptedAt: state.elapsedMinutes,
      };
    return;
  }
  const h = (crew.sustainability ??= empty());
  // A move before dawn must not hide a low reserve on the previous grid.
  if (!night) h.nightVaults = undefined;
  else {
    const ids = (h.nightVaults ??= []);
    for (const id of supplies.keys()) if (!ids.includes(id)) ids.push(id);
  }
  const now = state.elapsedMinutes;
  if (count < teamsRequired) {
    h.belowTeamsAt = now;
    h.balances = [];
  }
  if (opening.cargo) {
    h.imports.push(opening.cargo);
    h.balances = [];
  } else if (opening.stocks && count >= teamsRequired)
    trackBalances(h, opening.stocks, now);
  if (h.imports[0] && h.imports[0].atMinute <= now - period) h.imports.shift();
  const end = production(state);
  const run = {
    minutes: 1,
    residents: count,
    consumers: opening.consumers,
    food: end.food - opening.food,
    water: end.water - opening.water,
    oxygen: end.oxygen - opening.oxygen,
  };
  const last = h.runs.at(-1);
  // Most shifts have a constant rate. Keep one entry until output or occupancy changes.
  if (
    last &&
    last.residents === count &&
    last.consumers === run.consumers &&
    last.food === run.food &&
    Math.abs(last.water - run.water) < 1e-11 &&
    Math.abs(last.oxygen - run.oxygen) < 1e-11
  ) {
    // Keep the actual mean when the cumulative counters differ by a rounding error.
    last.water += (run.water - last.water) / (last.minutes + 1);
    last.oxygen += (run.oxygen - last.oxygen) / (last.minutes + 1);
    last.minutes++;
  } else h.runs.push(run);
  const first = h.runs[0];
  // Each goal can be checked every minute without re-summing a Lunation.
  const t = h.totals;
  t.minimum = Math.min(t.minimum || count, count);
  t.consumerMinutes += run.consumers;
  for (const id of goods) t[id] += run[id];
  if (h.minutes < period) h.minutes++;
  else if (first) {
    t.consumerMinutes -= first.consumers;
    for (const id of goods) t[id] = Math.max(0, t[id] - first[id]);
    if (--first.minutes === 0) {
      h.runs.shift();
      if (first.residents === t.minimum && h.runs[0]?.residents !== t.minimum)
        t.minimum = h.runs.reduce(
          (min, r) => Math.min(min, r.residents),
          count,
        );
    }
  }
}

export function readSustainability(state: CampaignState) {
  const h = state.crew?.sustainability;
  const minutes = h?.minutes ?? 0;
  const { minimum, consumerMinutes, food, water, oxygen } =
    h?.totals ?? empty().totals;
  function coverage(
    id: "food" | "water" | "oxygen",
    returned: number,
    perDay: number,
  ) {
    const demand = (consumerMinutes / day) * perDay;
    const target = catalogue.crew.coverage[id];
    const gap = Math.max(0, demand * target - returned);
    return {
      demand,
      returned,
      target,
      gap,
      covered: minutes === period && demand > 0 && gap < epsilon,
    };
  }
  const now = state.elapsedMinutes;
  const teamMinutes = Math.min(minutes, now - (h?.belowTeamsAt ?? 0));
  const lastImport = h?.imports.at(-1)?.atMinute;
  const clean = Math.min(teamMinutes, now - (lastImport ?? 0));
  const current = stocks(state);
  function balance(id: keyof Amounts) {
    const closing = current[id];
    const opening = h?.balances[0]?.[id] ?? closing;
    const imported = h?.imports.reduce((sum, item) => sum + item[id], 0) ?? 0;
    return { opening, closing, imported, loss: Math.max(0, opening - closing) };
  }
  const totals = {
    food: balance("food"),
    water: balance("water"),
    oxygen: balance("oxygen"),
  };
  function clock(elapsed: number) {
    return {
      minutes: elapsed,
      remaining: period - elapsed,
      qualifiesAt: now + period - elapsed,
      complete: elapsed === period,
    };
  }
  return {
    stocks: totals,
    teams: { ...clock(teamMinutes), belowAt: h?.belowTeamsAt },
    independent: {
      ...clock(clean),
      lastImport,
      complete:
        clean === period && goods.every((id) => totals[id].loss < epsilon),
    },
    population: {
      current: residents(state),
      ...clock(minutes),
      minimum: minutes ? minimum : 0,
      interruption: h?.interruption,
      interruptedAt: h?.interruptedAt,
    },
    food: coverage("food", food, catalogue.food.perResidentDayKilograms),
    water: coverage("water", water, catalogue.crew.water),
    oxygen: coverage("oxygen", oxygen, catalogue.crew.oxygen),
  };
}

export function validSupplyHistory(
  state: Pick<CampaignState, "crew" | "elapsedMinutes" | "food">,
) {
  const h = state.crew?.sustainability;
  if (!h) return true;
  const now = state.elapsedMinutes;
  const start = now - h.minutes;
  const lastImport = h.imports.at(-1)?.atMinute ?? 0;
  let below = start;
  let cursor = start;
  const sum = empty().totals;
  const lifetime = production(state);
  for (const run of h.runs) {
    cursor += run.minutes;
    sum.minimum = Math.min(sum.minimum || run.residents, run.residents);
    sum.consumerMinutes += run.minutes * run.consumers;
    for (const id of goods) sum[id] += run.minutes * run[id];
    if (run.residents < teamsRequired) below = cursor;
  }
  return (
    h.minutes <= period &&
    new Set(h.nightVaults).size === (h.nightVaults?.length ?? 0) &&
    start >= 0 &&
    (h.interruptedAt ?? 0) <= start &&
    sum.minimum === h.totals.minimum &&
    sum.consumerMinutes === h.totals.consumerMinutes &&
    goods.every(
      (id) =>
        Math.abs(sum[id] - h.totals[id]) < 1e-6 &&
        h.totals[id] <= lifetime[id] + epsilon,
    ) &&
    !!h.interruption === (h.interruptedAt !== undefined) &&
    Math.max(start, h.belowTeamsAt ?? 0) === below &&
    (state.crew?.casualties?.at(-1)?.atMinute ?? 0) <= start &&
    residents(state) >= (h.runs.at(-1)?.residents ?? 0) &&
    h.runs.every(
      (r) =>
        r.minutes > 0 &&
        r.residents >= requiredResidents &&
        r.consumers >= r.residents,
    ) &&
    cursor === now &&
    h.imports.every(
      (item, i) =>
        item.atMinute > (h.imports[i - 1]?.atMinute ?? start) &&
        item.atMinute <= now &&
        goods.some((id) => item[id] > 0),
    ) &&
    h.balances.every(
      (b) =>
        b.minutes > 0 &&
        goods.every((id) => b[id] + b.change[id] * (b.minutes - 1) >= -epsilon),
    ) &&
    h.balances.reduce((m, r) => m + r.minutes, 0) ===
      now - Math.max(start, lastImport, h.belowTeamsAt ?? 0)
  );
}
