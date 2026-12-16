import { arrivalMinutes as period } from "./arrival-milestones";
import { inStock } from "./stockpile";
import { append, type Balance } from "./balances";
import { catalogue, type PresenceGoal } from "../catalogue";
import type { CampaignState } from "./campaign";
import type { MilestoneMeasure } from "./milestones";
import { activeGraduateRoles } from "./university";
const { localPercent, roles } = catalogue.crew.presence;
function progress(
  s: CampaignState,
  goal: PresenceGoal,
): [string, number, number] {
  const u = s.crew?.university;
  switch (goal) {
    case "lunar-university":
      return ["Courses begun", Number(!!u?.started), 1];
    case "trained-here":
      return ["First graduation", Number(!!u?.graduated), 1];
    case "home-grown-workforce":
      return [
        "Specialisms at work",
        u?.graduated ? activeGraduateRoles(s).length : 0,
        roles,
      ];
    case "local-stage": {
      let best = 0;
      for (const p of s.undertakings ?? [])
        for (const stage of p.stages)
          best = Math.max(
            best,
            Math.floor((100 * stage.localKilograms) / stage.kilograms),
          );
      return ["Best local mass (%)", best, localPercent];
    }
    case "first-operation":
      return [
        "Results",
        s.undertakings?.reduce((n, p) => n + p.results, 0) ?? 0,
        1,
      ];
    case "hundred-twenty":
      return ["Minutes", s.crew?.presence?.populationMinutes ?? 0, period];
    case "three-independent":
      return ["Independent", Number(readPresence(s).independent), 1];
    case "permanent-presence":
      return ["Intervals with results", readPresence(s).best, intervals];
  }
}
export function presenceMeasures(
  s: CampaignState,
  goal: PresenceGoal,
): MilestoneMeasure[] {
  const [item, count, target] = progress(s, goal);
  if (
    goal === "hundred-twenty" ||
    goal === "three-independent" ||
    goal === "permanent-presence"
  ) {
    const w = readPresence(s),
      pop = goal === "hundred-twenty";
    const measures: MilestoneMeasure[] = [
      {
        kind: "arrival-time",
        minutes: pop ? w.populationMinutes : w.minutes,
        total: pop ? period : span,
        residents: s.crew?.residents.filter((p) => !p.visitor).length ?? 0,
        required: minimum,
        interruption: w.interruption,
      },
    ];
    if (!pop)
      measures.push(
        {
          kind: "live-count",
          item: "Stocks maintained",
          count: w.balances.filter((b) => b.maintained).length,
          target: essentials.length,
        },
        {
          kind: "live-count",
          item: "Spares made",
          count: w.made,
          target: Math.max(1, w.used),
        },
      );
    if (goal === "permanent-presence")
      measures.push({ kind: "live-count", item, count, target });
    return measures;
  }
  return [{ kind: "live-count", item, count, target }];
}
export function presenceReached(
  s: CampaignState,
  goal: PresenceGoal,
  graduateRoles: number,
) {
  if (goal === "home-grown-workforce") return graduateRoles >= roles;
  if (!s.crew && goal !== "local-stage") return false;
  if (goal === "three-independent" || goal === "permanent-presence") {
    if (s.crew?.presence?.minutes !== span) return false;
    const w = readPresence(s);
    return (
      w.independent && (goal === "three-independent" || w.best === intervals)
    );
  }
  const [, n, target] = progress(s, goal);
  return n >= target;
}
export function stocks(state: CampaignState) {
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
const { minimum, intervals } = catalogue.crew.presence;
const span = period * intervals;
const essentials = ["food", "water", "oxygen", "medical", "spares"] as const;
const keys = [...essentials, "made", "used"] as const;
type Sample = Record<(typeof keys)[number], number>;
export interface PresenceHistory {
  populationMinutes: number;
  minutes: number;
  interruption?: string | undefined;
  lastImport?: number | undefined;
  made: number;
  used: number;
  balances: Balance<Sample>[];
  results: { siteId: string; minute: number }[];
}
function parts(s: CampaignState) {
  const h = s.crew?.presence;
  return {
    medical: inStock(s, "medical-kit"),
    spares: inStock(s, catalogue.maintenance.spareComponentId),
    made: h?.made ?? 0,
    used: h?.used ?? 0,
  };
}
export function openPresence(s: CampaignState) {
  const trip = s.lander.trip;
  const imported =
    trip?.leg === "travelling-to-moon" &&
    trip.legEndsAtMinute === s.elapsedMinutes + 1 &&
    s.launchManifest.some((line) => {
      const kind = catalogue.launch.items.find((i) => i.id === line.itemId)
        ?.brings.kind;
      return line.count > 0 && kind !== "robot" && kind !== "rover";
    });
  if (s.crew && !s.crew.presence)
    s.crew.presence = {
      minutes: 0,
      populationMinutes: 0,
      made: 0,
      used: 0,
      balances: [],
      results: [],
    };
  return { imported, ...parts(s) };
}
export function recordPresence(
  s: CampaignState,
  opening: {
    stocks: ReturnType<typeof stocks> | undefined;
    presence: ReturnType<typeof openPresence> | undefined;
  },
  count: number,
  failure: string | undefined,
) {
  const h = s.crew?.presence;
  if (!h) return;
  const now = s.elapsedMinutes;
  const reason =
    failure ??
    (count < minimum ? `Fewer than ${minimum} residents` : undefined);
  if (reason) {
    h.populationMinutes = 0;
    h.interruption = reason;
  } else h.populationMinutes = Math.min(period, h.populationMinutes + 1);
  if (opening.presence?.imported) h.lastImport = now;
  if (
    reason ||
    !opening.presence ||
    !opening.stocks ||
    opening.presence.imported
  ) {
    h.minutes = 0;
    h.balances = [];
    h.results = [];
    h.made = h.used = 0;
    return;
  }
  const { medical, spares, made, used } = opening.presence;
  append(
    h.balances,
    { ...opening.stocks, medical, spares, made, used },
    keys,
    h.minutes === span,
  );
  h.minutes = Math.min(span, h.minutes + 1);
  while (h.results[0] && h.results[0].minute <= now - span) h.results.shift();
  for (const p of s.undertakings ?? [])
    if (p.lastResultMinute === now)
      h.results.push({ siteId: p.siteId, minute: now });
}
export function readPresence(s: CampaignState) {
  const h = s.crew?.presence;
  const minutes = h?.minutes ?? 0;
  const start = s.elapsedMinutes - minutes;
  const closing = { ...stocks(s), ...parts(s) };
  const opening = h?.balances[0] ?? closing;
  const balances = essentials.map((id) => ({
    id,
    opening: opening[id],
    closing: closing[id],
    maintained: closing[id] + 1e-8 >= opening[id],
  }));
  const made = closing.made - opening.made,
    used = closing.used - opening.used;
  const independent =
    minutes === span &&
    used > 0 &&
    made >= used &&
    balances.every((b) => b.maintained);
  const periods = Array.from({ length: intervals }, (_, i) => ({
    from: start + i * period,
    to: start + (i + 1) * period,
  }));
  const outputs = (s.undertakings ?? []).map((p) => ({
    kind: p.kind,
    hits: periods.map(
      ({ from, to }) =>
        h?.results.some(
          (r) => r.siteId === p.siteId && r.minute > from && r.minute <= to,
        ) ?? false,
    ),
  }));
  const best = Math.max(
    0,
    ...outputs.map((o) => o.hits.filter(Boolean).length),
  );
  return {
    minutes,
    populationMinutes: h?.populationMinutes ?? 0,
    start,
    span,
    period,
    interruption: h?.interruption,
    lastImport: h?.lastImport,
    balances,
    made,
    used,
    independent,
    periods,
    outputs,
    best,
  };
}
export function validPresence(
  s: Pick<CampaignState, "crew" | "elapsedMinutes" | "undertakings">,
) {
  const h = s.crew?.presence;
  if (!h) return true;
  const start = s.elapsedMinutes - h.minutes;
  let supported = 0;
  for (const run of s.crew?.sustainability?.runs ?? [])
    supported = run.residents >= minimum ? supported + run.minutes : 0;
  return (
    h.minutes <= span &&
    h.populationMinutes <= Math.min(period, supported) &&
    Math.min(period, h.minutes) <= h.populationMinutes &&
    (s.crew?.casualties?.at(-1)?.atMinute ?? 0) <= start &&
    (s.crew?.sustainability?.imports.at(-1)?.atMinute ?? 0) <= start &&
    (h.lastImport ?? 0) <= start &&
    h.balances.reduce((n, b) => n + b.minutes, 0) === h.minutes &&
    h.balances.every(
      (b, i) =>
        b.minutes > 0 &&
        (["made", "used"] as const).every(
          (id) =>
            b.change[id] >= 0 &&
            b[id] + b.change[id] * (b.minutes - 1) <=
              (h.balances[i + 1] ?? h)[id],
        ) &&
        ["medical", "spares", "made", "used"].every((id) =>
          Number.isSafeInteger(b.change[id as keyof Sample]),
        ) &&
        keys.every((id) => {
          const end = b[id] + b.change[id] * (b.minutes - 1);
          return Number.isFinite(end) && end >= -1e-8;
        }),
    ) &&
    (s.undertakings ?? []).every((p) => {
      const times = h.results.filter((r) => r.siteId === p.siteId);
      return (
        times.length <= p.results &&
        times.every((r, i) => r.minute > (times[i - 1]?.minute ?? start)) &&
        ((p.lastResultMinute ?? 0) <= start ||
          times.at(-1)?.minute === p.lastResultMinute)
      );
    }) &&
    h.results.every(
      (r, i) =>
        r.minute > start &&
        r.minute >= (h.results[i - 1]?.minute ?? 0) &&
        s.undertakings?.some(
          (p) => p.siteId === r.siteId && r.minute <= (p.lastResultMinute ?? 0),
        ),
    )
  );
}
