import { readFood } from "./food";
import { catalogue, type LaunchItem } from "../catalogue";
import { deliverRobots } from "./arrival";
import { deliverRovers } from "./rovers";
import type { GameEvent } from "./events";
import type { CampaignState } from "./campaign";
import { valueAboard, valueToLoad, valueToSell } from "./exports";
import { isOnSale } from "./solar-arrays";
import { addCounts, addToStock } from "./stockpile";
import { addWithinLimit, spaceKilograms } from "./storage-limits";
import { designLabel, isDesignUnlocked } from "./tech-tree";

/** How many of a Launch item the manifest asks for. */
export interface ManifestLine {
  readonly itemId: string;
  readonly count: number;
}

/** What the next Launch is to bring from Earth, and what that comes to. */
export interface LaunchManifestSnapshot {
  /** In catalogue order, each item once, with a count from 1 up. */
  readonly items: readonly ManifestLine[];
  /** The mass of everything on it, against the Launch's Payload Mass limit. */
  readonly payloadMassKilograms: number;
  /**
   * The Launch fee plus the price of everything on it, against the Funding
   * balance. Nothing while it is empty.
   */
  readonly costMillionDollars: number;
  /**
   * The Launch fee in that cost: the one it was paid with once it is
   * locked, and the one in force otherwise, even while it is empty.
   */
  readonly feeMillionDollars: number;
  /**
   * Whether it is locked: from the Lander leaving Earth with it, paid for,
   * until it lands.
   */
  readonly locked: boolean;
  /** What it can be paid with, until it is locked, paid for. */
  readonly funds: ManifestFunds | undefined;
  /**
   * The life support stocks it would take over their limits if it landed now,
   * in catalogue order. A warning, not a refusal: what doesn't fit is lost.
   */
  readonly overLimits: readonly ManifestOverLimit[];
}

/** How much a manifest brings of a life support stock that won't all fit. */
export interface ManifestOverLimit {
  readonly stockId: string;
  /** How much of it the manifest brings. */
  readonly kilograms: number;
  /** How much more of it the base can hold as things stand. */
  readonly spaceKilograms: number;
}

/** What a landing brought of a life support stock and couldn't keep. */
export interface LostOnLanding {
  readonly stockId: string;
  readonly kilograms: number;
}

/**
 * What the Launch manifest can be paid with as the Lander leaves Earth: the
 * Funding balance, and what the Exports aboard and to load will sell for as
 * it reaches Earth, before the manifest is paid for.
 */
export interface ManifestFunds {
  readonly fundingMillionDollars: number;
  /** What the Exports aboard and to load will sell for. */
  readonly exportsMillionDollars: number;
  /** Which Exports that counts: none, or those aboard, to load, or both. */
  readonly exportsCounted: ExportsCounted;
  /** The Funding balance and what the Exports will sell for together. */
  readonly totalMillionDollars: number;
  /**
   * Whether the manifest costs more than that, as once the Exports to load
   * have been lowered, so that the Lander can't leave with it.
   */
  readonly overFunding: boolean;
}

export type ExportsCounted =
  "none" | "aboard" | "to-load" | "aboard-and-to-load";

export type ManifestRefusal =
  | "crew-risk"
  | "vault-required"
  | "unknown-item"
  /** A better item has replaced it since its Design was unlocked. */
  | "no-longer-made"
  /** The Design the item belongs to isn't unlocked. */
  | "design-locked"
  | "invalid-count"
  | "rover-limit"
  | "over-payload-mass"
  | "over-funding"
  | "manifest-locked"
  | "campaign-ended";

export type ManifestResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: ManifestRefusal;
      /** The reason in words the player can read. */
      readonly message: string;
    };

/**
 * Makes the manifest the Launch manifest, if a Launch can carry all of it
 * and the Funding balance can pay for it, counting what any Exports aboard
 * the Lander will sell for, as they are sold before it is paid for;
 * otherwise leaves the manifest as it was and says which limit it would go
 * over. An item whose Design isn't unlocked is refused, whatever its count;
 * Components already in stock or on the way are not affected. Once the
 * Lander has left Earth with the manifest, it is locked until the Lander
 * lands.
 */
export function setLaunchManifest(
  state: CampaignState,
  manifest: readonly ManifestLine[],
): ManifestResult {
  if (isLocked(state)) {
    return refuse(
      "manifest-locked",
      "The manifest is locked: the Lander has left Earth with it. A new one starts once it has landed.",
    );
  }
  const lines: { itemId: string; count: number }[] = [];
  for (const { itemId, count } of manifest) {
    const item = findLaunchItem(itemId);
    if (item === undefined) {
      return refuse(
        "unknown-item",
        `A Launch can't bring anything called "${itemId}".`,
      );
    }
    if (!isDesignUnlocked(state, item.designId)) {
      return refuse(
        "design-locked",
        `${launchItemLabel(item)} needs the ${designLabel(item.designId)} Design unlocked first.`,
      );
    }
    if (!Number.isSafeInteger(count) || count < 0) {
      return refuse(
        "invalid-count",
        "How many of an item a Launch brings must be a whole number from 0 up.",
      );
    }
    const missing = (item.alsoNeedsDesignIds ?? []).find(
      (id) => !isDesignUnlocked(state, id),
    );
    if (missing !== undefined) {
      return refuse(
        "design-locked",
        `${launchItemLabel(item)} needs the ${designLabel(missing)} Design unlocked first.`,
      );
    }
    if (
      (item.brings.kind === "food" ||
        item.brings.kind === "food-store" ||
        item.brings.kind === "crop-kit" ||
        item.brings.kind === "nutrients") &&
      !readFood(state).available
    ) {
      return refuse(
        "vault-required",
        "Commission a Large-scale Crew Habitat before ordering food, stores or growing supplies.",
      );
    }
    // What is on it already leaves in the next game-minute (see dropRetiredItems).
    const already =
      state.launchManifest.find((line) => line.itemId === itemId)?.count ?? 0;
    if (count > already && !isOnSale(item, state.unlockedDesignIds)) {
      return refuse(
        "no-longer-made",
        `${launchItemLabel(item)} is no longer made: a better one has replaced it on the Launch manifest.`,
      );
    }
    const line = lines.find((other) => other.itemId === itemId);
    if (line === undefined) lines.push({ itemId, count });
    else line.count += count;
    // Count duplicate lines together. Older orders above the limit can stay
    // on the manifest or be reduced, including while editing other Imports.
    if (item.brings.kind === "rover") {
      const ordered = line?.count ?? count;
      if (
        ordered > already &&
        state.rovers.length + ordered > catalogue.rover.fleetLimit
      ) {
        return refuse(
          "rover-limit",
          "The fleet limit is " +
            String(catalogue.rover.fleetLimit) +
            " Rovers, including the starting Rover and any on order.",
        );
      }
    }
  }
  const items = catalogue.launch.items.flatMap(
    (item) =>
      lines.find((line) => line.itemId === item.id && line.count > 0) ?? [],
  );
  const { payloadMassKilograms, costMillionDollars } = totals(
    state,
    items,
    catalogue.launch.feeMillionDollars,
  );
  const limit = catalogue.launch.payloadMassLimitKilograms;
  if (payloadMassKilograms > limit) {
    return refuse(
      "over-payload-mass",
      `That would bring the manifest's Payload Mass to ${payloadMassKilograms} kg, over the Launch's limit of ${limit} kg.`,
    );
  }
  const funds = readManifestFunds(state, costMillionDollars);
  if (funds.overFunding) {
    return refuse(
      "over-funding",
      `That would bring the manifest's cost to ${millionDollars(costMillionDollars)}, more than ${fundsInWords(funds)}.`,
    );
  }
  state.launchManifest = items;
  return { ok: true };
}

export function readLaunchManifest(
  state: CampaignState,
): LaunchManifestSnapshot {
  const feeMillionDollars =
    state.launchFeePaidMillionDollars ?? catalogue.launch.feeMillionDollars;
  const { payloadMassKilograms, costMillionDollars } = totals(
    state,
    state.launchManifest,
    feeMillionDollars,
  );
  const locked = isLocked(state);
  return {
    items: state.launchManifest.map((line) => ({ ...line })),
    payloadMassKilograms,
    costMillionDollars,
    feeMillionDollars,
    locked,
    funds: locked ? undefined : readManifestFunds(state, costMillionDollars),
    overLimits: readOverLimits(state),
  };
}

function readOverLimits(state: CampaignState): ManifestOverLimit[] {
  const limits = catalogue.lifeSupportStocks.flatMap((stock) => {
    const kilograms = state.launchManifest.reduce((sum, { itemId, count }) => {
      const brings = findLaunchItem(itemId)?.brings;
      return brings?.kind === "life-support" && brings.stockId === stock.id
        ? sum + brings.kilograms * count
        : sum;
    }, 0);
    const space = spaceKilograms(state, {
      kind: "life-support",
      stockId: stock.id,
    });
    return kilograms > space
      ? [{ stockId: stock.id, kilograms, spaceKilograms: space }]
      : [];
  });
  const food = readFood(state);
  if (food.overflowKilograms > 0)
    limits.push({
      stockId: "food",
      kilograms: food.incomingKilograms,
      spaceKilograms: food.incomingKilograms - food.overflowKilograms,
    });
  return limits;
}

/**
 * Pays for the Launch manifest as the Lander leaves Earth with it, which
 * locks it, and returns what it cost: nothing if it is empty. The fee it
 * was paid with stays with it until it lands. Running out of Funding never
 * ends the Campaign.
 */
export function payForLaunch(state: CampaignState): number {
  const fee = catalogue.launch.feeMillionDollars;
  const { costMillionDollars } = totals(state, state.launchManifest, fee);
  state.fundingMillionDollars -= costMillionDollars;
  state.launchFeePaidMillionDollars = fee;
  return costMillionDollars;
}

/**
 * Unloads everything on the Launch manifest as the Lander lands: oxygen and
 * water join the life support stocks, as far as their limits, what doesn't fit
 * being lost, Components join the base's stock at the stockpile beside the
 * landing site, or, on a landing pad, stay aboard for the Robot to carry there,
 * and Robots climb down from it and Rovers are set down beside it, wherever it
 * has landed. A new, empty manifest
 * starts, and what was delivered, and what was lost of it, is returned.
 */
export function deliverLaunch(
  state: CampaignState,
  onLandingPad: boolean,
): { delivered: ManifestLine[]; lost: LostOnLanding[] } {
  const delivered = state.launchManifest;
  const lost = new Map<string, number>();
  const food = readFood(state);
  if (food.incomingKilograms > 0 || food.incomingStores > 0) {
    state.food = {
      ...state.food,
      kilograms: food.landingKilograms,
      stores: food.stores + food.incomingStores,
    };
    if (food.overflowKilograms > 0) lost.set("food", food.overflowKilograms);
  }
  for (const { itemId, count } of delivered) {
    const brings = findLaunchItem(itemId)?.brings;
    if (brings?.kind === "component") {
      const components = [{ componentId: brings.componentId, count }];
      if (onLandingPad) addCounts(state.lander.cargo, components);
      else addToStock(state, components);
    } else if (brings?.kind === "life-support") {
      const kilograms = brings.kilograms * count;
      const kept = addWithinLimit(
        state,
        { kind: "life-support", stockId: brings.stockId },
        kilograms,
      );
      if (kept < kilograms) {
        lost.set(
          brings.stockId,
          (lost.get(brings.stockId) ?? 0) + kilograms - kept,
        );
      }
    } else if (brings?.kind === "crop-kit" || brings?.kind === "nutrients") {
      const key = brings.kind === "crop-kit" ? "kits" : "nutrients";
      state.food ??= { kilograms: 0, stores: 0 };
      state.food[key] = (state.food[key] ?? 0) + count;
    } else if (brings?.kind === "robot") {
      deliverRobots(state, count);
    } else if (brings?.kind === "rover") {
      deliverRovers(state, count);
    }
  }
  state.launchManifest = [];
  state.launchFeePaidMillionDollars = undefined;
  return {
    delivered,
    lost: [...lost].map(([stockId, kilograms]) => ({ stockId, kilograms })),
  };
}

/**
 * What a manifest of the cost given can be paid with as the Lander leaves
 * Earth, and whether it costs more. The Lander can't leave with one that
 * does, so it is always paid for: once the Lander is sent, the Exports to
 * load can't change and go aboard before anything can use them up, and
 * until it leaves Earth the Funding only rises, the fee only falls and the
 * manifest is checked again at every change.
 */
export function readManifestFunds(
  state: CampaignState,
  costMillionDollars: number,
): ManifestFunds {
  const aboard = valueAboard(state);
  const toLoad = valueToLoad(state);
  // Just as the sale will raise the Funding, so that a manifest within it
  // never leaves the Funding below none once it is paid for.
  const exportsMillionDollars = valueToSell(state);
  const totalMillionDollars =
    state.fundingMillionDollars + exportsMillionDollars;
  return {
    fundingMillionDollars: state.fundingMillionDollars,
    exportsMillionDollars,
    exportsCounted:
      aboard === 0
        ? toLoad === 0
          ? "none"
          : "to-load"
        : toLoad === 0
          ? "aboard"
          : "aboard-and-to-load",
    totalMillionDollars,
    overFunding: costMillionDollars > totalMillionDollars,
  };
}

/**
 * What a manifest can be paid with, as a refusal gives it, for example
 * "the Funding balance of $150M and the $45M the Exports to load will sell
 * for".
 */
export function fundsInWords(funds: ManifestFunds): string {
  const funding = `the Funding balance of ${millionDollars(funds.fundingMillionDollars)}`;
  return funds.exportsCounted === "none"
    ? `${funding}, with no Exports aboard or to load to sell first`
    : `${funding} and the ${millionDollars(funds.exportsMillionDollars)} the Exports ${exportsCountedInWords(funds.exportsCounted)} will sell for`;
}

/** Which Exports a manifest's funds count, in words: "aboard", "to load" or "aboard and to load". */
export function exportsCountedInWords(
  counted: Exclude<ExportsCounted, "none">,
): string {
  return {
    aboard: "aboard",
    "to-load": "to load",
    "aboard-and-to-load": "aboard and to load",
  }[counted];
}

/** Whether the Lander has left Earth with the manifest and not yet landed. */
/**
 * Takes off a manifest not yet paid for whatever a Design has since replaced,
 * as a Launch only buys what is made now, and says so. Once the Lander has left
 * Earth with one, it has been paid for and comes as it is.
 */
export function dropRetiredItems(state: CampaignState): GameEvent[] {
  if (isLocked(state)) return [];
  const retired = state.launchManifest.filter((line) => {
    const item = findLaunchItem(line.itemId);
    return (
      item?.retiredByDesignIds !== undefined &&
      !isOnSale(item, state.unlockedDesignIds)
    );
  });
  if (retired.length === 0) return [];
  state.launchManifest = state.launchManifest.filter(
    (line) => !retired.includes(line),
  );
  return [
    {
      kind: "launch-items-retired",
      atMinute: state.elapsedMinutes,
      itemIds: retired.map((line) => line.itemId),
    },
  ];
}

function isLocked(state: CampaignState): boolean {
  return state.lander.trip?.leg === "travelling-to-moon";
}

/** Locked manifests have already been paid at Earth departure. */
export function committedFunding(state: CampaignState) {
  return isLocked(state)
    ? 0
    : totals(state, state.launchManifest, catalogue.launch.feeMillionDollars)
        .costMillionDollars;
}

function totals(
  state: CampaignState,
  items: readonly ManifestLine[],
  feeMillionDollars: number,
): {
  payloadMassKilograms: number;
  costMillionDollars: number;
} {
  const passengers = state.crew?.bookings.length ?? 0;
  let payloadMassKilograms = passengers * catalogue.crew.inboundKilograms;
  let price = passengers * catalogue.crew.recruitmentMillionDollars;
  for (const { itemId, count } of items) {
    const item = findLaunchItem(itemId);
    payloadMassKilograms += (item?.massKilograms ?? 0) * count;
    price += (item?.priceMillionDollars ?? 0) * count;
  }
  return {
    payloadMassKilograms,
    costMillionDollars:
      items.length === 0 && passengers === 0 ? 0 : feeMillionDollars + price,
  };
}

/** An amount of money as a refusal gives it, for example "$12.5M", to the nearest $0.1M. */
export function millionDollars(value: number): string {
  return `$${Math.round(value * 10) / 10}M`;
}

/** Names something a Launch can bring, for example "Solar panel", "Oxygen, 25 kg" or "Robot". */
export function launchItemLabel(item: LaunchItem): string {
  const { brings } = item;
  if (brings.kind === "food") return `Packaged food, ${brings.kilograms} kg`;
  if (brings.kind === "crop-kit") return "Cultivation kit";
  if (brings.kind === "nutrients") return "Nutrients";
  if (brings.kind === "food-store") return "Food store";
  if (brings.kind === "robot") return "Robot";
  if (brings.kind === "rover") return catalogue.rover.label;
  if (brings.kind === "component") {
    return (
      catalogue.componentTypes.find((type) => type.id === brings.componentId)
        ?.label ?? brings.componentId
    );
  }
  const stock =
    catalogue.lifeSupportStocks.find((entry) => entry.id === brings.stockId)
      ?.label ?? brings.stockId;
  return `${stock}, ${brings.kilograms} kg`;
}

function findLaunchItem(id: string): LaunchItem | undefined {
  return catalogue.launch.items.find((item) => item.id === id);
}

function refuse(reason: ManifestRefusal, message: string): ManifestResult {
  return { ok: false, reason, message };
}
