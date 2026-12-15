import { catalogue } from "../catalogue";
import { fieldPack, type Campaign, type Snapshot } from "../simulation";
import { setText } from "./dom";
import { describeRoverCost } from "./status-panel-expedition-text";
import type { Screen } from "./screen";

export function createFieldwork(
  campaign: Pick<Campaign, "startFieldwork">,
  screen: Screen,
) {
  const element = document.createElement("section");
  element.className = "screen__card";
  const title = document.createElement("p");
  title.className = "screen__eyebrow";
  const warning = document.createElement("p");
  warning.className = "expeditions__cost--refused";
  warning.setAttribute("role", "status");
  const plan = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "Plan fieldwork";
  const choose = document.createElement("select");
  choose.setAttribute("aria-label", "Geologist");
  const detail = document.createElement("p");
  const instructions = document.createElement("p");
  instructions.textContent =
    "One passenger seat. Prospect first, then revisit either Deposit. The Robot drives back automatically and unloads field evidence for Field geology in Research Tasks → Staffed projects.";
  plan.append(summary, instructions, choose, detail);
  element.append(title, warning, plan);
  const sites = catalogue.expeditions.deposits.kinds.map((site) => {
    const row = document.createElement("div");
    const cost = document.createElement("p");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "screen__button";
    button.textContent = "Visit " + site.label;
    button.onclick = () => {
      const result = campaign.startFieldwork(
        site.expeditionTypeId,
        choose.value,
      );
      screen.refuse(result.ok ? undefined : result.message);
    };
    row.append(cost, button);
    plan.append(row);
    return { site, row, cost };
  });
  let roster = "";
  return {
    element,
    update(snapshot: Snapshot) {
      const { crew, solarParticleEvent: storm } = snapshot;
      element.hidden = !crew.residents.length && !crew.fieldEvidence;
      if (element.hidden) return;
      setText(
        title,
        "Fieldwork · Field evidence in stock: " + String(crew.fieldEvidence),
      );
      warning.hidden = !storm;
      setText(
        warning,
        storm
          ? "Solar Particle Event " +
              (storm.state === "coming" ? "coming" : "under way") +
              " · ×" +
              String(storm.doseRateMultiplier) +
              " Radiation Dose. Delay departure or recall now."
          : "",
      );
      const people = crew.residents.filter((p) => p.specialism === "geologist");
      const ids = people.map((p) => p.id).join();
      if (ids !== roster) {
        roster = ids;
        choose.replaceChildren(...people.map((p) => new Option(p.name, p.id)));
      }
      choose.hidden = !people.length;
      const person = people.find((p) => p.id === choose.value);
      const job = crew.jobs.find((j) => j.workers.includes(choose.value));
      setText(
        detail,
        person
          ? person.availability +
              " · " +
              (person.doseMillisieverts ?? 0).toFixed(2) +
              " mSv. " +
              (job
                ? "Leaves " + job.id + " uncovered."
                : "No current job left uncovered.")
          : "Book a geologist in Launch manifest.",
      );
      for (const { site, row, cost } of sites) {
        row.hidden = !snapshot.deposits.some((d) => d.kindId === site.id);
        if (row.hidden) continue;
        const id = site.expeditionTypeId;
        const forecast = snapshot.expeditionForecasts.find(
          (f) => f.typeId === id,
        );
        const pack = forecast?.comesBack
          ? fieldPack(forecast.awayMinutes)
          : undefined;
        setText(
          cost,
          describeRoverCost(snapshot, id) +
            (pack
              ? ` Pack ${Number(pack.food.toFixed(2))} kg food, ${pack.water} kg water and ${Number(pack.oxygen.toFixed(2))} kg oxygen from vault stores, including two days spare. Rover exposure ${catalogue.radiation.doseRateMillisievertsPerEarthDay.shieldedHabitat} mSv/day before storms.`
              : ""),
        );
      }
    },
  };
}
