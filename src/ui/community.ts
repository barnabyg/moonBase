import { catalogue } from "../catalogue";
import { exactDuration } from "./status-panel-milestone-text";
import { createMeter } from "./stat";
import { benefit, facilities } from "../catalogue/community";
import type { Snapshot } from "../simulation";
import { setText } from "./dom";
export function communityPanel() {
  const panel = document.createElement("details");
  panel.className = "screen__card";
  const summary = document.createElement("summary");
  const next = document.createElement("p");
  const services = document.createElement("ul");
  const rows = facilities.map(() =>
    services.appendChild(document.createElement("li")),
  );
  const details = document.createElement("p");
  details.textContent = `Each service adds +${benefit} to the wellbeing target while powered and staffed. Seats go in roster order to permanent residents at base. Use Workplace limits and priorities to direct staff.`;
  function clock() {
    const line = document.createElement("p");
    const meter = createMeter("level");
    panel.append(line, meter.element);
    return (
      label: string,
      minutes: number,
      total: number,
      interruption: string | undefined,
    ) => {
      setText(
        line,
        `${label} · ${exactDuration(minutes)} elapsed · ${exactDuration(total - minutes)} left` +
          (interruption ? " · Last interruption: " + interruption : ""),
      );
      meter.fill(minutes / total);
    };
  }
  const health = document.createElement("p");
  const help = document.createElement("p");
  help.textContent =
    "Keep full rations, power and supplies throughout a Lunation. A death or falling below 100 restarts both clocks. Check Wellbeing for the most common unmet need.";
  panel.append(summary, health);
  const populationClock = clock(),
    healthClock = clock();
  panel.append(help, next, services, details);
  function update({ crew }: Snapshot) {
    const { population, together, services: rooms } = crew.community;
    const { windows: w } = crew.community;
    panel.hidden = !w.population;
    const { communityResidents, goodPercent } = catalogue.crew;
    setText(
      health,
      `${w.population} residents · ${w.good} good · ${w.required} required · Good from ${catalogue.crew.wellbeing.good}`,
    );
    populationClock(
      `${communityResidents} residents`,
      w.minutes,
      w.period,
      w.interruption,
    );
    healthClock(
      `${goodPercent}% good`,
      w.healthy,
      w.period,
      w.healthInterruption,
    );
    setText(
      summary,
      `Community · Dining and recreation · ${together}/${population}`,
    );
    const need = rooms.find((r) => r.action);
    setText(
      next,
      need
        ? `Next need · ${need.label} for ${population - need.served}. ${need.action}`
        : "Everyone at base has all four services.",
    );
    for (const [i, r] of rooms.entries()) {
      const row = rows[i];
      if (!row) continue;
      setText(
        row,
        `${r.label} · ${r.served} served · ${r.capacity} staffed seats · 1 ${r.specialism} per room`,
      );
    }
  }
  return { panel, update };
}
