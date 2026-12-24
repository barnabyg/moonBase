import { catalogue, type Export, type LaunchItem } from "../catalogue";
import {
  exportsCountedInWords,
  priceAfter,
  type ExportsSnapshot,
  type LaunchManifestSnapshot,
  type Snapshot,
} from "../simulation";
import {
  formatKilogramAmount,
  formatMillionDollars,
  listInWords,
} from "./format";
import { resourceLabel, stockLabel } from "./labels";

// What the Launch manifest carries, costs and earns, in words, for the
// Launch manifest screen and the Guide.

/** A heading on the Imports tab and the Launch items under it. */
export interface LaunchItemGroup {
  readonly id: string;
  readonly label: string;
  readonly items: readonly LaunchItem[];
}

/**
 * How many items can be listed before the Imports tab offers a box to find
 * one: a Campaign starts with fewer, which a look down the groups will do for.
 */
const ITEMS_LISTED_WITHOUT_A_BOX = 30;

/** Whether a list this long needs a box to find an item in it. */
export function offersItemFilter(itemsListed: number): boolean {
  return itemsListed > ITEMS_LISTED_WITHOUT_A_BOX;
}

/** Whether an item is what the base keeps on buying, not part of a Structure. */
function isSupply(item: LaunchItem): boolean {
  const { brings } = item;
  return (
    brings.kind === "food" ||
    brings.kind === "crop-kit" ||
    brings.kind === "nutrients" ||
    brings.kind === "food-store" ||
    brings.kind === "life-support" ||
    (brings.kind === "component" &&
      brings.componentId === catalogue.maintenance.spareComponentId)
  );
}

/** Shared components such as airlocks stay with their original Design. */
function isScienceEquipment({ brings }: LaunchItem): boolean {
  if (brings.kind !== "component") return false;
  const uses = catalogue.structureTypes.filter((structure) =>
    structure.components.some(
      (part) => part.componentId === brings.componentId,
    ),
  );
  return (
    uses.length > 0 &&
    uses.every((structure) => structure.listGroup === "science")
  );
}

/** Keep catalogue order within each import category. */
export function groupLaunchItems(
  items: readonly LaunchItem[],
): LaunchItemGroup[] {
  const categoryOf = (item: LaunchItem): string | undefined => {
    if (isSupply(item)) return "supplies";
    if (
      item.id === "whipple-cabinet" ||
      item.id === "large-whipple-cabinet" ||
      item.designId === "prefabricated-solar-arrays"
    )
      return "power";
    if (isScienceEquipment(item)) return "science";
    return catalogue.designs.find((design) => design.id === item.designId)
      ?.category;
  };
  const categories = new Map(items.map((item) => [item, categoryOf(item)]));
  return [
    { id: "supplies", label: "Supplies" },
    ...catalogue.designCategories,
    { id: "science", label: "Science" },
  ]
    .map(({ id, label }) => ({
      id,
      label,
      items: items.filter((item) => categories.get(item) === id),
    }))
    .filter((group) => group.items.length > 0);
}

/**
 * Whether what the player typed to find an item matches the words said about
 * it: every word typed has to be there, in any order and any case, even as
 * part of a longer word. With nothing typed, everything matches.
 */
export function matchesItemFilter(typed: string, about: string): boolean {
  const text = about.toLowerCase();
  return typed
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/**
 * Says how many of the items listed are shown, for example "Showing 5 of 61
 * items", or "61 items" with none filtered out.
 */
export function formatItemsShown(shown: number, listed: number): string {
  if (shown === 0) return "No items match";
  return shown === listed
    ? `${listed} items`
    : `Showing ${shown} of ${listed} items`;
}

/** Current reserves and the order are kept separate until the Lander lands. */
export function formatFoodForecast(
  food: Snapshot["food"],
  residents: number,
): string {
  const kg = formatKilogramAmount;
  const stock = `Food now: ${kg(food.kilograms)} of ${food.capacityKilograms} kg. ${food.landingCapacityKilograms} kg capacity on landing.`;
  const nextPack = catalogue.launch.items.find(
    (item) => item.brings.kind === "food",
  )?.brings;
  const warning =
    food.overflowKilograms > 0
      ? ` ${kg(food.overflowKilograms)} kg would be lost. Add a Food store or remove food.`
      : nextPack?.kind === "food" &&
          food.landingCapacityKilograms - food.landingKilograms <
            nextPack.kilograms
        ? " Add a Food store before ordering another pack to avoid overflow."
        : "";
  if (!Number.isSafeInteger(residents) || residents < 0)
    return stock + " Enter a whole number of residents from zero up." + warning;
  if (residents === 0)
    return (
      stock +
      ` No Crew demand. ${kg(food.landingKilograms)} kg after landing. Enter a team size to plan supplies.` +
      warning
    );
  const daily = residents * catalogue.food.perResidentDayKilograms;
  const duration = (amount: number) => Math.floor((amount * 10) / daily) / 10;
  return (
    stock +
    ` At ${kg(daily)} kg per Earth Day, stock lasts ${duration(food.kilograms)} Earth Days now. ${kg(food.landingKilograms)} kg after landing lasts ${duration(food.landingKilograms)} Earth Days.` +
    warning
  );
}

/** Says a Launch item's mass and price, for example "60 kg, $4M". */
export function formatLaunchItem(item: LaunchItem): string {
  return `${item.massKilograms} kg, ${formatMillionDollars(item.priceMillionDollars)}`;
}

/** What a row on the Imports tab says the base already has of its item. */
export interface ItemHeld {
  /** How much, for example "3" or "120 kg", or "None". */
  readonly held: string;
  /** Whether it has none, so that what it does have stands out on a long list. */
  readonly none: boolean;
  /**
   * How much more is aboard the Lander or on its way, for example "2 on the
   * way"; undefined if there is none, as ordering it twice is the same mistake.
   */
  readonly coming: string | undefined;
}

/**
 * Says what the base already has of a Launch item: what it brings, as Components in
 * the stockpile, a life support stock, Robots or Rovers, and apart from that what is
 * on a Lander that has left Earth or is still waiting to be unloaded. What is
 * only on a manifest that can still change isn't counted.
 */
export function describeItemHeld(
  item: LaunchItem,
  snapshot: Pick<
    Snapshot,
    | "food"
    | "stockpile"
    | "lifeSupport"
    | "robots"
    | "rovers"
    | "lander"
    | "launchManifest"
  >,
): ItemHeld {
  const { brings } = item;
  const lines = snapshot.launchManifest.locked
    ? snapshot.launchManifest.items
    : [];
  const onItsWay = lines.find((line) => line.itemId === item.id)?.count ?? 0;
  if (brings.kind === "life-support" || brings.kind === "food") {
    const kilograms =
      brings.kind === "food"
        ? snapshot.food.kilograms
        : (snapshot.lifeSupport.find(
            (stock) => stock.stockId === brings.stockId,
          )?.kilograms ?? 0);
    return {
      held: kilograms > 0 ? `${formatKilogramAmount(kilograms)} kg` : "None",
      none: kilograms <= 0,
      coming:
        onItsWay > 0
          ? `${formatKilogramAmount(onItsWay * brings.kilograms)} kg on the way`
          : undefined,
    };
  }
  const count =
    brings.kind === "crop-kit"
      ? snapshot.food.kits
      : brings.kind === "nutrients"
        ? snapshot.food.nutrients
        : brings.kind === "food-store"
          ? snapshot.food.stores
          : brings.kind === "robot"
            ? snapshot.robots.length
            : brings.kind === "rover"
              ? snapshot.rovers.length
              : (snapshot.stockpile.components.find(
                  (stock) => stock.componentId === brings.componentId,
                )?.count ?? 0);
  const aboard =
    brings.kind === "component"
      ? (snapshot.lander.cargo.find(
          (line) => line.componentId === brings.componentId,
        )?.count ?? 0)
      : 0;
  const coming = onItsWay + aboard;
  return {
    held: count > 0 ? String(count) : "None",
    none: count === 0,
    coming: coming > 0 ? `${coming} on the way` : undefined,
  };
}

/**
 * Says the manifest's Payload Mass against the Launch's limit, for example
 * "Payload Mass: 230 of 2000 kg".
 */
export function formatPayloadMass(manifest: LaunchManifestSnapshot): string {
  return `Payload Mass: ${manifest.payloadMassKilograms} of ${catalogue.launch.payloadMassLimitKilograms} kg`;
}

/**
 * Says what the manifest costs against what it can be paid with: the
 * Funding balance, and what any Exports aboard the Lander and to load will
 * sell for before it is paid for, for example "Cost: $230M of $400M
 * Funding, including the $150M Launch fee" or "Cost: $161M of $150M
 * Funding and $45M from the Exports to load, including the $150M Launch
 * fee". An empty manifest costs nothing, so the fee is left out until it
 * has an item. If it costs more, as once the Exports to load have been
 * lowered, it says the Lander can't leave with it. Once it is locked, it
 * has been paid for.
 */
export function formatLaunchCost(manifest: LaunchManifestSnapshot): string {
  const { funds } = manifest;
  if (funds === undefined) {
    return `Cost: ${formatMillionDollars(manifest.costMillionDollars)}, paid as the Lander left Earth`;
  }
  const funding = `${formatMillionDollars(funds.fundingMillionDollars)} Funding${
    funds.exportsCounted === "none"
      ? ""
      : ` and ${formatMillionDollars(funds.exportsMillionDollars)} from the Exports ${exportsCountedInWords(funds.exportsCounted)}`
  }`;
  if (manifest.costMillionDollars === 0) {
    return `Cost: nothing of ${funding}, while the manifest is empty`;
  }
  const over = funds.overFunding
    ? ". The Lander can't leave with it until it costs no more."
    : "";
  return `Cost: ${formatMillionDollars(manifest.costMillionDollars)} of ${funding}, including the ${formatMillionDollars(manifest.feeMillionDollars)} Launch fee${over}`;
}

/**
 * Warns of what the manifest brings that the base has no room for, for example
 * "Water: 100 kg on the manifest, room for 50 kg. What doesn't fit is lost on
 * landing."; undefined with room for it all.
 */
export function formatLaunchStorage(
  manifest: LaunchManifestSnapshot,
): string | undefined {
  if (manifest.overLimits.length === 0) return undefined;
  const lines = manifest.overLimits.map(
    (over) =>
      `${stockLabel(over.stockId)}: ${formatKilogramAmount(over.kilograms)} kg on the manifest, room for ${formatKilogramAmount(over.spaceKilograms)} kg.`,
  );
  return `${lines.join(" ")} What doesn't fit is lost on landing.`;
}

/**
 * Says an Export's price, for example "$1.5M a kg", or for one whose price
 * falls as more is sold, what the next kilogram would sell for, after those
 * sold, aboard and to load, for example "$1M a kg next".
 */
export function formatExportPrice(
  sold: Export,
  exports: ExportsSnapshot,
): string {
  if (sold.priceFalls === undefined) {
    return `${formatPrice(sold.priceMillionDollarsPerKilogram)} a kg`;
  }
  const before = [...exports.sold, ...exports.aboard, ...exports.toLoad]
    .filter((line) => line.resourceId === sold.resourceId)
    .reduce((total, line) => total + line.kilograms, 0);
  return `${formatPrice(priceAfter(sold, before))} a kg next`;
}

/**
 * Says how an Export's price falls as more is sold, for example "Samples sell
 * for less as more are sold: $4.25M a kg for the first 40 kg, $4M for the
 * next 40 kg, $3.75M for the next 40 kg and $3.5M from 120 kg on.", or
 * nothing for one at a fixed price.
 */
export function describePriceFalls(sold: Export): string | undefined {
  const { priceFalls } = sold;
  if (priceFalls === undefined) return undefined;
  const { everyKilograms, thenMillionDollarsPerKilogram: then } = priceFalls;
  const step = `${formatKilogramAmount(everyKilograms)} kg`;
  const prices = [
    `${formatPrice(sold.priceMillionDollarsPerKilogram)} a kg for the first ${step}`,
    ...then
      .slice(0, -1)
      .map((price) => `${formatPrice(price)} for the next ${step}`),
    ...then
      .slice(-1)
      .map(
        (price) =>
          `${formatPrice(price)} from ${formatKilogramAmount(everyKilograms * then.length)} kg on`,
      ),
  ];
  return `${resourceLabel(sold.resourceId)} sell for less as more are sold: ${listInWords(prices)}.`;
}

/** A price in millions of dollars to two decimal places, for example "$4.25M". */
function formatPrice(millionDollars: number): string {
  return `$${Math.round(millionDollars * 100) / 100}M`;
}

/**
 * Says the mass of the Exports aboard the Lander and to load against its
 * Return Mass, for example "Return Mass: 40 of 100 kg", with the propellant it
 * will burn if it is to burn any.
 */
export function formatReturnMass(exports: ExportsSnapshot): string {
  const aboard = exports.aboard.reduce(
    (total, line) => total + line.kilograms,
    0,
  );
  const burning =
    exports.propellantToBurnKilograms > 0
      ? `, burning ${formatKilogramAmount(exports.propellantToBurnKilograms)} kg of propellant`
      : "";
  return `Return Mass: ${formatKilogramAmount(exports.massKilograms + aboard + (exports.passengerKilograms ?? 0))} of ${formatKilogramAmount(exports.returnMassKilograms)} kg${burning}`;
}

/**
 * Says what the Exports to load will sell for, for example "Value: $60M,
 * sold when the Lander reaches Earth".
 */
export function formatExportsValue(exports: ExportsSnapshot): string {
  return exports.toLoad.length === 0
    ? "Value: nothing, while there are no Exports to load"
    : `Value: ${formatMillionDollars(exports.valueMillionDollars)}, sold when the Lander reaches Earth`;
}
