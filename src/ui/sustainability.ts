import type { Snapshot } from "../simulation";
import { catalogue } from "../catalogue";
import { formatMoment } from "./format";
import { setText } from "./dom";
import { createMeter } from "./stat";

const {
  arrivalResidents,
  teamsResidents,
  nightResidents,
  dawnReserve,
  coverage,
} = catalogue.crew;
const goods = ["food", "water", "oxygen"] as const;
const names = { food: "Food", water: "Water", oxygen: "Oxygen" };
type WindowClock = Snapshot["crew"]["sustainability"]["teams"];

function duration(minutes: number) {
  return `${Math.floor(minutes / 1440)}d ${Math.floor(minutes / 60) % 24}h ${minutes % 60}m`;
}

const kg = (value: number) =>
  value > 0 && value < 0.005 ? "<0.01" : value.toFixed(2);

function add<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: K,
  text = "",
  style = "",
) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (style) node.className = style;
  parent.append(node);
  return node;
}

function gauge(parent: HTMLElement, label: string, target: number) {
  const card = add(parent, "div", "", "supply-gauge");
  card.setAttribute("role", "group");
  card.setAttribute("aria-label", label);
  add(card, "strong", label);
  const value = add(card, "div", "", "supply-value");
  const actual = add(value, "b");
  add(value, "span", ` target ${100 * target}%`);
  const meter = createMeter("level");
  meter.element.style.setProperty("--target", `${100 * target}%`);
  card.append(meter.element);
  const note = add(card, "div");
  return (share: number | undefined, status: string) => {
    // Truncate to avoid showing a threshold before the supply reaches it.
    setText(
      actual,
      share === undefined ? "—" : String(Math.floor(share * 100 + 1e-8)) + "%",
    );
    meter.fill(share ?? 0);
    card.classList.toggle(
      "below-target",
      share !== undefined && share + 1e-10 < target,
    );
    setText(note, status);
  };
}

function clock(parent: HTMLElement, label: string) {
  const row = add(parent, "div", "", "supply-clock");
  add(row, "strong", label);
  const time = add(row, "span");
  const meter = createMeter("progress");
  row.append(meter.element);
  return (window: Pick<WindowClock, "minutes" | "remaining">) => {
    const { minutes, remaining } = window;
    meter.fill(minutes / (minutes + remaining));
    const left =
      remaining < 60
        ? "Under 1h"
        : `${Math.floor(remaining / 1440)}d ${Math.floor(remaining / 60) % 24}h`;
    setText(time, remaining ? left + " left" : "Full Lunation");
  };
}

export function supplyPanel() {
  const panel = document.createElement("details");
  panel.className = "screen__card supplies";
  add(panel, "summary", "Sustainable population");
  const population = add(panel, "div", "", "supply-population");
  const count = add(population, "b");
  const minimum = add(population, "span");
  const mainClock = clock(population, `${arrivalResidents}+ for a Lunation`);
  const warning = add(panel, "div", "", "supply-warning");
  add(panel, "div", "Local supply · share of full demand", "screen__eyebrow");
  const gauges = add(panel, "div", "", "supply-gauges");
  const rows = goods.map((id) => gauge(gauges, names[id], coverage[id]));
  const night = add(panel, "div", "", "supply-night");
  const power = gauge(night, "Night reserve", dawnReserve);
  const network = add(night, "div");
  const weakest = add(network, "strong");
  const advice = add(network, "div");
  const next = add(panel, "div");
  const teams = add(panel, "div", "", "supply-teams");
  const teamClock = clock(teams, `${teamsResidents}+ residents`);
  const independentClock = clock(teams, "Without supply imports");
  const details = add(panel, "details", "", "supply-details");
  add(details, "summary", "Supply details");
  const timing = add(details, "div");
  const teamTiming = add(details, "div");
  const cleanTiming = add(details, "div");
  const reserve = add(details, "div");
  const scroll = add(details, "div", "", "supply-scroll");
  const table = add(scroll, "table");
  add(table, "caption", "Supply balance (kg)");
  const header = table.createTHead().insertRow();
  for (const label of [
    "Resource",
    "Local",
    "Demand",
    "Short",
    "Opening",
    "Now",
    "Imported",
    "Replace",
  ])
    add(header, "th", label);
  const body = table.createTBody();
  const balances = goods.map((id) => {
    const row = body.insertRow();
    add(row, "th", names[id]);
    return Array.from({ length: header.cells.length - 1 }, () =>
      row.insertCell(),
    );
  });
  const imports = add(details, "div");
  add(
    details,
    "p",
    "Only local output kept in storage counts. Assign botanists, leave room for harvests and power recovery plants.",
  );
  add(
    details,
    "p",
    "Imported totals cover the population window. Replace any drop from opening stock during the import-free window.",
  );
  return {
    panel,
    update({ crew, structures }: Snapshot) {
      const s = crew.sustainability;
      const p = s.population;
      setText(count, `${p.current} resident${p.current === 1 ? "" : "s"}`);
      setText(minimum, `minimum ${p.minimum || "—"}`);
      mainClock(p);
      const breach =
        p.interruption && p.interruptedAt !== undefined
          ? `Last interruption · ${p.interruption} · ${formatMoment(p.interruptedAt)}. `
          : "";
      const action = crew.halfRations
        ? "Restore Full rations in a vault."
        : p.current < arrivalResidents
          ? "Book more Crew under Launch manifest."
          : !p.minutes
            ? "Supply every berth at full power to start the clock."
            : "";
      setText(warning, breach + action);
      warning.hidden = !warning.textContent;
      goods.forEach((id, i) => {
        const r = s[id];
        const share = r.demand ? r.returned / r.demand : undefined;
        rows[i]?.(
          share,
          !r.demand
            ? "Clock stopped"
            : r.covered
              ? "Covered"
              : r.gap > 1e-8
                ? (r.gap < 0.1 ? "<0.1" : r.gap.toFixed(1)) + " kg short"
                : "On target so far",
        );
        const b = s.stocks[id];
        const amounts = [
          r.returned,
          r.demand,
          r.gap,
          s.independent.minutes ? b.opening : undefined,
          b.closing,
          b.imported,
          b.loss,
        ];
        balances[i]?.forEach((cell, j) => {
          const n = amounts[j];
          setText(cell, n === undefined ? "—" : kg(n));
        });
      });
      const watch = crew.night;
      const grid = watch.weakest;
      setText(
        reserve,
        grid
          ? `Night · ${duration(watch.elapsed)} of ${duration(watch.night)} · ${grid.stored.toFixed(1)} / ${grid.capacity.toFixed(1)} kWh (${(Math.floor(grid.share * 1000) / 10).toFixed(1)}%)`
          : "",
      );
      power(
        grid?.share,
        !grid
          ? "No reading"
          : grid.share + 1e-10 < dawnReserve
            ? "Below dawn target"
            : "At or above target",
      );
      if (grid) {
        const number =
          structures
            .filter((t) => t.vault)
            .findIndex((t) => t.id === grid.vaultId) + 1;
        setText(weakest, `Weakest occupied network · Vault ${number}`);
        setText(
          advice,
          !grid.capacity
            ? "Add power storage to this network."
            : !watch.unbroken
              ? "Restore supplies and retry next Night."
              : `Keep ${nightResidents}+ supplied all Night and ${100 * dawnReserve}% in storage at dawn.`,
        );
      } else {
        setText(weakest, "No occupied network");
        setText(advice, "Occupy a powered vault to check reserves.");
      }
      teams.hidden = p.current < teamsResidents;
      if (!teams.hidden) {
        teamClock(s.teams);
        independentClock(s.independent);
      }
      setText(
        next,
        teams.hidden
          ? `${teamsResidents}+ residents · Add powered berths and book Crew.`
          : goods.some((id) => s.stocks[id].loss > 1e-8)
            ? "Replace depleted stocks. See Supply details."
            : "",
      );
      next.hidden = !next.textContent;
      const when = (
        c: Pick<WindowClock, "minutes" | "remaining" | "qualifiesAt">,
      ) =>
        `${duration(c.minutes)} elapsed · ${duration(c.remaining)} left · ${c.remaining ? "earliest" : "window ends"} ${formatMoment(c.qualifiesAt)}`;
      setText(timing, `${arrivalResidents}+ · ${when(p)}`);
      setText(
        teamTiming,
        teams.hidden ? "" : `${teamsResidents}+ · ${when(s.teams)}`,
      );
      setText(
        cleanTiming,
        teams.hidden ? "" : "No imports · " + when(s.independent),
      );
      const last = s.independent.lastImport;
      setText(
        imports,
        last === undefined
          ? "No imports in this window."
          : "Last supply landing · " + formatMoment(last),
      );
    },
  };
}
