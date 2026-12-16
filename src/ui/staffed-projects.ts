import { projectComplete, catalogue } from "../catalogue";
import type { Campaign, Snapshot } from "../simulation";
import { setText } from "./dom";
import { formatDuration, plural } from "./format";

const { projects, shiftMinutes, laboratoryCapacity } = catalogue.crew;

export function laboratoryStatus({ crew }: Snapshot, id: string) {
  const lab = crew.labs.find((l) => l.id === id);
  const project = crew.projects.find((p) => p.labId === id);
  const spec = projects.find((p) => p.id === project?.id);
  if (!lab) return "Commission the laboratory.";
  const staff = `${lab.workers} of ${laboratoryCapacity} scientists`;
  const finish =
    lab.finishInMinutes === undefined
      ? ""
      : " Estimated finish in " +
        formatDuration(lab.finishInMinutes) +
        " at current supplies and staffing.";
  return `${spec ? spec.label + " · " : ""}${staff} · ${Number(lab.rate.toFixed(4))} person-days per Earth Day. ${lab.problem ?? "Working."}${finish}`;
}

type Recovery =
  Snapshot["crew"]["waterRecovery"] | Snapshot["crew"]["oxygenRecovery"];
const kg = (n: number) => String(Number(n.toFixed(2))) + " kg";

function overflowTime(w: Recovery) {
  const remaining = w.capacityKilograms - w.storedKilograms;
  if (remaining <= 0) return " The collector is full.";
  if (!w.grossPerDay) return " No Crew demand. The collector is not filling.";
  const minutes = Math.floor((1440 * remaining) / w.grossPerDay);
  return (
    " Without processing, the collector fills in " +
    (minutes < 1 ? "less than a minute" : String(minutes) + " min") +
    " at full supply."
  );
}

function balance(w: Recovery) {
  const oxygen = "processedKilograms" in w;
  const label = oxygen
    ? "Exhaled gas in oxygen equivalents"
    : "Domestic wastewater";
  const returns = oxygen
    ? `Processed ${kg(w.processedKilograms)}. Processing losses ${kg(w.processedKilograms - w.returnedKilograms)}. Oxygen returned`
    : "Recovered";
  return [
    `${label} ${kg(w.storedKilograms)} of ${kg(w.capacityKilograms)}. Overflow lost ${kg(w.overflowKilograms)}.${overflowTime(w)}`,
    `Gross Crew use ${kg(w.grossKilograms)}. ${returns} ${kg(w.returnedKilograms)}. Fresh ${oxygen ? "oxygen " : ""}demand ${kg(w.freshKilograms)} so far.`,
    `Per Earth Day at current rates, Crew need ${kg(w.grossPerDay)}. Running recovery capacity ${kg(w.recoveryPerDay)}`,
  ].join(" ");
}

function waterBalance({ crew }: Snapshot) {
  const w = crew.waterRecovery;
  return [
    balance(w) +
      ". Optics coolant takes " +
      kg(w.opticsPerDay) +
      " from the same supply (24 kg per works or 60 kg per grinding line at full speed). Switch off optics to conserve water.",
    "At full Condition each powered hour takes 4 kg of domestic wastewater and returns 2.8 kg, or 3.6 kg after upgrading. Check Crew jobs for progress towards 80% over a Lunation at 12+ residents. Leave room in shared water tanks. Check power and repair Broken plants to clear the backlog.",
  ].join(" ");
}

function oxygenBalance({ crew, structures }: Snapshot) {
  const w = crew.oxygenRecovery;
  const actions = new Set<string>();
  for (const site of structures) {
    if (site.structureTypeId !== "carbon-dioxide-processor") continue;
    switch (site.plant?.stoppedFor?.reason) {
      case "broken":
        actions.add("Repair the Broken processor with spare Components.");
        break;
      case "no-input":
        actions.add("Wait for 1 kg of oxygen equivalent from Crew breath.");
        break;
      case "output-full":
        actions.add("Make room for 0.6 kg in shared oxygen tanks.");
        break;
      case "night":
      case "no-power":
        actions.add("Restore 3 kW on this network and check Night reserves.");
        break;
      case "switched-off":
        actions.add("Switch the processor back on.");
        break;
    }
  }
  return [
    balance(w) +
      ". Check Crew jobs for 50% coverage over a Lunation at 12+ residents.",
    ...actions,
  ].join(" ");
}

function sampleInstructions(
  snapshot: Snapshot,
  spec: (typeof projects)[number],
) {
  if ("furnaceBatch" in spec)
    return snapshot.crew.furnaceBatch
      ? "Casting furnace Batch recorded."
      : "Complete a casting furnace Batch. Power a Workshop with metals, or choose Array masts at the Array works.";
  if ("cropEvidence" in spec)
    return `Crop evidence in stock: ${snapshot.food.cropEvidence}. Spend one per study. Keep an Experimental harvest from a fitted Greenhouse or growing hall.`;
  if ("fieldEvidence" in spec)
    return (
      "Field evidence in stock: " +
      String(snapshot.crew.fieldEvidence) +
      ". Spend one per study. In Expeditions send a geologist to a Deposit found by Prospecting and wait for unloading."
    );
  if ("evidenceKilograms" in spec)
    return "Return at least 1 kg from a water recovery plant. Spend 10 Science at start. Pair an engineer with the scientists in Crew jobs. Keep the plant in repair.";
  if ("respirationKilograms" in spec)
    return "Supply Crew with oxygen and power. Starting takes 1 kg of oxygen equivalent from exhaled gas once.";
  if ("wastewaterKilograms" in spec)
    return "Supply Crew with water to collect domestic wastewater. Starting takes 1 kg once.";
  const stock =
    snapshot.bulkResources.find((b) => b.resourceId === "regolith")
      ?.kilograms ?? 0;
  return `Dig ${spec.regolithKilograms} kg Regolith with the excavator. ${Math.floor(stock)} kg in stock. Taken once at start.`;
}

function compareLabs() {
  const section = document.createElement("section");
  section.setAttribute("aria-label", "Laboratory staffing");
  section.className = "screen__card";
  const summary = document.createElement("h4");
  summary.className = "task-card__name";
  const hint = document.createElement("p");
  hint.className = "research-tasks__now-detail";
  section.append(summary, hint);
  const rows = projects.map((spec) => {
    const row = document.createElement("div");
    const bar = document.createElement("progress");
    bar.setAttribute("aria-label", spec.label);
    bar.max = spec.personDays * shiftMinutes;
    const text = document.createElement("span");
    row.append(bar, text);
    section.append(row);
    return (snapshot: Snapshot) => {
      const project = snapshot.crew.projects.find((p) => p.id === spec.id);
      const lab = snapshot.crew.labs.find((l) => l.id === project?.labId);
      const site = snapshot.structures.find((s) => s.id === project?.labId);
      row.hidden = !lab;
      if (!lab || !site || !project) return;
      bar.value = project.workedMinutes;
      const eta =
        lab.finishInMinutes === undefined
          ? "Paused"
          : formatDuration(lab.finishInMinutes) + " left";
      setText(
        text,
        `${spec.label} · ${plural(lab.workers, "scientist")} · ${eta} · ${site.position.x}, ${site.position.y} m`,
      );
    };
  });
  return {
    section,
    update(snapshot: Snapshot) {
      const { crew } = snapshot;
      section.hidden = crew.labs.length < 2;
      if (section.hidden) return;
      const active = crew.labs.filter((l) => l.workers > 0).length;
      setText(
        summary,
        `${active} of ${crew.labs.length} labs working` +
          (crew.parallelResearch ? " · Two programmes recorded" : ""),
      );
      setText(
        hint,
        crew.projects.filter((p) => p.labId).length < 2
          ? "Start a different project in a second laboratory. Moving a project keeps its sample and work."
          : "Choose Assign scientists → Workplace limits and priorities. With two scientists, set each limit to 1 to advance both projects in the same hour. For an earlier first result, set one to 2 and the other to 0.",
      );
      for (const update of rows) update(snapshot);
    },
  };
}

export function createProjects(
  campaign: Pick<Campaign, "startProject" | "upgradePurification">,
  refuse: (message: string | undefined) => void,
) {
  const section = document.createElement("section");
  section.setAttribute("aria-label", "Staffed projects");
  section.className = "staffed-projects";
  const heading = document.createElement("h3");
  heading.className = "screen__section-title";
  heading.textContent = "Laboratory projects";
  const intro = document.createElement("p");
  intro.className = "research-tasks__now-detail";
  intro.textContent = `Each project needs a staffed laboratory and 1–${laboratoryCapacity} scientists. Supply 1 kW day and night, or 0.5 kW for an insulated laboratory.`;
  const comparison = compareLabs();
  section.append(heading, intro, comparison.section);
  const studies = projects.filter((spec) => !("sponsor" in spec));
  const cards = studies.map((spec) => {
    const design = catalogue.designs.find(
      (d) => d.requiresProjectId === spec.id,
    );
    const structure =
      design && catalogue.structureTypes.find((s) => s.designId === design.id);
    const card = document.createElement("article");
    card.className = "screen__card";
    card.dataset["project"] = spec.id;
    card.tabIndex = -1;
    const title = document.createElement("h4");
    title.className = "task-card__name";
    title.textContent = spec.label + " · " + spec.question;
    const detail = document.createElement("p");
    detail.className = "research-tasks__now-detail";
    const progress = document.createElement("p");
    const actions = document.createElement("div");
    card.append(title, progress, actions, detail);
    const balance = document.createElement("p");
    if (spec.id === "water-recovery" || spec.id === "oxygen-recovery") {
      const more = document.createElement("details");
      const label = document.createElement("summary");
      label.textContent =
        spec.id === "oxygen-recovery"
          ? "Oxygen balance and recovery capacity"
          : "Water balance and recovery capacity";
      more.append(label, balance);
      card.append(more);
    }
    section.append(card);
    let key = "";
    return (snapshot: Snapshot) => {
      const { crew } = snapshot;
      const project = crew.projects.find((p) => p.id === spec.id);
      const done = projectComplete(spec, project);
      const input =
        project && !done
          ? spec.id === "advanced-purification"
            ? "Study paid. Reserve an engineer for Advanced purification in Crew jobs."
            : "Sample collected."
          : sampleInstructions(snapshot, spec);
      const result =
        spec.result +
        (spec.science ? ` · +${spec.science} Science` : "") +
        (spec.grantMillionDollars
          ? ` · +$${spec.grantMillionDollars}M Funding per study`
          : "");
      const nextStep =
        design && structure
          ? snapshot.unlockedDesignIds.includes(design.id)
            ? "Build " +
              structure.label +
              " from the build menu. Existing Structures stay unchanged."
            : `Unlock ${design.label} in the Tech Tree for ${design.scienceCost} Science${done ? "" : " after completion"}.`
          : "";
      const upgrades = spec.id === "advanced-purification" && done;
      const sites = upgrades
        ? snapshot.structures.filter(
            (s) => s.structureTypeId === "water-recovery-plant",
          )
        : [];
      setText(
        detail,
        [
          (done ? "Complete · " : "") + result + ".",
          done && !spec.repeatable ? "" : input,
          nextStep,
          spec.id === "oxygen-recovery"
            ? "Under Life Support, fit two oxygen separators per processor ($60M, 600 kg before Launch fees). Supply 3 kW. At full Condition each powered hour takes 1 kg of oxygen equivalent and returns 0.6 kg to shared tanks."
            : "",
          upgrades
            ? sites.length
              ? "Fit one spare water purifier per plant. The next Batch returns 3.6 kg from 4 kg."
              : "Build a water recovery plant to upgrade it."
            : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
      if (spec.id === "water-recovery")
        setText(balance, waterBalance(snapshot));
      if (spec.id === "oxygen-recovery")
        setText(balance, oxygenBalance(snapshot));
      const effort = Number(
        ((project?.workedMinutes ?? 0) / shiftMinutes).toFixed(3),
      );
      const where = project?.labId
        ? laboratoryStatus(snapshot, project.labId)
        : !crew.labs.length
          ? "Build a staffed laboratory."
          : !crew.residents.length
            ? "Bring a scientist on the next Launch."
            : crew.labs.every((l) =>
                  crew.projects.some((p) => p.labId === l.id),
                )
              ? "Finish a project or build another staffed laboratory."
              : crew.university.course
                ? "Pause teaching in Crew jobs to free the university laboratory."
                : "Choose an idle laboratory.";
      setText(
        progress,
        `${effort} / ${spec.personDays} person-days. ${done ? "" : where}`,
      );
      const choices =
        done && !spec.repeatable
          ? []
          : crew.labs.filter(
              (l) =>
                crew.university.course?.labId !== l.id &&
                !crew.projects.some((p) => p.labId === l.id),
            );
      const next = JSON.stringify([
        done,
        project?.labId,
        choices.map((l) => l.id),
        sites.map((s) => [s.id, s.plant?.purified]),
      ]);
      if (next === key) return;
      key = next;
      actions.replaceChildren();
      for (const site of sites) {
        const location = `${site.position.x}, ${site.position.y} m`;
        if (site.plant?.purified) {
          const label = document.createElement("p");
          label.textContent = location + " · 90% installed";
          actions.append(label);
          continue;
        }
        const upgrade = document.createElement("button");
        upgrade.type = "button";
        upgrade.className = "screen__button";
        upgrade.textContent =
          "Upgrade plant · " + location + " · 70% → 90% · 1 water purifier";
        upgrade.addEventListener("click", () => {
          const result = campaign.upgradePurification(site.id);
          refuse(result.ok ? undefined : result.message);
        });
        actions.append(upgrade);
      }
      for (const lab of choices) {
        const s = snapshot.structures.find((s) => s.id === lab.id);
        if (!s) continue;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "screen__button";
        button.textContent = `${done ? "Repeat" : project ? "Move" : "Start"} ${spec.label} · ${s.position.x}, ${s.position.y} m`;
        button.addEventListener("click", () => {
          const result = campaign.startProject(spec.id, lab.id);
          refuse(result.ok ? undefined : result.message);
        });
        actions.append(button);
      }
    };
  });
  return {
    section,
    focus(id: string) {
      const card = Array.from(section.querySelectorAll("article")).find(
        (c) => c.dataset["project"] === id,
      );
      (card?.querySelector("button") ?? card)?.focus();
    },
    update(snapshot: Snapshot) {
      section.hidden = !snapshot.unlockedDesignIds.includes("crew-habitats");
      if (!section.hidden) {
        comparison.update(snapshot);
        for (const update of cards) update(snapshot);
      }
    },
  };
}
