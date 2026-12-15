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
  panel.append(summary, next, services, details);
  function update({ crew }: Snapshot) {
    const { population, together, services: rooms } = crew.community;
    panel.hidden = !population;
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
