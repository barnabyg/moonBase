import type { Snapshot } from "../simulation";
import { catalogue } from "../catalogue";
import { formatMoment } from "./format";
import { exactDuration } from "./status-panel-milestone-text";
import { createMeter } from "./stat";
import { setText } from "./dom";
type Window = Snapshot["crew"]["presence"];
const { minimum } = catalogue.crew.presence;
const labels = {
  food: "Food (kg)",
  water: "Water (kg)",
  oxygen: "Oxygen (kg)",
  medical: "Medical kits",
  spares: "Spare Components",
};
export function limiting(
  w: Window,
  goal: "three-independent" | "permanent-presence",
) {
  const short = w.balances.find((b) => !b.maintained);
  if (short) return "Restore " + labels[short.id] + " to its opening level.";
  if (!w.used)
    return "Maintain equipment as needed. At least one spare must be used and replaced.";
  if (w.used > w.made)
    return `Use Workshops to make ${w.used - w.made} more spares.`;
  if (
    goal === "permanent-presence" &&
    !w.outputs.some((o) => o.hits.every(Boolean))
  )
    return "Deliver a result in each interval from one undertaking. Empty intervals roll forward with time.";
  return w.independent
    ? "All conditions met. Keep building."
    : "Hold stocks and full rations through the last interval.";
}
export function presencePanel() {
  const panel = document.createElement("details");
  panel.className = "screen__card";
  const summary = document.createElement("summary");
  const clock = document.createElement("p"),
    population = createMeter("level"),
    balance = createMeter("level");
  const span = document.createElement("p"),
    reset = document.createElement("p"),
    spares = document.createElement("p"),
    next = document.createElement("strong"),
    help = document.createElement("p");
  const table = document.createElement("table"),
    output = document.createElement("ol");
  help.textContent =
    "Keep full rations, power and supplies. Death or emergency use resets both clocks. Landing supplies, kits or Components restarts independence. Passenger-only and Export flights may continue.";
  panel.append(
    summary,
    clock,
    population.element,
    span,
    balance.element,
    reset,
    next,
    table,
    spares,
    output,
    help,
  );
  let last: Snapshot | undefined;
  panel.addEventListener("toggle", () => {
    if (panel.open && last) update(last);
  });
  function update(s: Snapshot) {
    last = s;
    const w = s.crew.presence,
      n = s.crew.community.windows.population;
    panel.hidden = !n;
    setText(
      summary,
      `Independence · ${n}/${minimum} residents · ${w.best}/${w.periods.length} intervals`,
    );
    if (!panel.open) return;
    setText(
      clock,
      "Population · " +
        exactDuration(w.populationMinutes) +
        " elapsed · " +
        exactDuration(w.period - w.populationMinutes) +
        " left",
    );
    population.fill(w.populationMinutes / w.period);
    balance.fill(w.minutes / w.span);
    setText(
      span,
      "Independent supply · " +
        exactDuration(w.minutes) +
        " elapsed · " +
        exactDuration(w.span - w.minutes) +
        " left · Window fills " +
        formatMoment(w.start + w.span),
    );
    setText(
      reset,
      [
        w.interruption && "Last interruption · " + w.interruption,
        w.lastImport && "Supply landing · " + formatMoment(w.lastImport),
      ]
        .filter(Boolean)
        .join(" · "),
    );
    setText(
      next,
      n < minimum
        ? "Check berths and food before booking more residents."
        : !w.populationMinutes && w.interruption
          ? "Restore full supplies, rations and power."
          : limiting(w, "permanent-presence"),
    );
    table.replaceChildren();
    for (const values of [
      ["Stock", "Opening", "Now"],
      ...w.balances.map((b) => [
        labels[b.id],
        b.opening.toFixed(2),
        b.closing.toFixed(2) + (!b.maintained ? " ↓" : " ✓"),
      ]),
    ]) {
      const row = table.insertRow();
      for (const value of values) row.insertCell().textContent = value;
    }
    setText(spares, `Workshop spares · ${w.made} made / ${w.used} used`);
    output.replaceChildren();
    for (const [i, p] of w.periods.entries()) {
      const row = output.appendChild(document.createElement("li"));
      const results = w.outputs.map(
        (o) => o.kind + (o.hits[i] ? " ✓" : " · due"),
      );
      row.textContent =
        formatMoment(p.from) +
        " → " +
        formatMoment(p.to) +
        " · " +
        (results.join(", ") || "Start an undertaking");
    }
  }
  return { panel, update };
}
