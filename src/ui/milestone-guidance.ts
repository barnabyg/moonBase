import { limiting } from "./presence";
import { sharedNeeds } from "./wellbeing";
import type { CommunityGoal } from "../catalogue";
import { laboratoryStatus } from "./staffed-projects";
import { catalogue, projectComplete, type SustainGoal } from "../catalogue";
import {
  findStructureType,
  missingDiscovery,
  launchItemLabel,
  milestoneLabel,
  nextSolarArray,
  type Snapshot,
  type StructureSnapshot,
  isOnSale,
} from "../simulation";
import { formatLander } from "./status-panel-text";
import { formatStage, formatWaiting } from "./work-panel-text";
import { formatPlant, isToBeDismantled } from "./structure-state";
import { designOf } from "./describe";
import { formatDuration, formatMillionDollars } from "./format";
import { structureLabel, researchTaskLabel, resourceLabel } from "./labels";

export type Destination =
  | {
      kind:
        | "project"
        | "jobs"
        | "crew"
        | "build"
        | "design"
        | "import"
        | "export"
        | "structure";
      id: string;
    }
  | {
      kind:
        | "research"
        | "contracts"
        | "fieldwork"
        | "expeditions"
        | "send"
        | "skip";
    };

interface Step {
  text: string;
  action: string;
  target: Destination;
}

function wait(text: string): Step {
  return { text, action: "Find Skip", target: { kind: "skip" } };
}

function research(s: Snapshot, reason: string): Step {
  const task = s.researchTask;
  return task === undefined
    ? {
        text: reason + " Start a Research Task.",
        action: "Find research",
        target: { kind: "research" },
      }
    : wait(
        reason +
          " " +
          researchTaskLabel(task.researchTaskId) +
          " finishes in " +
          formatDuration(task.minutesLeftAtRate) +
          " at this rate.",
      );
}

function designStep(s: Snapshot, id: string): Step | undefined {
  if (s.unlockedDesignIds.includes(id)) return;
  const design = designOf(id);
  if (!design) return;
  for (const prerequisite of design.prerequisiteDesignIds) {
    const step = designStep(s, prerequisite);
    if (step) return step;
  }
  const short = design.scienceCost - s.science;
  return short > 0
    ? research(s, `${design.label} needs ${short} more Science.`)
    : {
        text: `Unlock ${design.label} for ${design.scienceCost} Science.`,
        action: "Find Design",
        target: { kind: "design", id },
      };
}

function leg(s: Snapshot): string {
  const line = formatLander(
    s.lander,
    s.clock.elapsedMinutes,
    s.exports.aboard,
    s.exportLoading,
  );
  return (
    "Lander " +
    line.value +
    ", " +
    (line.note ?? "") +
    ". " +
    (s.launchManifest.locked
      ? "Imports locked until landing."
      : "Imports still editable.")
  );
}

function send(s: Snapshot): Step {
  if (s.lander.legEndsAtMinute !== undefined) return wait(leg(s));
  if (s.lander.cargo.length || s.exportLoading)
    return wait(
      "Wait for the Robot to finish " +
        (s.exportLoading ? "loading." : "unloading."),
    );
  if (s.launchManifest.funds?.overFunding)
    return {
      text: "Reduce Imports to cover the Launch cost.",
      action: "Review Imports",
      target: { kind: "import", id: s.launchManifest.items[0]?.itemId ?? "" },
    };
  return {
    text: "Check the manifest, then send the Lander.",
    action: "Find Send",
    target: { kind: "send" },
  };
}

function supplies(s: Snapshot, id: string): Step | undefined {
  const type = findStructureType(id);
  if (!type) return;
  const manifest = s.launchManifest;
  let pending = false;
  for (const need of type.components) {
    const count = (items: Snapshot["stockpile"]["components"]) =>
      items.find((c) => c.componentId === need.componentId)?.count ?? 0;
    const held = count(s.stockpile.components);
    if (held >= need.count) continue;
    const item = catalogue.launch.items.find(
      (i) =>
        i.brings.kind === "component" &&
        i.brings.componentId === need.componentId,
    );
    if (!item) continue;
    const onOrder =
      manifest.items.find((line) => line.itemId === item.id)?.count ?? 0;
    const cargo = count(s.unloading?.cargo ?? s.lander.cargo);
    const short = need.count - held - cargo - onOrder;
    if (short <= 0) {
      pending = true;
      continue;
    }
    if (manifest.locked) return wait(leg(s));
    if (!isOnSale(item, s.unlockedDesignIds)) {
      for (const required of [
        item.designId,
        ...(item.alsoNeedsDesignIds ?? []),
      ]) {
        const step = designStep(s, required);
        if (step) return step;
      }
      continue;
    }
    const room = Math.floor(
      (catalogue.launch.payloadMassLimitKilograms -
        manifest.payloadMassKilograms) /
        item.massKilograms,
    );
    const funds =
      (manifest.funds?.totalMillionDollars ?? s.fundingMillionDollars) -
      manifest.costMillionDollars -
      (manifest.items.length === 0 ? manifest.feeMillionDollars : 0);
    const affordable = Math.floor(funds / item.priceMillionDollars);
    const add = Math.min(room, affordable, short);
    const label = launchItemLabel(item);
    const progress = `${label} ${held} of ${need.count} at base, ${onOrder} on manifest. `;
    if (add <= 0 && onOrder > 0) return send(s);
    const text =
      add > 0
        ? `Add ${add} to Imports.`
        : room < 1
          ? `Free room for ${item.massKilograms} kg of Payload Mass.`
          : "Free " +
            formatMillionDollars(item.priceMillionDollars - funds) +
            " or sell Exports.";
    return {
      text:
        progress +
        text +
        (s.lander.legEndsAtMinute === undefined ? "" : " " + leg(s)),
      action: "Find Import",
      target: { kind: "import", id: item.id },
    };
  }
  if (pending)
    return s.unloading
      ? wait("Wait for the Robot to unload the delivery.")
      : send(s);
}

function build(s: Snapshot, id: string): Step | undefined {
  const type =
    id === "solar-array"
      ? nextSolarArray(s, s.launchManifest.items)
      : findStructureType(id);
  if (!type) return;
  const site = s.constructions.find(
    (c) => c.structureTypeId === id || c.structureTypeId === type.id,
  );
  if (site) {
    const blocked = site.waiting;
    if (blocked?.reason === "missing-components") return supplies(s, id);
    if (blocked?.reason === "water-reserve") {
      if (blocked.tooLittleRoomKilograms !== undefined)
        return build(s, blocked.stockId + "-tank");
      const item = catalogue.launch.items.find(
        (i) =>
          i.brings.kind === "life-support" &&
          i.brings.stockId === blocked.stockId,
      );
      if (item && !s.launchManifest.locked)
        return {
          text: formatWaiting(blocked) + ". Refill from Earth or local Plants.",
          action: "Find Import",
          target: { kind: "import", id: item.id },
        };
    }
    return wait(
      blocked
        ? formatWaiting(blocked)
        : `${type.label} · ${formatStage(site.stage)} ${Math.floor(site.stageProgress * 100)}% complete. Wait for Construction.`,
    );
  }
  return (
    designStep(s, type.designId) ??
    supplies(s, type.id) ?? {
      text: "Plan " + type.label + " in the build menu.",
      action: "Find build option",
      target: { kind: "build", id },
    }
  );
}

function find(s: Snapshot, id: string) {
  return s.structures.find(
    (st) => st.structureTypeId === id && !isToBeDismantled(s, st.id),
  );
}

function locate(st: StructureSnapshot, text: string): Step {
  return {
    text: structureLabel(st.structureTypeId) + " · " + text,
    action: "Show on map",
    target: { kind: "structure", id: st.id },
  };
}

function move(s: Snapshot, id: string): Step | undefined {
  const home = find(s, id);
  if (!home) return build(s, id);
  if (!home.powered) {
    if (!s.power.networks.some((n) => n.generationKilowatts > 0))
      return build(s, "solar-array");
    return locate(home, "Connect to power before moving in.");
  }
  return locate(home, "Check stored power before moving in.");
}

function operate(s: Snapshot, id: string, recipe?: string): Step | undefined {
  const st = find(s, id) ?? find(s, "large-" + id);
  if (!st) return build(s, id);
  if (st.switchedOff) return locate(st, "Switch on.");
  if (st.conditionPercent === 0)
    return locate(st, "Broken. Check Maintenance.");
  if (recipe && st.recipeId !== recipe)
    return locate(st, "Switch to " + recipe.replaceAll("-", " ") + ".");
  const stop = st.plant?.stoppedFor;
  if (stop?.reason === "no-input" && stop.resource.kind === "bulk-resource") {
    switch (stop.resource.resourceId) {
      case "water-ice": {
        const trip = s.expeditions.find(
          (e) =>
            e.reward.kind === "bulk-resource" &&
            e.reward.resourceId === "water-ice",
        );
        if (trip)
          return wait(
            trip.returnsAtMinute === undefined
              ? "Water ice Expedition under way."
              : "Water ice Expedition returns in " +
                  formatDuration(
                    trip.returnsAtMinute - s.clock.elapsedMinutes,
                  ) +
                  ".",
          );
        return {
          text: "Send an Expedition for water ice.",
          action: "Find Expedition",
          target: { kind: "expeditions" },
        };
      }
      case "silicon":
      case "metals":
        return operate(s, "extraction-plant", "metals-and-silicon");
    }
  }
  if (stop?.reason === "night")
    return wait(
      "Waiting for Daylight in " +
        formatDuration(s.lunation.minutesRemaining) +
        ".",
    );
  if (stop?.reason === "no-power") return build(s, "solar-array");
  const state = st.plant ? formatPlant(st.plant) : undefined;
  if (st.plant?.running)
    return wait(
      structureLabel(st.structureTypeId) +
        " " +
        (state ?? "running") +
        ". Keep production going.",
    );
  return locate(st, state ?? "Check production.");
}

function sale(s: Snapshot, resource?: string): Step | undefined {
  const chosen = [...s.exports.aboard, ...s.exports.toLoad].some(
    (line) => !resource || line.resourceId === resource,
  );
  if (chosen) return send(s);
  const stock = s.bulkResources.find(
    (b) =>
      b.kilograms > 0 &&
      catalogue.exports.some((e) => e.resourceId === b.resourceId) &&
      (!resource || resource === b.resourceId),
  );
  if (stock) {
    if (s.lander.legEndsAtMinute !== undefined || s.exportLoading?.collected)
      return send(s);
    return {
      text:
        "Load " +
        resourceLabel(stock.resourceId) +
        " from " +
        stock.kilograms.toFixed(2) +
        " kg in stock.",
      action: "Find Export",
      target: { kind: "export", id: stock.resourceId },
    };
  }
  switch (resource) {
    case "metals":
      return operate(s, "extraction-plant", "metals-and-silicon");
    case "propellant":
      return operate(s, "propellant-plant");
    case "precision-optics":
      return operate(s, "optics-works");
    default:
      if (!find(s, "extraction-plant") && !find(s, "large-extraction-plant"))
        return build(s, "extraction-plant");
      return operate(s, "vacuum-fabrication-plant");
  }
}

function crewStep(text: string): Step {
  return { text, action: "Find Crew", target: { kind: "crew", id: "" } };
}
function jobStep(id: string, text: string): Step {
  return { text, action: "Find Crew jobs", target: { kind: "jobs", id } };
}
function order(s: Snapshot, id: string, text: string): Step {
  if (s.launchManifest.locked) return wait(leg(s));
  if (s.launchManifest.items.some((line) => line.itemId === id)) return send(s);
  const item = catalogue.launch.items.find((i) => i.id === id);
  const lack =
    item &&
    item.massKilograms + s.launchManifest.payloadMassKilograms >
      catalogue.launch.payloadMassLimitKilograms;
  return {
    text: (lack ? "Free Payload Mass first. " : "") + text,
    action: "Find Import",
    target: { kind: "import", id },
  };
}
function recruit(s: Snapshot, role: string): Step {
  if (s.crew.stranded.length)
    return crewStep(
      "Move stranded passengers into a working vault or arrange their return.",
    );
  if (s.launchManifest.locked) return wait(leg(s));
  if (s.crew.bookings.length) {
    if (!s.food.landingKilograms)
      return order(
        s,
        "food",
        "Add packaged food. Each resident needs 0.8 kg a day.",
      );
    if (s.crew.forecast?.risk && !s.crew.forecast.accepted)
      return crewStep(
        "Review the shortfall. Revise supplies or accept the risk before departure.",
      );
    return send(s);
  }
  const full =
    s.launchManifest.payloadMassKilograms + catalogue.crew.inboundKilograms >
    catalogue.launch.payloadMassLimitKilograms;
  return crewStep(
    (full ? "Free 150 kg of Payload Mass. " : "") +
      "Book " +
      role +
      " and add food. Compare the next Night before sending." +
      (s.lander.legEndsAtMinute === undefined ? "" : " " + leg(s)),
  );
}
function projectStep(s: Snapshot, water = false): Step | undefined {
  const crew = s.crew;
  if (!crew.residents.some((p) => p.specialism === "scientist"))
    return recruit(s, "a scientist");
  if (!crew.labs.length) return build(s, "staffed-lab");
  const sampled = crew.projects.some(
    (p) =>
      p.id === "sample-analysis" &&
      p.workedMinutes >= catalogue.crew.shiftMinutes,
  );
  const recovery = water || sampled;
  const id = recovery ? "water-recovery" : "sample-analysis";
  const active =
    crew.projects.find((p) => p.labId && p.id === id) ??
    crew.projects.find((p) => p.labId);
  const lab = crew.labs.find((l) => l.id === active?.labId);
  if (lab) {
    const st = s.structures.find((t) => t.id === lab.id);
    if (lab.finishInMinutes !== undefined)
      return wait(laboratoryStatus(s, lab.id));
    if (
      st &&
      (!st.powered || !st.conditionPercent || lab.problem?.includes("power"))
    )
      return locate(st, lab.problem ?? "Restore power.");
    return jobStep("scientist", lab.problem ?? "Check Scientist availability.");
  }
  const text =
    recovery && crew.waterRecovery.storedKilograms < 1
      ? "Supply residents with water to collect 1 kg of wastewater."
      : recovery
        ? "Start Water recovery with 1 kg of wastewater."
        : "Start Sample analysis with 1 kg Regolith.";
  return {
    text,
    action: "Find project",
    target: { kind: "project", id },
  };
}
function harvestStep(s: Snapshot): Step | undefined {
  const house =
    s.structures.find((t) => t.harvest) ??
    find(s, "greenhouse") ??
    find(s, "growing-hall");
  if (!house) return build(s, "greenhouse");
  if (!house.crop && !s.food.kits)
    return order(s, "crop-kit", "Import a cultivation kit under Supplies.");
  if ((!house.harvest || !house.growingMinutes) && !s.food.nutrients)
    return order(s, "nutrients", "Import nutrients for the first crop.");
  if (!house.harvest)
    return locate(
      house,
      house.crop
        ? "Choose Staple. Next round keeps current Science."
        : "Fit kit and choose Staple.",
    );
  const h = house.harvest;
  if (!s.crew.residents.some((p) => p.specialism === "botanist"))
    return recruit(s, "a botanist");
  if (h.needs)
    return h.needs.includes("Crew jobs")
      ? jobStep("botanist", h.needs)
      : locate(house, h.needs);
  return wait(
    (h.kilograms - h.lost).toFixed(1) +
      " kg expected in " +
      formatDuration(h.atMinute - s.clock.elapsedMinutes) +
      " if supplied.",
  );
}
function arrivalStep(s: Snapshot, goal: string): Step | undefined {
  const home = find(s, "crew-habitat");
  if (!home) return build(s, "crew-habitat");
  const residents = s.crew.residents.filter((p) => !p.visitor);
  if (goal === "prepare-berth" || !residents.length) {
    if (!home.conditionPercent)
      return locate(home, "Repair the Broken vault first.");
    const connected = s.power.networks.some(
      (n) => n.structureIds.includes(home.id) && n.vaultNetwork?.connected,
    );
    if (!connected)
      return home.vault?.connectedRequested
        ? wait(
            "Wait for the Robot to connect power. Check the array and batteries.",
          )
        : locate(home, "Choose Connect power so a Robot can lay cable.");
    if (goal === "prepare-berth")
      return home.vault?.trialBerths
        ? wait(
            "Run the clock for a live power check. If it fails, add generation or charged batteries.",
          )
        : locate(home, "Select one berth and choose Test load.");
    return recruit(s, "a scientist");
  }
  switch (goal) {
    case "first-shift": {
      const busy = s.crew.jobs.find((j) =>
        residents.some((p) => j.workers.includes(p.id)),
      );
      if (busy)
        return wait(
          "Keep the " +
            busy.specialism +
            " working for eight productive hours in total.",
        );
      const ready = s.crew.jobs.find(
        (j) => j.ready && residents.some((p) => p.specialism === j.specialism),
      );
      if (ready)
        return jobStep(
          ready.specialism,
          "Assign one " +
            ready.specialism +
            " in Crew jobs. Rest ends next Earth Day.",
        );
      if (
        !s.crew.residents.some((p) => p.specialism === "scientist") &&
        s.crew.residents.some((p) => p.specialism === "botanist")
      )
        return harvestStep(s);
      return projectStep(s);
    }
    case "staff-lab":
    case "first-discovery":
      return projectStep(s);
    case "first-harvest":
      return harvestStep(s);
    case "recover-water": {
      const design = designOf("water-recovery");
      if (design && missingDiscovery(design, s.crew.projects))
        return projectStep(s, true);
      if (
        design &&
        !s.unlockedDesignIds.includes(design.id) &&
        s.science < design.scienceCost &&
        !s.researchTask &&
        s.completedResearchTaskIds.length === catalogue.researchTasks.length
      )
        return {
          text: "Run Thermal study with 2 kg Regolith for 5 Science. Repeat until you have 10.",
          action: "Find project",
          target: { kind: "project", id: "thermal-study" },
        };
      return operate(s, "water-recovery-plant");
    }
    default:
      if (residents.length < catalogue.crew.arrivalResidents)
        return recruit(
          s,
          "another team (" +
            String(catalogue.crew.arrivalResidents - residents.length) +
            " more residents needed)",
        );
      if (s.crew.halfRations)
        return locate(home, "Restore full rations once supplies allow.");
      if (s.crew.forecast?.warning)
        return crewStep("Review the supply forecast before continuing.");
      return wait(
        "Maintain full supplies and network power throughout the Lunation.",
      );
  }
}

function recoveryStudy(
  s: Snapshot,
  id: "advanced-purification" | "oxygen-recovery",
): Step | undefined {
  const spec = catalogue.crew.projects.find((p) => p.id === id);
  const project = s.crew.projects.find((p) => p.id === id);
  if (!spec || projectComplete(spec, project)) return;
  if (!s.crew.labs.length) return build(s, "staffed-lab");
  if (!s.crew.residents.some((p) => p.specialism === "scientist"))
    return recruit(s, "a scientist");
  const water = id === "advanced-purification";
  if (water && !s.crew.residents.some((p) => p.specialism === "engineer"))
    return recruit(s, "an engineer");
  if (project?.labId) {
    const lab = s.crew.labs.find((l) => l.id === project.labId);
    const problem = lab?.problem;
    if (lab?.finishInMinutes !== undefined)
      return wait(laboratoryStatus(s, lab.id));
    const site = s.structures.find((t) => t.id === project.labId);
    if (site && (!site.powered || !site.conditionPercent))
      return locate(site, problem ?? "Restore power.");
    return jobStep(
      problem?.toLowerCase().includes("engineer") ? "engineer" : "scientist",
      problem ?? "Assign scientists to the laboratory.",
    );
  }
  if (!project && water && s.science < 10)
    return {
      text: "Repeat Thermal study with 2 kg Regolith until you have 10 Science.",
      action: "Find project",
      target: { kind: "project", id: "thermal-study" },
    };
  if (!project && !water && s.crew.oxygenRecovery.storedKilograms < 1)
    return wait(
      "Supply Crew until their breath provides 1 kg oxygen equivalent.",
    );
  return {
    text:
      "Start " +
      spec.label +
      " in an idle laboratory. " +
      (water ? "Assign scientists and an engineer." : "Assign scientists."),
    action: "Find project",
    target: { kind: "project", id },
  };
}

function livingStep(s: Snapshot, goal: SustainGoal): Step | undefined {
  const { crew } = s;
  const homes = s.structures.filter((t) => t.vault);
  const people = crew.sustainability.population.current;
  const home = homes[0];
  if (!home) return build(s, "crew-habitat");
  if (goal === "medical-cover") {
    const site = find(s, "infirmary");
    if (!site) return build(s, "infirmary");
    if (!site.powered || !site.conditionPercent)
      return locate(site, "Repair the infirmary and supply 1 kW.");
    if (!crew.residents.some((p) => p.specialism === "medic"))
      return recruit(s, "a medic");
    if (!crew.care.supplies)
      return order(
        s,
        "medical-kit",
        "Import medical kits. Each admission uses one.",
      );
    if (crew.care.availableBeds)
      return wait("Keep a medic on duty with a free bed for a minute.");
    if (crew.care.capacity)
      return wait(
        "Both beds are in use. Keep the infirmary powered through treatment.",
      );
    return jobStep(
      "medic",
      "Assign a medic to the powered infirmary. Resting staff return next Earth Day.",
    );
  }
  if (crew.halfRations)
    return locate(home, "Restore Full rations to restart the supply clock.");
  const minimum =
    goal === "night-reserve"
      ? catalogue.crew.nightResidents
      : goal === "second-home"
        ? 2
        : goal === "two-full-teams" || goal === "between-flights"
          ? catalogue.crew.teamsResidents
          : catalogue.crew.arrivalResidents;
  if (goal === "second-home" || people < minimum) {
    if (
      homes.length <
      (goal === "second-home"
        ? 2
        : Math.ceil(minimum / catalogue.crewVault.berths))
    )
      return build(s, "crew-habitat");
    const spare = homes.find((t) => !t.vault?.occupiedBerths);
    if (spare && !spare.vault?.passed)
      return locate(
        spare,
        "Connect power and Test load before moving residents.",
      );
    if (people < minimum)
      return recruit(s, `${minimum - people} more residents`);
    const offline = homes.find(
      (t) => t.vault?.occupiedBerths && (!t.powered || !t.conditionPercent),
    );
    if (offline)
      return locate(offline, "Restore power and repair this occupied vault.");
    return jobStep(
      "vaults",
      "Check protected stores in Crew vaults. Move a resident into the second powered vault.",
    );
  }
  const stats = crew.sustainability;
  switch (goal) {
    case "food-for-everyone": {
      const first = harvestStep(s);
      if (first?.target.kind !== "skip" || !stats.population.complete)
        return first;
      return jobStep(
        "supplies",
        "Compare the harvest gap with full rations. Add staffed growing halls and leave room in storage.",
      );
    }
    case "recover-four-fifths": {
      const plant = find(s, "water-recovery-plant");
      if (!plant) return arrivalStep(s, "recover-water");
      if (crew.waterRecovery.returnedKilograms < 1)
        return operate(s, "water-recovery-plant");
      const upgrade = s.structures.find(
        (t) =>
          t.structureTypeId === "water-recovery-plant" && !t.plant?.purified,
      );
      if (upgrade) {
        const study = recoveryStudy(s, "advanced-purification");
        if (study) return study;
        if (
          !s.stockpile.components.some(
            (c) => c.componentId === "water-purifier" && c.count,
          )
        )
          return order(
            s,
            "water-purifier",
            "Import a water purifier for the upgrade.",
          );
        return locate(
          upgrade,
          "Upgrade purification to return 90% of domestic water.",
        );
      }
      if (stats.water.gap > 0)
        return jobStep(
          "supplies",
          "Check recovery throughput and tank room. Each upgraded plant takes up to 96 kg per day.",
        );
      break;
    }
    case "breathe-again": {
      const plant = find(s, "carbon-dioxide-processor");
      if (!plant)
        return (
          (!s.unlockedDesignIds.includes("oxygen-recovery")
            ? recoveryStudy(s, "oxygen-recovery")
            : undefined) ?? build(s, "carbon-dioxide-processor")
        );
      if (!plant.plant?.running) return operate(s, plant.structureTypeId);
      if (stats.oxygen.gap > 0)
        return jobStep(
          "supplies",
          "Check power and storage. Each processor needs 3 kW and takes up to 24 kg per day.",
        );
      break;
    }
    case "night-reserve": {
      const grid = crew.night.weakest;
      const site = homes.find((h) => h.id === grid?.vaultId);
      if (grid && site && grid.share < catalogue.crew.dawnReserve)
        return locate(
          site,
          `Below ${100 * catalogue.crew.dawnReserve}% on this network. Add charged storage or switch off optional loads before Night.`,
        );
      return jobStep(
        "supplies",
        "Check the weakest network. " +
          (crew.night.unbroken
            ? `Keep ${catalogue.crew.nightResidents} residents supplied all Night.`
            : "This Night cannot count. Try again next Night."),
      );
    }
    case "two-full-teams":
      return jobStep(
        "supplies",
        "Compare the weakest supply and the next harvest. Maintain full supplies for " +
          formatDuration(stats.teams.remaining) +
          ".",
      );
    case "between-flights": {
      const missing = (["food", "water", "oxygen"] as const).find(
        (id) => stats.stocks[id].loss > 1e-8,
      );
      if (missing && stats.independent.remaining === 0) {
        const { opening, closing } = stats.stocks[missing];
        return jobStep(
          "supplies",
          `Restore ${missing} from ${closing.toFixed(2)} to ${opening.toFixed(2)} kg with local production. The opening stock changes every minute.`,
        );
      }
      return jobStep(
        "supplies",
        "Compare each opening stock with current reserves. Replace deficits locally and avoid landing food, water or oxygen for " +
          formatDuration(stats.independent.remaining) +
          ".",
      );
    }
  }
  return wait(
    "Maintain full supplies and local production for " +
      formatDuration(stats.population.remaining) +
      " to complete the window.",
  );
}

function communityStep(s: Snapshot, goal: CommunityGoal): Step | undefined {
  const { crew } = s;
  const { windows: w } = crew.community;
  const { care, teamsResidents, communityResidents, goodPercent } =
    catalogue.crew;
  const active = crew.projects.filter((p) => p.labId);
  const study = (id: string, text: string): Step => ({
    text,
    action: "Find project",
    target: { kind: "project", id },
  });
  const contracts = (text: string): Step => ({
    text,
    action: "Find contracts",
    target: { kind: "contracts" },
  });
  const scientists = crew.residents.filter(
    (p) => p.specialism === "scientist",
  ).length;
  const run = (labId: string): Step => {
    const lab = crew.labs.find((l) => l.id === labId);
    if (lab?.finishInMinutes !== undefined)
      return wait(laboratoryStatus(s, labId));
    const site = s.structures.find((t) => t.id === labId);
    if (
      site &&
      (!site.powered ||
        !site.conditionPercent ||
        lab?.problem?.includes("power"))
    )
      return locate(site, lab?.problem ?? "Restore laboratory power.");
    return jobStep("scientist", lab?.problem ?? "Check laboratory staffing.");
  };
  const minimum =
    goal === "place-to-gather" || goal === "care-for-every-habitat"
      ? teamsResidents
      : goal === "hundred-residents" || goal === "community-in-good-health"
        ? communityResidents
        : 0;
  if (w.population < minimum) {
    if (crew.payroll.arrearsMillionDollars)
      return contracts(
        "Clear wage arrears before hiring. Check a contract deadline or sell Exports.",
      );
    const homes = s.structures.filter((t) => t.vault);
    if (homes.length * catalogue.crewVault.berths < minimum)
      return build(s, "crew-habitat");
    const trial = homes.find(
      (t) => !t.vault?.passed && !t.vault?.occupiedBerths,
    );
    if (trial)
      return locate(
        trial,
        "Connect power and Test load. Check the extra Night demand before booking.",
      );
    return recruit(s, `${minimum - w.population} more residents`);
  }
  switch (goal) {
    case "place-to-gather": {
      const room = crew.community.services.find(
        (r) =>
          (r.id === "dining-hall" || r.id === "recreation-room") &&
          r.served < teamsResidents,
      );
      if (!room) return wait("Keep both rooms staffed for a minute.");
      if (crew.community.population < teamsResidents)
        return wait("Wait for residents on fieldwork to return.");
      if (!find(s, room.id)) return build(s, room.id);
      if (!crew.residents.some((p) => p.specialism === room.specialism))
        return recruit(
          s,
          room.specialism === "engineer" ? "an engineer" : "a botanist",
        );
      return jobStep(
        room.specialism,
        room.label +
          " · " +
          (room.action ?? "Assign staff.") +
          " Give this room priority 3.",
      );
    }
    case "two-programmes": {
      if (crew.labs.length < 2) return build(s, "staffed-lab");
      if (scientists < 2) return recruit(s, "a second scientist");
      if (active.length < 2) {
        if (active.some((p) => p.id === "thermal-study"))
          return contracts(
            "Start Dust profile in a different lab. Check the deadline first.",
          );
        return study(
          "thermal-study",
          "Start Thermal study with 2 kg Regolith. In another lab start a different project, such as Dust profile under Contracts.",
        );
      }
      const blocked = crew.labs.find(
        (l) =>
          l.problem?.includes("power") && active.some((p) => p.labId === l.id),
      );
      if (blocked) return run(blocked.id);
      if (crew.labs.filter((l) => l.workers).length >= 2)
        return wait("Run both projects for a minute in the same hour.");
      return jobStep(
        "scientist",
        "Set Scientists to assign to 2 or more. Limit the first lab to 1 so the second can work in the same hour.",
      );
    }
    case "research-for-earth": {
      if (!crew.labs.length) return build(s, "staffed-lab");
      if (!scientists) return recruit(s, "a scientist");
      const brief = active.find((p) => p.deadlineMinute);
      if (brief?.labId) return run(brief.labId);
      return contracts(
        "Compare projected finish with the deadline. Dust profile needs 2 kg Regolith and one scientist-day in two days.",
      );
    }
    case "field-team-home": {
      if (crew.fieldEvidence) {
        if (!crew.labs.length) return build(s, "staffed-lab");
        return study(
          "field-geology",
          "Start Field geology in an idle laboratory to use one unit of returned field evidence.",
        );
      }
      if (crew.residents.some((p) => p.fieldRoverId))
        return wait(
          "Keep the Rover out until its work finishes. Wait for the Robot to unload field evidence.",
        );
      if (!crew.residents.some((p) => p.specialism === "geologist"))
        return recruit(s, "a geologist");
      return (
        designStep(s, "prospecting-expeditions") ?? {
          text: crew.fieldStations.length
            ? "In Plan fieldwork, choose a geologist and visit a known Deposit with a free Rover."
            : "Send a Prospecting Expedition for metals or silicon to find a Deposit first.",
          action: "Find Expedition",
          target: { kind: "fieldwork" },
        }
      );
    }
    case "made-on-the-moon": {
      const local = s.constructions.find((c) =>
        c.localComponents?.some(
          (p) => p.componentId === "thin-film-solar-panel",
        ),
      );
      if (local)
        return wait(
          local.waiting
            ? formatWaiting(local.waiting)
            : "Finish commissioning the Solar array with a local panel.",
        );
      if (
        crew.availableLocal.some(
          (p) => p.componentId === "thin-film-solar-panel" && p.count,
        )
      )
        return build(s, "solar-array");
      const works = find(s, "array-works");
      if (!works) return build(s, "array-works");
      if (!crew.furnaceBatch)
        return locate(
          works,
          "Choose Array masts. Supply 6 kg metals and 4 kW through a complete batch.",
        );
      const project = crew.projects.find((p) => p.id === "materials-study");
      if (!project) {
        if (!crew.labs.length) return build(s, "staffed-lab");
        return study(
          "materials-study",
          "Start Materials study after the casting batch. Assign a scientist for one day.",
        );
      }
      if (project.labId) return run(project.labId);
      const design = designStep(s, "thin-film-solar-cells");
      if (design) return design;
      if (
        works.recipeId !== "thin-film-panels" ||
        works.switchedOff ||
        !works.powered
      )
        return locate(
          works,
          "Choose Thin-film solar panels and supply 4 kW, 24 kg metals and 12 kg silicon per panel.",
        );
      return jobStep(
        "engineer",
        "Reserve an engineer at Array works for six hours per panel. A Solar array needs two matching panels and a mast.",
      );
    }
    case "care-for-every-habitat": {
      const beds = crew.care.requiredBeds;
      const n = Math.ceil(beds / care.bedsPerMedic);
      const sites = crew.jobs.filter((j) => j.clinical);
      if (sites.length < n) return build(s, "infirmary");
      if (sites.filter((j) => j.ready).length < n)
        return jobStep(
          "medic",
          "Check workplaces. Repair and supply 1 kW to each infirmary.",
        );
      if (crew.care.staffedBeds >= beds)
        return wait("Keep the supplied beds staffed for a minute.");
      if (
        crew.care.staffedBeds < crew.care.capacity &&
        crew.care.staffedBeds < beds
      )
        return order(
          s,
          "medical-kit",
          "Import one medical kit per unsupplied bed.",
        );
      if (crew.residents.filter((p) => p.specialism === "medic").length < n)
        return recruit(s, "another medic");
      return jobStep(
        "medic",
        `Staff ${n} infirmaries with one medic each. Give them priority over exercise rooms. Need ${beds} beds for ${w.population} residents, rounded up.`,
      );
    }
    case "hundred-residents":
    case "community-in-good-health": {
      const home = s.structures.find((t) => t.vault?.occupiedBerths);
      if (crew.halfRations && home)
        return locate(home, "Restore Full rations to restart the clocks.");
      if (!w.minutes && w.interruption)
        return jobStep(
          "supplies",
          "Last interruption · " +
            w.interruption +
            ". Restore full supplies and vault power.",
        );
      if (goal === "hundred-residents") {
        const left = w.period - w.minutes;
        return jobStep(
          "community",
          "Maintain full supplies and vault power for " +
            (left < 60
              ? String(left) + " minute" + (left === 1 ? "" : "s")
              : formatDuration(left)) +
            " more.",
        );
      }
      if (w.good < w.required)
        return jobStep(
          "wellbeing",
          `Need ${w.required - w.good} more residents at 70. ` +
            (sharedNeeds(crew.residents.filter((p) => !p.visitor))[0] ??
              "Allow time for scores to recover."),
        );
      return jobStep(
        "community",
        `Check both clocks. Maintain full supplies and ${goodPercent}% good wellbeing for ${formatDuration(w.period - w.healthy)} more.`,
      );
    }
  }
}

/** Read the same live facts as the panels, without issuing a Campaign command. */
export function milestoneStep(s: Snapshot): Step | undefined {
  const condition = catalogue.milestones.find(
    (m) => m.id === s.milestones.currentId,
  )?.condition;
  switch (condition?.kind) {
    case "presence": {
      const goal = condition.goal;
      const hint = catalogue.milestones.find((m) => m.id === goal)?.hint ?? "";
      if (
        goal === "lunar-university" ||
        goal === "trained-here" ||
        goal === "home-grown-workforce"
      )
        return jobStep("university", hint);
      if (goal === "local-stage" || goal === "first-operation")
        return jobStep("undertakings", hint);
      if (s.crew.community.windows.population < catalogue.crew.presence.minimum)
        return jobStep(
          "vaults",
          "Check capacity and food before booking 120 residents.",
        );
      return jobStep(
        "presence",
        goal === "hundred-twenty"
          ? hint
          : limiting(
              s.crew.presence,
              goal === "permanent-presence" ? goal : "three-independent",
            ),
      );
    }
    case "community":
      return communityStep(s, condition.goal);
    case "sustain":
      return livingStep(s, condition.goal);
    case "arrival":
      return arrivalStep(s, condition.goal);
    case "power-storage-commissioned":
      return build(s, "battery-bank");
    case "mission-director-moved-in":
      return move(s, "habitat");
    case "lander-took-off":
      return supplies(s, "landing-pad") ?? send(s);
    case "habitat-shielded":
      return build(s, "regolith-shielding");
    case "landing-pad-commissioned":
      return build(s, "landing-pad");
    case "research-task-completed":
      return research(s, "Earn Science.");
    case "export-sold":
      return sale(s, condition.resourceId);
    case "self-sufficient":
      return condition.stockId === "water"
        ? operate(s, "water-processing-plant")
        : operate(s, "extraction-plant", "oxygen");
    case "component-being-made":
    case "self-sufficient-in-spare-components":
      return operate(s, "workshop");
    case "bulk-resource-in-stock":
      return operate(s, "propellant-plant");
    case "exports-carried": {
      if (s.exports.returnMassKilograms < condition.kilograms)
        return operate(s, "propellant-plant");
      const total = [...s.exports.aboard, ...s.exports.toLoad].reduce(
        (sum, line) => sum + line.kilograms,
        0,
      );
      if (
        total >= condition.kilograms ||
        s.lander.legEndsAtMinute !== undefined ||
        s.exportLoading?.collected
      )
        return send(s);
      return {
        text: `Load ${condition.kilograms - total} kg more Exports.`,
        action: "Find Exports",
        target: { kind: "export", id: "circuit-boards" },
      };
    }
    case "mission-director-lives-in":
      return move(s, condition.structureTypeId);
    case "structure-commissioned":
      return build(s, condition.structureTypeId);
  }
}

export function objective(s: Snapshot): string {
  const id = s.milestones.currentId;
  if (!id) return "Every Milestone reached.";
  return (
    milestoneLabel(id) + " · " + (milestoneStep(s)?.text ?? "See Milestones.")
  );
}
