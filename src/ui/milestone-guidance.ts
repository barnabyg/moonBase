import { catalogue } from "../catalogue";
import {
  findStructureType,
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
  | { kind: "build" | "design" | "import" | "export" | "structure"; id: string }
  | { kind: "research" | "expeditions" | "send" | "skip" };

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

/** Read the same live facts as the panels, without issuing a Campaign command. */
export function milestoneStep(s: Snapshot): Step | undefined {
  const condition = catalogue.milestones.find(
    (m) => m.id === s.milestones.currentId,
  )?.condition;
  switch (condition?.kind) {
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
