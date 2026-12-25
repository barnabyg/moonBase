import { assembly } from "../catalogue/resources";
import { createConstructionImports } from "./construction-imports";
import { createCrewManifest, type CrewChoices } from "./crew-manifest";
import { catalogue, type LaunchItem } from "../catalogue";
import {
  isOnSale,
  launchItemLabel,
  type Campaign,
  type ExportLine,
  type GameEvent,
  type ManifestLine,
  type Snapshot,
} from "../simulation";
import { describeLaunchItemUse } from "./describe";
import { setText } from "./dom";
import {
  formatExportStock,
  formatMoment,
  formatKilogramAmount,
  formatMillionDollars,
} from "./format";
import { holdHeight } from "./hold";
import { formatExportLines, resourceLabel } from "./labels";
import {
  describeItemHeld,
  describePriceFalls,
  formatExportPrice,
  formatExportsValue,
  formatItemsShown,
  formatFoodForecast,
  formatLaunchCost,
  formatLaunchStorage,
  formatLaunchItem,
  formatPayloadMass,
  formatReturnMass,
  groupLaunchItems,
  matchesItemFilter,
  offersItemFilter,
} from "./launch-manifest-text";
import { createGauge, createScreen, createTabs } from "./screen";

export interface LaunchManifestScreen {
  open(target?: { kind: string; id: string }): void;
  update(snapshot: Snapshot): void;
}

/**
 * The Launch manifest screen, where the player chooses what the next Launch
 * brings from Earth and what the Lander carries off the Moon, on a tab
 * each. On the Imports tab, the totals against the Payload Mass limit and
 * the Funding balance stay in sight over the items, in the groups of
 * {@link groupLaunchItems}, each with what it is for, its mass and price and
 * how much the base already has and how many the manifest has. An item whose Design isn't unlocked isn't listed
 * until it is. Once the list is long, a box that stays in sight with the
 * totals finds an item by its name, what it is for or its group; only the
 * player changes what is typed in it, so it holds still as the game runs. On
 * the Exports tab, the Return Mass and what the Exports will sell
 * for stay in sight over each Export, with what is in stock, what is aboard
 * the Lander already, its price and the kilograms to load. Orbital refuelling has its own tab once unlocked.
 * The screen only sends what the player asks for to the
 * Campaign, which decides whether it is allowed and says why not. The game
 * runs on while it is open.
 */
export function createLaunchManifestScreen(
  container: HTMLElement,
  campaign: Pick<
    Campaign,
    "setLaunchManifest" | "loadExports" | "refuelTanker"
  > &
    CrewChoices,
  notify: (event: GameEvent) => void,
): LaunchManifestScreen {
  const screen = createScreen(container, {
    className: "launch-manifest",
    title: "Launch manifest",
  });
  screen.lead.textContent =
    "What the next Launch brings from Earth, and the Exports the Lander takes back to sell.";
  const manifestTabs = screen.addTabs("Launch manifest", [
    { id: "launch", label: "Imports" },
    { id: "exports", label: "Exports" },
    { id: "refuelling", label: "Orbital refuelling" },
  ]);
  const [importsTab, exportsTab, refuellingTab] = manifestTabs;
  if (!importsTab || !exportsTab || !refuellingTab) {
    throw new Error("The Launch manifest screen has no tabs");
  }

  const payloadMass = createGauge("Payload Mass");
  const cost = createGauge("Launch cost");
  const intro = document.createElement("p");
  intro.className = "launch-manifest__intro";
  // It says more, in a box, once the manifest is locked.
  intro.dataset["row"] = "Launch manifest intro";
  holdHeight(intro);
  const storageWarning = document.createElement("p");
  storageWarning.className = "launch-manifest__storage-warning";
  storageWarning.setAttribute("role", "status");
  storageWarning.setAttribute("aria-label", "Storage warning");
  storageWarning.hidden = true;
  const crew = createCrewManifest(campaign, (message) => {
    screen.refuse(message);
  });
  screen.dialog.addEventListener("close", crew.comparison.clear);
  let projected: number | undefined;
  const foodPlan = document.createElement("div");
  const residents = document.createElement("input");
  residents.type = "number";
  residents.min = "0";
  residents.value = "0";
  residents.className = "launch-manifest__kilograms";
  const label = document.createElement("label");
  label.append("Projected residents ", residents);
  const forecast = document.createElement("p");
  forecast.setAttribute("role", "status");
  forecast.setAttribute("aria-label", "Food forecast");
  foodPlan.append(label, forecast);
  const find = createItemFinder();
  const categories = groupLaunchItems(catalogue.launch.items);
  const navigation = document.createElement("div");
  navigation.className = "launch-manifest__categories";
  importsTab.panel.append(
    createSummary(payloadMass.element, cost.element, find.element, navigation),
    storageWarning,
    intro,
  );
  const tabs = createTabs(
    navigation,
    importsTab.panel,
    "imports",
    "Import categories",
    [{ id: "all", label: "All" }, ...categories],
    (id) => {
      const selected = tabs.find((entry) => entry.id === id);
      selected?.panel.append(content);
      active = id;
      showRows();
      screen.body.scrollTop = 0;
    },
  );
  const all = tabs[0];
  if (!all) throw new Error("Missing All imports tab");
  let active = all.id;
  const content = document.createElement("div");
  const crewPlan = document.createElement("div");
  crewPlan.append(crew.element);
  content.append(foodPlan, crewPlan);
  all.panel.append(content);

  /** The manifest as of the latest snapshot. */
  let manifest: readonly ManifestLine[] = [];
  const countOf = (itemId: string): number =>
    manifest.find((line) => line.itemId === itemId)?.count ?? 0;
  const submit = (asked: readonly ManifestLine[]): void => {
    crew.comparison.clear();
    const result = campaign.setLaunchManifest(asked);
    if (!result.ok && result.reason === "crew-risk")
      crew.comparison.pending(result.message, () => {
        const next = campaign.setLaunchManifest(asked, true);
        if (next.ok) manifest = asked;
        screen.refuse(next.ok ? undefined : next.message);
      });
    // At once, in case the player clicks again before the next snapshot.
    if (result.ok) manifest = asked;
    screen.refuse(result.ok ? undefined : result.message);
  };
  const change = (itemId: string, by: number): void => {
    submit([
      ...manifest.filter((line) => line.itemId !== itemId),
      { itemId, count: Math.max(countOf(itemId) + by, 0) },
    ]);
  };
  const supplies = createConstructionImports(submit);
  intro.after(supplies.element);
  screen.dialog.addEventListener("close", () => {
    supplies.element.open = false;
  });

  const groups = categories.map((group, index) => {
    const category = tabs[index + 1];
    if (!category) throw new Error("Missing import category");
    const section = document.createElement("section");
    section.className = "launch-manifest__group";
    section.setAttribute("aria-label", group.label);
    // Headed by its group, in the place of a heading of its own, so that the
    // groups take no more room than the rows need.
    const table = createTable([
      group.label,
      "Mass and price",
      "At the base",
      "Count",
      "",
    ]);
    table.table.className = "launch-manifest__items";
    section.append(table.table);
    content.append(section);
    const entries = group.items.map((item) =>
      createItemRow(item, group.label, table.body),
    );
    return { category, section, entries };
  });

  const rows = groups.flatMap((group) => group.entries);
  function createItemRow(
    item: LaunchItem,
    groupLabel: string,
    body: HTMLTableSectionElement,
  ) {
    const label = launchItemLabel(item);
    const purpose = describeLaunchItemUse(item);
    const row = document.createElement("tr");
    row.dataset["row"] = item.id;
    const name = document.createElement("th");
    name.scope = "row";
    // What it is for, under its name.
    const use = document.createElement("span");
    use.className = "launch-manifest__use";
    use.textContent = purpose;
    name.append(label, use);
    const details = document.createElement("td");
    details.className = "launch-manifest__details";
    details.textContent = formatLaunchItem(item);
    const held = document.createElement("td");
    held.className = "launch-manifest__held";
    const heldAmount = document.createElement("span");
    const coming = document.createElement("span");
    coming.className = "launch-manifest__coming";
    held.append(heldAmount, coming);
    const count = document.createElement("td");
    count.className = "launch-manifest__count";
    const actions = document.createElement("td");
    actions.className = "launch-manifest__actions";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "−";
    remove.setAttribute("aria-label", `Remove one ${label}`);
    remove.addEventListener("click", () => {
      change(item.id, -1);
    });
    const add = document.createElement("button");
    add.type = "button";
    add.textContent = "+";
    add.setAttribute("aria-label", `Add one ${label}`);
    add.addEventListener("click", () => {
      change(item.id, 1);
    });
    actions.append(remove, add);
    row.append(name, details, held, count, actions);
    body.append(row);
    const about = `${label} ${purpose} ${groupLabel}`;
    return { item, about, row, held, heldAmount, coming, count, remove, add };
  }

  /** The Designs unlocked as of the latest snapshot. */
  let unlocked: readonly string[] = [];
  let foodAvailable = false;
  /**
   * Whether an item has a row: on sale, or no longer made but still on the
   * manifest, so that the player can take it off.
   */
  const isListed = (item: LaunchItem): boolean =>
    (isOnSale(item, unlocked) &&
      (foodAvailable ||
        (item.brings.kind !== "food" &&
          item.brings.kind !== "food-store" &&
          item.brings.kind !== "crop-kit" &&
          item.brings.kind !== "nutrients"))) ||
    countOf(item.id) > 0;
  /**
   * Shows the rows of the items whose Design is unlocked and that match what
   * is typed, in the groups that have any. They keep their order throughout,
   * being only ever hidden or shown.
   */
  const showRows = (): void => {
    const listed = new Set(rows.filter(({ item }) => isListed(item)));
    const offered = offersItemFilter(listed.size);
    find.element.hidden = !offered;
    // A shorter list, from another Campaign loaded, has no box to clear it with.
    if (!offered) find.input.value = "";
    crewPlan.hidden = active !== all.id;
    foodPlan.hidden =
      !foodAvailable || (active !== all.id && active !== "supplies");
    let shown = 0;
    let total = 0;
    for (const { section, category, entries } of groups) {
      category.tab.hidden = !entries.some((entry) => listed.has(entry));
      if (category.tab.hidden && active === category.id) {
        all.tab.click();
        return;
      }
      const visible = active === all.id || active === category.id;
      const before = shown;
      for (const entry of entries) {
        const available = visible && listed.has(entry);
        if (available) total++;
        entry.row.hidden =
          !available || !matchesItemFilter(find.input.value, entry.about);
        if (!entry.row.hidden) shown++;
      }
      section.hidden = before === shown;
    }
    setText(find.shown, formatItemsShown(shown, total));
    find.clear.disabled = find.input.value === "";
  };
  find.input.addEventListener("input", () => {
    showRows();
    // What is left starts at the top, whatever had been scrolled past.
    screen.body.scrollTop = 0;
  });
  find.clear.addEventListener("click", () => {
    find.input.value = "";
    showRows();
    screen.body.scrollTop = 0;
    find.input.focus();
  });

  const returnMass = createGauge("Return Mass");
  const exportsValue = createGauge("Export value");
  const exportsIntro = document.createElement("p");
  exportsIntro.className = "launch-manifest__intro";
  const exportsTable = createTable([
    "Export",
    "In stock",
    "Aboard",
    "Price",
    "Kilograms to load",
  ]);
  const updateRefuelling = createRefuelling(refuellingTab.panel, () => {
    const result = campaign.refuelTanker();
    if (result.ok) notify(result.event);
    else screen.refuse(result.message);
  });
  exportsTab.panel.append(
    createSummary(returnMass.element, exportsValue.element),
    exportsIntro,
    exportsTable.table,
  );

  /** The Exports to load as of the latest snapshot. */
  let toLoad: readonly ExportLine[] = [];
  const kilogramsOf = (resourceId: string): number =>
    toLoad.find((line) => line.resourceId === resourceId)?.kilograms ?? 0;
  /** Asks the Campaign to load the kilograms of an Export the player has typed. */
  const load = (resourceId: string, input: HTMLInputElement): void => {
    const asked = [
      ...toLoad.filter((line) => line.resourceId !== resourceId),
      // An emptied box asks for none.
      { resourceId, kilograms: input.value === "" ? 0 : Number(input.value) },
    ];
    const result = campaign.loadExports(asked);
    // At once, in case the player changes another before the next snapshot.
    if (result.ok) toLoad = asked;
    else input.value = formatKilogramAmount(kilogramsOf(resourceId));
    screen.refuse(result.ok ? undefined : result.message);
  };

  const exportRows = catalogue.exports.map((sold) => {
    const label = resourceLabel(sold.resourceId);
    const row = document.createElement("tr");
    const name = document.createElement("th");
    name.scope = "row";
    name.textContent = label;
    const inStock = document.createElement("td");
    inStock.className = "launch-manifest__count";
    const aboard = document.createElement("td");
    aboard.className = "launch-manifest__count";
    const price = document.createElement("td");
    price.className = "launch-manifest__details";
    // One whose price falls says how, on hovering over it.
    const falls = describePriceFalls(sold);
    if (falls !== undefined) price.title = falls;
    const amount = document.createElement("td");
    const input = document.createElement("input");
    input.type = "number";
    input.min = "0";
    const works = sold.resourceId === assembly.resourceId;
    input.step = works ? String(assembly.kilograms) : "any";
    if (works) name.textContent += ` (${assembly.kilograms} kg each)`;
    input.className = "launch-manifest__kilograms";
    input.setAttribute("aria-label", `Kilograms of ${label} to load`);
    input.addEventListener("change", () => {
      load(sold.resourceId, input);
    });
    amount.append(input);
    row.append(name, inStock, aboard, price, amount);
    exportsTable.body.append(row);
    return { sold, row, inStock, aboard, price, input };
  });

  return {
    open(target) {
      screen.open();
      if (!target) return;
      const previous = manifestTabs.find(({ panel }) => !panel.hidden);
      const filter = find.input.value;
      const previousCategory = tabs.find((entry) => entry.id === active);
      const scroll = screen.body.scrollTop;
      if (target.kind !== "export") all.tab.click();
      let focus: HTMLElement | undefined;
      if (target.kind === "construction") {
        importsTab.tab.click();
        focus = supplies.show(target.id);
      } else if (target.kind === "crew") {
        importsTab.tab.click();
        focus = crew.element.querySelector("select") ?? importsTab.tab;
      } else if (target.kind === "export") {
        exportsTab.tab.click();
        focus = exportRows.find((r) => r.sold.resourceId === target.id)?.input;
      } else {
        importsTab.tab.click();
        const entry = rows.find((r) => r.item.id === target.id);
        if (entry?.row.hidden) {
          find.input.value = "";
          showRows();
        }
        focus = entry?.add.disabled ? entry.remove : entry?.add;
      }
      focus?.focus();
      focus?.scrollIntoView({ block: "center" });
      screen.dialog.addEventListener(
        "close",
        () => {
          find.input.value = filter;
          showRows();
          if (previousCategory && !previousCategory.tab.hidden)
            previousCategory.tab.click();
          if (previous && !previous.tab.hidden) previous.tab.click();
          screen.body.scrollTop = scroll;
        },
        { once: true },
      );
    },
    update(snapshot) {
      setText(
        screen.figure,
        `${formatMillionDollars(snapshot.fundingMillionDollars)} Funding`,
      );
      manifest = snapshot.launchManifest.items;
      supplies.update(snapshot);
      const { locked } = snapshot.launchManifest;
      setText(
        intro,
        locked
          ? "Locked: the Lander has left Earth with this manifest, paid for. A new one starts once it has landed."
          : "Choose what the next Launch brings from Earth. It is paid for as the Lander leaves Earth.",
      );
      intro.classList.toggle("launch-manifest__intro--locked", locked);
      foodAvailable = snapshot.food.available;
      crew.update(snapshot);
      const population =
        snapshot.crew.residents.length +
        snapshot.crew.bookings.length -
        snapshot.crew.returnIds.length;
      if (population !== projected) {
        projected = population;
        residents.value = String(population);
      }

      if (foodAvailable)
        setText(
          forecast,
          formatFoodForecast(snapshot.food, residents.valueAsNumber),
        );
      unlocked = snapshot.unlockedDesignIds;
      showRows();
      for (const {
        item,
        row,
        held,
        heldAmount,
        coming,
        count,
        remove,
        add,
      } of rows) {
        const atBase = describeItemHeld(item, snapshot);
        setText(heldAmount, atBase.held);
        setText(coming, atBase.coming ?? "");
        held.classList.toggle("launch-manifest__held--none", atBase.none);
        const onManifest = countOf(item.id);
        setText(count, String(onManifest));
        row.classList.toggle("launch-manifest__row--chosen", onManifest > 0);
        remove.disabled = locked || onManifest === 0;
        const fleetFull =
          item.brings.kind === "rover" &&
          snapshot.rovers.length + onManifest >= catalogue.rover.fleetLimit;
        add.disabled = locked || fleetFull || !isOnSale(item, unlocked);
      }
      payloadMass.show(
        formatPayloadMass(snapshot.launchManifest),
        snapshot.launchManifest.payloadMassKilograms /
          catalogue.launch.payloadMassLimitKilograms,
      );
      // Against what it can be paid with, until it is paid for.
      const { funds } = snapshot.launchManifest;
      cost.show(
        formatLaunchCost(snapshot.launchManifest),
        funds === undefined || funds.totalMillionDollars <= 0
          ? undefined
          : snapshot.launchManifest.costMillionDollars /
              funds.totalMillionDollars,
      );

      const storage = formatLaunchStorage(snapshot.launchManifest);
      storageWarning.hidden = storage === undefined;
      setText(storageWarning, storage ?? "");

      refuellingTab.tab.hidden = !snapshot.orbitalRefuelling;
      if (snapshot.orbitalRefuelling)
        updateRefuelling(snapshot.orbitalRefuelling);
      else if (!refuellingTab.panel.hidden) importsTab.tab.click();
      toLoad = snapshot.exports.toLoad;
      const away = snapshot.lander.legEndsAtMinute !== undefined;
      // Once the Robot has loaded them, they can't change until they're aboard.
      const carried = snapshot.exportLoading?.collected === true;
      setText(exportsIntro, describeExports(snapshot));
      for (const { sold, row, inStock, aboard, price, input } of exportRows) {
        setText(price, formatExportPrice(sold, snapshot.exports));
        setText(
          inStock,
          formatExportStock(
            snapshot.bulkResources.find(
              (stock) => stock.resourceId === sold.resourceId,
            )?.kilograms ?? 0,
          ),
        );
        const kilogramsAboard =
          snapshot.exports.aboard.find(
            (line) => line.resourceId === sold.resourceId,
          )?.kilograms ?? 0;
        if (sold.resourceId === assembly.resourceId) {
          row.hidden =
            !kilogramsAboard &&
            !kilogramsOf(sold.resourceId) &&
            !snapshot.bulkResources.some(
              (r) => r.resourceId === sold.resourceId && r.kilograms > 0,
            );
        }
        setText(aboard, `${formatKilogramAmount(kilogramsAboard)} kg`);
        input.disabled = away || carried;
        row.classList.toggle(
          "launch-manifest__row--chosen",
          kilogramsOf(sold.resourceId) > 0 || kilogramsAboard > 0,
        );
        // Not while the player is typing in it.
        if (document.activeElement !== input) {
          const shown = formatKilogramAmount(kilogramsOf(sold.resourceId));
          if (input.value !== shown) input.value = shown;
        }
      }
      const massAboard = snapshot.exports.aboard.reduce(
        (total, line) => total + line.kilograms,
        0,
      );
      returnMass.show(
        formatReturnMass(snapshot.exports),
        (snapshot.exports.massKilograms +
          massAboard +
          (snapshot.exports.passengerKilograms ?? 0)) /
          snapshot.exports.returnMassKilograms,
      );
      exportsValue.show(formatExportsValue(snapshot.exports), undefined);
    },
  };
}

/** The box to find an item in, what it finds, and a button to empty it. */
function createItemFinder(): {
  readonly element: HTMLElement;
  readonly input: HTMLInputElement;
  readonly shown: HTMLElement;
  readonly clear: HTMLButtonElement;
} {
  const element = document.createElement("div");
  element.className = "launch-manifest__find";
  const input = document.createElement("input");
  input.type = "search";
  input.className = "launch-manifest__find-box";
  input.placeholder = "Find an item by its name or what it is for";
  input.autocomplete = "off";
  input.setAttribute("aria-label", "Find an item");
  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "screen__button";
  clear.textContent = "Clear";
  const shown = document.createElement("p");
  shown.className = "launch-manifest__shown";
  shown.setAttribute("role", "status");
  shown.setAttribute("aria-label", "Items shown");
  element.append(input, clear, shown);
  return { element, input, shown, clear };
}

/** The figures that stay in sight at the top of a tab as its list scrolls. */
function createSummary(...gauges: readonly HTMLElement[]): HTMLElement {
  const summary = document.createElement("div");
  summary.className = "launch-manifest__summary";
  summary.append(...gauges);
  return summary;
}

/** A table with its column headings, and the body its rows go in. */
function createTable(headings: readonly string[]): {
  readonly table: HTMLTableElement;
  readonly body: HTMLTableSectionElement;
} {
  const table = document.createElement("table");
  const head = document.createElement("thead");
  const row = document.createElement("tr");
  for (const text of headings) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = text;
    row.append(cell);
  }
  head.append(row);
  const body = document.createElement("tbody");
  table.append(head, body);
  return { table, body };
}

/**
 * Says what the player can do with the Exports as things stand: choose them
 * while the Lander is landed, unless the Robot is carrying the last ones
 * chosen to it, with what is aboard it already.
 */
function describeExports(snapshot: Snapshot): string {
  const { aboard, valueAboardMillionDollars } = snapshot.exports;
  if (snapshot.lander.legEndsAtMinute !== undefined) {
    return aboard.length === 0
      ? "The Lander is away. Exports can be loaded once it has landed."
      : `The Lander is away with ${formatExportLines(aboard)} aboard, to sell for ${formatMillionDollars(valueAboardMillionDollars)} when it reaches Earth.`;
  }
  const loading = snapshot.exportLoading;
  if (loading?.collected === true) {
    return `The Robot is carrying ${formatExportLines(loading.exports)} to the Lander. More can be loaded once they're aboard.`;
  }
  const already =
    aboard.length === 0
      ? ""
      : ` It has ${formatExportLines(aboard)} aboard already, and any more go aboard with them.`;
  return snapshot.lander.landingPadId === undefined
    ? `Choose what the Lander carries off the Moon, to sell when it reaches Earth. It takes them from the base's stock as it takes off.${already}`
    : `Choose what the Lander carries off the Moon, to sell when it reaches Earth. On its landing pad, the Robot carries them from the stockpile to it.${already}`;
}

function createRefuelling(panel: HTMLElement, confirm: () => void) {
  const terms = document.createElement("p");
  const { kilograms, paymentMillionDollars } = catalogue.orbitalRefuelling;
  terms.textContent = `A visiting tanker collects ${kilograms} kg of propellant including ascent fuel for ${formatMillionDollars(paymentMillionDollars)}. The Lander can be away.`;
  const schedule = document.createElement("p");
  const stock = document.createElement("p");
  const button = document.createElement("button");
  button.className = "screen__button";
  button.textContent = "Confirm refuelling";
  button.addEventListener("click", confirm);
  panel.append(terms, schedule, stock, button);
  return (offer: NonNullable<Snapshot["orbitalRefuelling"]>) => {
    const {
      status,
      opened,
      closes,
      nextOpening,
      freeKilograms,
      reservedKilograms,
      remainingFreeKilograms,
      shortfallKilograms,
      capacityShortfallKilograms,
    } = offer;
    const label =
      status === "fulfilled"
        ? "Fulfilled"
        : status === "closed"
          ? "Closed"
          : "Open";
    setText(
      schedule,
      `${label} · ${formatMoment(opened)} to ${formatMoment(closes)}. Next offer opens ${formatMoment(nextOpening)}.`,
    );
    const forecast =
      shortfallKilograms > 0
        ? `Need ${formatKilogramAmount(shortfallKilograms)} kg more.` +
          (capacityShortfallKilograms > 0
            ? ` Add ${formatKilogramAmount(capacityShortfallKilograms)} kg of tank capacity.`
            : "")
        : `${formatKilogramAmount(remainingFreeKilograms)} kg free after sale.`;
    setText(
      stock,
      `${formatKilogramAmount(freeKilograms)} kg free · ${formatKilogramAmount(reservedKilograms)} kg reserved for the Lander. ${status === "open" ? forecast : ""}`,
    );
    button.disabled = status !== "open" || shortfallKilograms > 0;
  };
}
