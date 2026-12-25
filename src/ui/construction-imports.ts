import { catalogue, type StructureType } from "../catalogue";
import {
  findStructureType,
  hasDesignsFor,
  isOnSale,
  isPlannedAsItself,
  nextSolarArray,
  SOLAR_ARRAY_ID,
  type ManifestLine,
  type Snapshot,
} from "../simulation";
import { setText } from "./dom";
import { massDriverPurpose, massDriverSections } from "./describe";
import { componentLabel, formatComponents } from "./labels";
import { formatMillionDollars } from "./format";

/** Earlier plans get first claim on shared parts, as in the Work panel. */
export function constructionOrder(
  snapshot: Snapshot,
  type: StructureType,
  before: number,
) {
  const manifest = snapshot.launchManifest;
  const additions = new Map<string, number>();
  let mass = manifest.payloadMassKilograms;
  let cost = manifest.costMillionDollars;
  let unavailable = false;
  const rows: (string | number)[][] = [];
  for (const { componentId, count } of type.components) {
    const amount = (parts: Snapshot["stockpile"]["components"]) =>
      parts.find((part) => part.componentId === componentId)?.count ?? 0;
    const reserved = snapshot.constructions
      .slice(0, before)
      .reduce(
        (sum, job) =>
          job.componentsTaken
            ? sum
            : sum +
              amount(findStructureType(job.structureTypeId)?.components ?? []),
        0,
      );
    const needed = count + reserved;
    const stock = amount(snapshot.stockpile.components);
    const aboard = amount(snapshot.lander.cargo);
    const items = catalogue.launch.items.filter(
      (item) =>
        item.brings.kind === "component" &&
        item.brings.componentId === componentId,
    );
    const ordered = manifest.items.reduce(
      (sum, line) =>
        items.some((item) => item.id === line.itemId) ? sum + line.count : sum,
      0,
    );
    const missing = Math.max(0, needed - stock - aboard - ordered);
    if (missing) {
      const item = items.find((candidate) =>
        isOnSale(candidate, snapshot.unlockedDesignIds),
      );
      if (item) {
        additions.set(item.id, missing);
        mass += missing * item.massKilograms;
        cost += missing * item.priceMillionDollars;
      } else unavailable = true;
    }
    rows.push([
      componentLabel(componentId),
      needed,
      stock,
      aboard,
      ordered,
      missing,
    ]);
  }
  if (additions.size && !manifest.costMillionDollars)
    cost += manifest.feeMillionDollars;
  const limit = catalogue.launch.payloadMassLimitKilograms;
  const funds = manifest.funds?.totalMillionDollars;
  let reason = "";
  if (unavailable) reason = "Some missing parts are unavailable for import.";
  else if (!additions.size)
    reason = type.massDriver
      ? "All foundation parts covered."
      : "All parts covered.";
  else if (manifest.locked) reason = "Manifest locked until landing.";
  else if (mass > limit)
    reason = `Over the payload limit by ${mass - limit} kg.`;
  else if (funds !== undefined && cost > funds)
    reason = `Short of funding by ${formatMillionDollars(cost - funds)}.`;
  const items = new Map(
    manifest.items.map((line) => [line.itemId, line.count]),
  );
  for (const [id, count] of additions)
    items.set(id, (items.get(id) ?? 0) + count);
  return {
    rows,
    reason,
    mass,
    cost,
    items: Array.from(items, ([itemId, count]) => ({ itemId, count })),
  };
}

export function createConstructionImports(
  submit: (items: readonly ManifestLine[]) => void,
) {
  const element = document.createElement("details");
  element.className = "construction-imports";
  const summary = document.createElement("summary");
  summary.textContent = "Import for construction";
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Structure to supply");
  const help = document.createElement("div");
  help.hidden = true;
  const purpose = document.createElement("strong");
  purpose.textContent = massDriverPurpose;
  const steps = document.createElement("ol");
  const foundation = document.createElement("li");
  const placement = document.createElement("li");
  const sections = document.createElement("li");
  steps.append(foundation, placement, sections);
  help.append(purpose, steps);
  const table = document.createElement("table");
  const header = table.createTHead().insertRow();
  for (const name of [
    "Component",
    "Required",
    "Stock",
    "Aboard",
    "Ordered",
    "Add",
  ]) {
    const heading = document.createElement("th");
    heading.textContent = name;
    header.append(heading);
  }
  const body = table.createTBody();
  const note = document.createElement("p");
  note.setAttribute("role", "status");
  const add = document.createElement("button");
  add.type = "button";
  add.className = "screen__button screen__button--primary";
  add.textContent = "Add missing components";
  element.append(summary, select, help, table, note, add);

  let latest: Snapshot | undefined;
  let optionsKey = "";
  let preview = "";
  let order: readonly ManifestLine[] = [];
  const render = () => {
    if (!latest || !element.open) return;
    const snapshot = latest;
    const jobs = snapshot.constructions;
    const choices = jobs.flatMap((job, index) => {
      const type = findStructureType(job.structureTypeId);
      return job.waiting?.reason === "missing-components" && type
        ? [
            {
              value: "job-" + job.id,
              label: type.label,
              type,
              before: index,
            },
          ]
        : [];
    });
    const unlocked = snapshot.unlockedDesignIds;
    for (const type of catalogue.structureTypes) {
      if (
        !isPlannedAsItself(type) ||
        !hasDesignsFor(type, unlocked) ||
        !type.components.length
      )
        continue;
      const actual =
        type.id === SOLAR_ARRAY_ID
          ? nextSolarArray(snapshot, snapshot.launchManifest.items)
          : type;
      if (actual)
        choices.push({
          value: type.id,
          label: type.label,
          type: actual,
          before: jobs.length,
        });
    }
    const key = JSON.stringify(
      choices.map(({ value, label, before }) => [value, label, before]),
    );
    if (key !== optionsKey) {
      optionsKey = key;
      const previous = select.value;
      select.replaceChildren(new Option("Choose a structure…", ""));
      const planned = document.createElement("optgroup");
      planned.label = "Waiting for components";
      const fresh = document.createElement("optgroup");
      fresh.label = "One new structure";
      // Sort the menu only. Plan numbers and claims on stock follow Work order.
      choices.sort((a, b) => a.label.localeCompare(b.label, "en"));
      for (const { before, label, value } of choices) {
        if (before === jobs.length) fresh.append(new Option(label, value));
        else planned.append(new Option(`Plan ${before + 1} · ${label}`, value));
      }
      if (planned.childElementCount) select.append(planned);
      select.append(fresh);
      select.value = choices.some((c) => c.value === previous) ? previous : "";
    }
    const choice = choices.find((c) => c.value === select.value);
    table.hidden = note.hidden = add.hidden = !choice;
    const driver = choice?.type.massDriver;
    help.hidden = !driver;
    if (!choice) return;
    if (driver) {
      setText(
        foundation,
        `Ordering parts here won’t place a mass driver. The foundation needs ${formatComponents(choice.type.components)} and local regolith. Import any missing spares or make them in a Workshop.`,
      );
      setText(
        placement,
        choice.before === jobs.length
          ? "Close the manifest, choose Build → Industry → Mass driver and click the map. You can place it while waiting for spares."
          : "Your site is already on the map. The Robot will resume work when the spares arrive.",
      );
      setText(sections, massDriverSections(driver));
    }
    const plan = constructionOrder(snapshot, choice.type, choice.before);
    const next = JSON.stringify(plan.rows);
    if (next !== preview) {
      preview = next;
      body.replaceChildren();
      for (const fields of plan.rows) {
        const row = body.insertRow();
        for (const field of fields)
          row.insertCell().textContent = String(field);
      }
    }
    const totals =
      plan.reason ||
      `Launch total: ${plan.mass} kg, ${formatMillionDollars(plan.cost)}.`;
    setText(
      note,
      (choice.before
        ? "Required includes shared parts for earlier plans. "
        : "") + totals,
    );
    order = plan.items;
    add.disabled = !!plan.reason;
  };
  select.addEventListener("change", render);
  element.addEventListener("toggle", render);
  add.addEventListener("click", () => {
    add.disabled = true;
    submit(order);
  });
  return {
    element,
    update(snapshot: Snapshot) {
      latest = snapshot;
      render();
    },
    show(id: string) {
      element.open = true;
      render();
      select.value = "job-" + id;
      render();
      return select;
    },
  };
}
