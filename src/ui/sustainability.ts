import type { Snapshot } from "../simulation";
import { catalogue } from "../catalogue";
import { formatMoment } from "./format";
import { setText } from "./dom";

function duration(minutes: number) {
  return `${Math.floor(minutes / 1440)}d ${Math.floor(minutes / 60) % 24}h ${minutes % 60}m`;
}

const kg = (value: number) =>
  value > 0 && value < 0.005 ? "<0.01 kg" : value.toFixed(2) + " kg";

export function supplyPanel() {
  const panel = document.createElement("details");
  panel.className = "screen__card";
  const summary = document.createElement("summary");
  summary.textContent = "Sustainable population";
  panel.append(summary);
  function paragraph() {
    const line = document.createElement("p");
    panel.append(line);
    return line;
  }
  const clock = paragraph();
  const warning = paragraph();
  const goods = ["food", "water", "oxygen"] as const;
  const rows = goods.map(paragraph);
  const advice = paragraph();
  const night = paragraph();
  const teams = paragraph();
  const independent = paragraph();
  const stocks = paragraph();
  return {
    panel,
    update({ crew, structures }: Snapshot) {
      const s = crew.sustainability;
      const p = s.population;
      const watch = crew.night;
      const grid = watch.weakest;
      setText(
        night,
        grid
          ? "Weakest occupied network · Vault " +
              String(
                structures
                  .filter((t) => t.vault)
                  .findIndex((t) => t.id === grid.vaultId) + 1,
              ) +
              " · " +
              grid.stored.toFixed(1) +
              " / " +
              grid.capacity.toFixed(1) +
              " kWh (" +
              (Math.floor(grid.share * 1000) / 10).toFixed(1) +
              `%). Keep at least ${100 * catalogue.crew.dawnReserve}% at dawn on each network and ${catalogue.crew.nightResidents}+ residents supplied throughout Night. ` +
              (watch.unbroken
                ? duration(watch.elapsed) + " of " + duration(watch.night)
                : "This Night cannot count. Restore full supplies and try next Night.")
          : "Occupy a powered vault to check Night reserves.",
      );
      const count = crew.residents.filter((person) => !person.visitor).length;
      const { arrivalResidents, teamsResidents } = catalogue.crew;
      const when = (c: typeof s.teams | typeof p | typeof s.independent) =>
        `${duration(c.minutes)} elapsed · ${duration(c.remaining)} left · ${c.remaining ? "earliest" : "window ends"} ${formatMoment(c.qualifiesAt)}`;
      setText(
        clock,
        `${arrivalResidents}+ residents · ${count} now · minimum ${p.minimum || "—"} · ${when(p)}`,
      );
      const breach =
        p.interruption && p.interruptedAt !== undefined
          ? `Last interruption · ${p.interruption} · ${formatMoment(p.interruptedAt)}. `
          : "";
      setText(
        warning,
        breach +
          (crew.halfRations
            ? "Restore Full rations in a vault."
            : count < arrivalResidents
              ? "Book more Crew under Launch manifest."
              : !p.minutes
                ? "Supply every berth at full power to start the clock."
                : "Keep full supplies and power for a Lunation."),
      );
      goods.forEach((id, i) => {
        const line = rows[i];
        if (!line) return;
        const r = s[id];
        const ratio = r.demand
          ? ((100 * r.returned) / r.demand).toFixed(1) + "%"
          : "—";
        const progress = !r.demand
          ? "waiting for full supplies"
          : r.covered
            ? "covered"
            : r.gap > 1e-8
              ? kg(r.gap) + " short"
              : "on target so far";
        const label =
          id === "food"
            ? "Edible harvest"
            : id === "water"
              ? "Water returned"
              : "Oxygen recovered";
        setText(
          line,
          `${label} · ${kg(r.returned)} of ${kg(r.demand)} full demand · ${ratio} / ${100 * r.target}% · ${progress}`,
        );
      });
      setText(
        advice,
        "Only local output added to stores counts. Assign botanists, leave room for harvests and power recovery plants. Totals roll forward every minute.",
      );
      setText(
        teams,
        `${teamsResidents}+ residents · ${count < teamsResidents ? "Add powered berths and book Crew." : when(s.teams)}`,
      );
      const last = s.independent.lastImport;
      setText(
        independent,
        `Without supply imports · ${last === undefined ? "No imports in this window." : "Last landing " + formatMoment(last) + "."} ${count < teamsResidents ? "" : when(s.independent)}`,
      );
      setText(
        stocks,
        "Match or exceed each opening stock. Opening → now · imports during the population window. " +
          goods
            .map((id) => {
              const b = s.stocks[id];
              return `${id} ${s.independent.minutes ? kg(b.opening) : "—"} → ${kg(b.closing)}${b.loss > 1e-8 ? " · replace " + kg(b.loss) : ""} · imported ${kg(b.imported)}`;
            })
            .join(" / "),
      );
    },
  };
}
