import { catalogue } from "../catalogue";
import type { Snapshot } from "../simulation";
import { setText } from "./dom";
import { formatShortDuration } from "./format";
import { createMeter } from "./stat";

const rules = catalogue.crew.wellbeing;
type Resident = Snapshot["crew"]["residents"][number];

export function crewCount(crew: Snapshot["crew"]) {
  const count = crew.community.windows.population;
  return (
    String(count) +
    (count === 1 ? " resident" : " residents") +
    (crew.residents.length > count ? " · 1 visitor" : "")
  );
}
export function wellbeingTrend(w: Resident["wellbeing"]) {
  const direction =
    w.score < w.target
      ? `↑ rising to ${w.target}`
      : w.score > w.target
        ? `↓ falling to ${w.target}`
        : "steady";
  return `Wellbeing ${Math.floor(w.score)}/100 · ${direction}`;
}

export function wellbeingDetail(w: Resident["wellbeing"]) {
  const items = [
    wellbeingTrend(w),
    `Base ${rules.baseline}`,
    ...w.factors.map((f) => `${f.label} ${f.points > 0 ? "+" : ""}${f.points}`),
  ];
  if (w.restrictedMinutes)
    items.push(`${w.restrictedMinutes} min on half rations`);
  if (w.fullShifts)
    items.push(
      String(w.fullShifts) +
        (w.fullShifts === rules.sustainedShifts ? "+" : "") +
        (w.fullShifts === 1 ? " full shift" : " consecutive full shifts"),
    );
  if (w.requestedReturn) items.push("Return requested");
  else if (w.lowMinutes)
    items.push(
      "Return request in " +
        (w.remainingMinutes < 60
          ? `${w.remainingMinutes} min`
          : formatShortDuration(w.remainingMinutes)) +
        " if still below " +
        String(rules.requestBelow),
    );
  return items.join(" · ");
}

export function sharedNeeds(people: readonly Resident[]) {
  const unmet = new Map<string, { count: number; remedy: string }>();
  for (const { wellbeing } of people)
    for (const { label, points, remedy } of wellbeing.factors) {
      if (points >= 0) continue;
      unmet.set(label, { count: (unmet.get(label)?.count ?? 0) + 1, remedy });
    }
  return Array.from(unmet)
    .sort((a, b) => b[1].count - a[1].count)
    .map(([label, n]) => `${label} · ${n.count}. ${n.remedy}`);
}

export function wellbeingPanel() {
  const panel = document.createElement("details");
  panel.className = "screen__card";
  const summary = document.createElement("summary");
  const needs = document.createElement("p");
  const requests = document.createElement("p");
  const guide = document.createElement("p");
  const meter = createMeter("level");
  guide.textContent = `Open a Career to see what changes the score. It moves up or down by ${rules.pointsPerDay} points per Earth Day until it reaches the target. Good from ${rules.good}. Below ${rules.impairedBelow}, work falls to ${rules.impairedFactor * 100}% of the current rate. A full Lunation below ${rules.requestBelow} prompts a return request. Reaching ${rules.requestBelow} clears it and restarts the grace period. Nobody leaves automatically. To send someone home, choose Return in Launch manifest → Imports and send the Lander.`;
  panel.append(summary, meter.element, requests, needs, guide);
  function update({ crew }: Snapshot) {
    const people = crew.residents.filter((p) => !p.visitor);
    panel.hidden = !people.length;
    if (!people.length) return;
    const good = people.filter((p) => p.wellbeing.good).length;
    const asking = people.filter((p) => p.wellbeing.requestedReturn);
    setText(
      summary,
      `Wellbeing · ${good}/${people.length} good` +
        (asking.length ? ` · ${asking.length} requesting return` : ""),
    );
    meter.fill(good / people.length);
    requests.hidden = !asking.length;
    setText(
      requests,
      asking.length
        ? "Return requested by " + asking.map((p) => p.name).join(", ")
        : "",
    );
    setText(needs, sharedNeeds(people).join(" ") || "No unmet needs.");
  }
  return { panel, update };
}
