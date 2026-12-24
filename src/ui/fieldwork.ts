import { qualified } from "../simulation";
import { formatDuration } from "./format";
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
    "One passenger seat. Send a Survey first, then revisit either Deposit. The Robot drives back automatically and unloads field evidence for Field geology in Research Tasks → Staffed projects.";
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
    const extend = document.createElement("button");
    extend.type = "button";
    extend.className = "screen__button";
    extend.textContent = "Extend at " + site.label;
    extend.onclick = () => {
      const result = campaign.startFieldwork(
        site.expeditionTypeId,
        choose.value,
        true,
      );
      screen.refuse(result.ok ? undefined : result.message);
    };
    const station = document.createElement("p");
    row.append(cost, button, station, extend);
    plan.append(row);
    return { site, row, cost, station, button, extend };
  });
  let roster = "";
  return {
    element,
    focus() {
      plan.open = true;
      summary.focus();
    },
    update(snapshot: Snapshot, allAway: boolean) {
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
      const people = crew.residents.filter((p) => qualified(p, "geologist"));
      const ids = people.map((p) => p.id).join();
      if (ids !== roster) {
        roster = ids;
        choose.replaceChildren(...people.map((p) => new Option(p.name, p.id)));
      }
      choose.hidden = !people.length;
      const person = people.find((p) => p.id === choose.value);

      setText(
        detail,
        person
          ? person.availability +
              " · " +
              (person.doseMillisieverts ?? 0).toFixed(2) +
              " mSv. " +
              (person.fieldCover ?? "No current job left uncovered.")
          : "Book a geologist in Launch manifest.",
      );
      for (const { site, row, cost, station, button, extend } of sites) {
        row.hidden = !snapshot.deposits.some((d) => d.kindId === site.id);
        if (row.hidden) continue;
        button.disabled = allAway;
        extend.disabled = allAway;
        const id = site.expeditionTypeId;
        const forecast = snapshot.expeditionForecasts.find(
          (f) => f.typeId === id,
        );
        const pack = forecast?.comesBack
          ? fieldPack(forecast.awayMinutes)
          : undefined;
        const support = crew.fieldStations.find((s) => s.kindId === site.id);
        extend.hidden = !support?.id;
        const extended = forecast?.comesBack
          ? fieldPack(forecast.awayMinutes + 1440)
          : undefined;
        const spares =
          snapshot.stockpile.components.find(
            (c) => c.componentId === "spare-component",
          )?.count ?? 0;
        setText(
          station,
          (support?.message ?? "") +
            ` 48 h under cover at ${catalogue.radiation.doseRateMillisievertsPerEarthDay.buriedHabitat} mSv/day before storms for two records.` +
            (support?.id && extended && forecast?.comesBack
              ? " Away " +
                formatDuration(forecast.awayMinutes + 1440) +
                ". Pack " +
                extended.food.toFixed(1) +
                " kg food, " +
                String(extended.water) +
                " kg water, " +
                extended.oxygen.toFixed(2) +
                " kg oxygen and 1 spare Component (" +
                String(spares) +
                " in stock). Station failure recalls the team empty."
              : ""),
        );
        setText(
          cost,
          describeRoverCost(snapshot, id) +
            (pack
              ? ` Pack ${Number(pack.food.toFixed(2))} kg food, ${pack.water} kg water and ${Number(pack.oxygen.toFixed(2))} kg oxygen from vault stores, including two days spare. Work 24 h for one record. Rover exposure ${catalogue.radiation.doseRateMillisievertsPerEarthDay.shieldedHabitat} mSv/day before storms.`
              : ""),
        );
      }
    },
  };
}
