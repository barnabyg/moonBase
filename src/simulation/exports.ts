import { recordResult } from "./undertakings";
import { commissioned } from "./commissioning";
import { assembly } from "../catalogue/resources";
import { catalogue, type Export } from "../catalogue";
import { addBulk, bulkInStock } from "./bulk-resources";
import type { CampaignState } from "./campaign";

/** How many kilograms of an Export the Lander is to carry, or carries. */
export interface ExportLine {
  readonly resourceId: string;
  readonly kilograms: number;
}

/** The Exports to load onto the Lander, those aboard it, and what they come to. */
export interface ExportsSnapshot {
  /**
   * What the Lander is to carry when it next takes off, in catalogue order,
   * each Export once with an amount above none, until they are aboard. They
   * stay in the base's stock until the Lander takes off from the landing
   * site, or, on a landing pad, until the Robot loads them at the stockpile
   * to carry them to it; from then on, they are what the Robot took.
   */
  readonly toLoad: readonly ExportLine[];
  /** The mass of the Exports to load, against the Lander's Return Mass. */
  readonly massKilograms: number;
  /** Exports aboard and still available to load, plus Earth-bound passengers. */
  readonly departureKilograms: number;
  readonly passengerKilograms?: number;
  /**
   * The Return Mass as things stand: what the Lander carries on what Earth
   * gives it, and more for the propellant in stock that isn't to be sold.
   */
  readonly returnMassKilograms: number;
  /** The propellant the Lander will burn as it takes off, for what is aboard and to load. */
  readonly propellantToBurnKilograms: number;
  /**
   * What the Exports to load will sell for: as much of each as the base
   * still has in stock, or, once the Robot has loaded them, what it
   * carries.
   */
  readonly valueMillionDollars: number;
  /**
   * The Exports aboard the Lander, from its take-off, or on a landing pad
   * from when the Robot puts them aboard, until they are sold as it
   * reaches Earth.
   */
  readonly aboard: readonly ExportLine[];
  /** What the Exports aboard will sell for: nothing once they are sold. */
  readonly valueAboardMillionDollars: number;
  /**
   * The kilograms sold so far of each Export whose price falls as more is
   * sold, in catalogue order, leaving out any of none.
   */
  readonly sold: readonly ExportLine[];
}

export function rescueSeats(state: CampaignState) {
  const waiting = state.crew?.stranded.length ?? 0;
  const trip = state.lander.trip;
  if (
    !waiting ||
    (trip &&
      (trip.leg !== "travelling-to-earth" ||
        state.crew?.returning?.length ||
        state.elapsedMinutes > trip.legStartedAtMinute + 1))
  )
    return 0;
  const capacity =
    returnMassWith(state, state.exportsToLoad) -
    massOf(state.lander.exports) -
    massOf(state.exportsToLoad);
  return Math.max(
    0,
    Math.min(
      waiting,
      catalogue.crew.seats,
      Math.floor(capacity / catalogue.crew.returnKilograms),
    ),
  );
}

export function returnCount(state: CampaignState) {
  const crew = state.crew;
  return (
    (crew?.returnIds?.length ?? 0) +
    rescueSeats(state) +
    (crew?.returning?.length ?? 0)
  );
}
function passengerMass(state: CampaignState) {
  return returnCount(state) * catalogue.crew.returnKilograms;
}

export function returnRefusal(
  state: CampaignState,
  count = returnCount(state),
) {
  if (!count) return undefined;
  if (count > catalogue.crew.seats)
    return "All return seats are taken. Wait for another flight.";
  const mass =
    count * catalogue.crew.returnKilograms +
    massOf(state.lander.exports) +
    massOf(state.exportsToLoad);
  if (mass > returnMassWith(state, state.exportsToLoad))
    return "Over Return Mass. Reduce Exports or make more propellant before booking.";
  return undefined;
}

/** One more passenger. Keep exports in catalogue order, setting aside fuel for lift first.
 * Nothing already collected by a Robot can be removed. The player chooses what to cut. */
export function previewReturn(
  state: CampaignState,
  costMillionDollars: number,
) {
  const count = returnCount(state) + 1;
  const { propellant } = catalogue.lander;
  const collected = state.exportLoading?.collected === true;
  let mass =
    count * catalogue.crew.returnKilograms + massOf(state.lander.exports);
  const fixed = collected ? state.exportsToLoad : [];
  if (
    count > catalogue.crew.seats ||
    mass + massOf(fixed) > returnMassWith(state, fixed)
  ) {
    const reason =
      count > catalogue.crew.seats
        ? "All return seats are taken. Wait for another flight."
        : mass + massOf(fixed) > propellant.mostReturnMassKilograms
          ? "The cargo already collected leaves too little room. Send the Lander and wait for the next flight."
          : "Make more propellant or remove a return passenger.";
    return { ok: false as const, reason };
  }
  const displaced: ExportLine[] = [];
  const kept: ExportLine[] = [];
  let fuel = bulkInStock(state, propellant.resourceId);
  for (const line of state.exportsToLoad) {
    const sellingFuel = !collected && line.resourceId === propellant.resourceId;
    const perKg = propellant.kilogramsPerReturnKilogram;
    // A kilogram sold as fuel also costs a kilogram that can't be burned.
    const room = Math.min(
      propellant.mostReturnMassKilograms - mass,
      (fuel + (catalogue.lander.returnMassKilograms - mass) * perKg) /
        (perKg + Number(sellingFuel)),
    );
    const fits = Math.max(0, Math.min(line.kilograms, room));
    const kilograms =
      line.resourceId === assembly.resourceId
        ? Math.floor(fits / assembly.kilograms) * assembly.kilograms
        : fits;
    if (kilograms < line.kilograms)
      displaced.push({
        resourceId: line.resourceId,
        kilograms: line.kilograms - kilograms,
      });
    if (kilograms > 0) kept.push({ resourceId: line.resourceId, kilograms });
    mass += kilograms;
    if (sellingFuel) fuel -= kilograms;
  }
  const proceedsMillionDollars = valueToSell({ ...state, exportsToLoad: kept });
  return {
    ok: true as const,
    displaced,
    proceedsMillionDollars,
    lostMillionDollars: valueToSell(state) - proceedsMillionDollars,
    shortfallMillionDollars: Math.max(
      0,
      costMillionDollars -
        (state.fundingMillionDollars + proceedsMillionDollars),
    ),
    burnKilograms: propellantToLift(mass),
  };
}

export type LoadExportsRefusal =
  | "unknown-export"
  | "invalid-amount"
  | "over-return-mass"
  | "over-stock"
  | "lander-away"
  | "exports-collected"
  | "campaign-ended";

export type LoadExportsResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: LoadExportsRefusal;
      /** The reason in words the player can read. */
      readonly message: string;
    };

/**
 * Makes these the Exports the Lander is to carry when it next takes off, if
 * they fit within its Return Mass, with any Exports already aboard, and the
 * base has them in stock; otherwise leaves the Exports to load as they were
 * and says why not. They can only be set while the Lander is landed, and
 * stay in the base's stock until it takes off, or, on a landing pad, until
 * the Robot loads them to carry them aboard. Once the Robot has loaded
 * them, they can't be changed until they are aboard; after that, any set
 * go aboard on top of them, in another round of loading on a landing pad.
 */
export function loadExports(
  state: CampaignState,
  exports: readonly ExportLine[],
): LoadExportsResult {
  if (state.lander.trip !== undefined) {
    return refuse(
      "lander-away",
      "The Lander is away. Exports can be loaded once it has landed.",
    );
  }
  if (state.exportLoading?.collected === true) {
    return refuse(
      "exports-collected",
      "The Robot is already carrying the Exports to load to the Lander. More can be loaded once they're aboard.",
    );
  }
  const lines: { resourceId: string; kilograms: number }[] = [];
  for (const { resourceId, kilograms } of exports) {
    if (findExport(resourceId) === undefined) {
      return refuse(
        "unknown-export",
        `The base can't sell anything called "${resourceId}" as an Export.`,
      );
    }
    if (!Number.isFinite(kilograms) || kilograms < 0) {
      return refuse(
        "invalid-amount",
        "How many kilograms of an Export the Lander carries must be a number from 0 up.",
      );
    }
    if (
      resourceId === assembly.resourceId &&
      kilograms % assembly.kilograms !== 0
    )
      return refuse(
        "invalid-amount",
        `Load whole spacecraft assemblies in multiples of ${assembly.kilograms} kg.`,
      );
    const line = lines.find((other) => other.resourceId === resourceId);
    if (line === undefined) lines.push({ resourceId, kilograms });
    else line.kilograms += kilograms;
  }
  const toLoad = inCatalogueOrder(lines);
  const aboard = massOf(state.lander.exports);
  const passengers = passengerMass(state);
  const mass = massOf(toLoad) + aboard + passengers;
  const limit = returnMassWith(state, toLoad);
  if (mass > limit) {
    if (toLoad.some((line) => line.resourceId === assembly.resourceId)) {
      return refuse(
        "over-return-mass",
        `Total ${kilogramsInWords(mass)} kg exceeds Return Mass of ${kilogramsInWords(limit)} kg. Free ${kilogramsInWords(mass - limit)} kg by reducing other Exports, make more propellant or save an assembly for the next flight.`,
      );
    }
    const already =
      aboard === 0 ? "" : ` with the ${kilogramsInWords(aboard)} kg aboard`;
    return refuse(
      "over-return-mass",
      passengers
        ? `Passengers and Exports would weigh ${kilogramsInWords(mass)} kg, over the Return Mass of ${kilogramsInWords(limit)} kg. Reduce Exports or remove a passenger.`
        : `That would bring the Exports to ${kilogramsInWords(mass)} kg${already}, over the Lander's Return Mass of ${kilogramsInWords(limit)} kg.`,
    );
  }
  for (const { resourceId, kilograms } of toLoad) {
    const inStock = bulkInStock(state, resourceId);
    if (kilograms > inStock) {
      return refuse(
        "over-stock",
        `That would load ${kilogramsInWords(kilograms)} kg of ${labelOf(resourceId).toLowerCase()}, more than the ${stockInWords(inStock)} kg in stock.`,
      );
    }
  }
  state.exportsToLoad = toLoad;
  return { ok: true };
}

/**
 * Takes the Exports to load aboard the Lander as it takes off from the
 * landing site, straight from the base's stock beside it, and returns what
 * went aboard.
 */
export function takeExportsAboard(state: CampaignState): ExportLine[] {
  takeExportsFromStock(state);
  return putExportsAboard(state);
}

/**
 * Takes the Exports to load out of the base's stock, or as much of each as
 * there is if the stock has fallen since they were set, and makes what was
 * taken the Exports to load.
 */
export function takeExportsFromStock(state: CampaignState): void {
  state.exportsToLoad = toLoadInStock(state);
  for (const { resourceId, kilograms } of state.exportsToLoad) {
    addBulk(state, resourceId, -kilograms);
  }
}

/**
 * Puts the Exports to load, already out of the base's stock, aboard the
 * Lander with any there already, and returns them. The Exports to load are
 * then none, until the player sets more.
 */
export function putExportsAboard(state: CampaignState): ExportLine[] {
  const aboard = state.exportsToLoad;
  state.exportsToLoad = [];
  state.lander.exports = inCatalogueOrder([...state.lander.exports, ...aboard]);
  return aboard;
}

/**
 * The Return Mass, were these the Exports to load: what the Lander carries on
 * what Earth gives it, and a kilogram more for each share of the propellant in
 * stock, leaving out any still to come out of the stock to be sold. It goes no
 * higher than the Lander can lift.
 */
function returnMassWith(
  state: CampaignState,
  toLoad: readonly ExportLine[],
): number {
  const { returnMassKilograms, propellant } = catalogue.lander;
  const toSell =
    state.exportLoading?.collected === true
      ? 0
      : massOf(
          toLoad.filter((line) => line.resourceId === propellant.resourceId),
        );
  const toBurn = Math.max(
    0,
    bulkInStock(state, propellant.resourceId) - toSell,
  );
  return Math.min(
    propellant.mostReturnMassKilograms,
    returnMassKilograms + toBurn / propellant.kilogramsPerReturnKilogram,
  );
}

/** The propellant it takes to lift this mass of Exports. */
function propellantToLift(massKilograms: number): number {
  const { returnMassKilograms, propellant } = catalogue.lander;
  return (
    Math.max(0, massKilograms - returnMassKilograms) *
    propellant.kilogramsPerReturnKilogram
  );
}

/**
 * The propellant in stock that nothing else may take: what the Exports to load
 * will sell of it, until they are out of the stock, and what the Lander will burn
 * lifting them and those aboard, until it takes off. An infrared telescope boils
 * off only what is above it, so its Science never costs the base a sale it has set.
 */
export function propellantKeptForTheLander(state: CampaignState): number {
  const { resourceId } = catalogue.lander.propellant;
  const toSell =
    state.exportLoading?.collected === true
      ? 0
      : massOf(
          state.exportsToLoad.filter((line) => line.resourceId === resourceId),
        );
  // Send sets the trip at once, but the fuel is still in stock until the next minute.
  const toBurn = hasTakenOff(state)
    ? 0
    : propellantToLift(
        massOf(state.exportsToLoad) +
          massOf(state.lander.exports) +
          passengerMass(state),
      );
  return toSell + toBurn;
}

/** Burns the propellant it takes to lift what is aboard, as the Lander takes off. */
export function burnPropellant(state: CampaignState): void {
  const { resourceId } = catalogue.lander.propellant;
  const burned = Math.min(
    propellantToLift(massOf(state.lander.exports) + passengerMass(state)),
    bulkInStock(state, resourceId),
  );
  if (burned > 0) addBulk(state, resourceId, -burned);
}

/**
 * Sells everything aboard the Lander at its catalogue price as it reaches
 * Earth, raising the Funding by the total, and returns what was sold and
 * for how much.
 */
export function sellExports(state: CampaignState): {
  sold: ExportLine[];
  earnedMillionDollars: number;
} {
  const sold = state.lander.exports;
  const deliveries =
    kilogramsOf(sold, assembly.resourceId) / assembly.kilograms;
  const works = state.undertakings?.find((p) => p.kind === "works");
  if (works && commissioned(works) && deliveries)
    recordResult(state, works, deliveries);
  const earnedMillionDollars = valueOf(sold, state.exportsSold);
  state.fundingMillionDollars += earnedMillionDollars;
  state.exportsSold = inCatalogueOrder([
    ...state.exportsSold,
    ...sold.filter(
      ({ resourceId }) => findExport(resourceId)?.priceFalls !== undefined,
    ),
  ]);
  state.lander.exports = [];
  return { sold, earnedMillionDollars };
}

/** What the Exports aboard the Lander will sell for as it reaches Earth. */
export function valueAboard(state: CampaignState): number {
  return valueOf(state.lander.exports, state.exportsSold);
}

/**
 * What the Exports to load will sell for as the Lander reaches Earth: as
 * much of each as the base still has in stock, as no more goes aboard, or,
 * once the Robot has loaded them at the stockpile, what it carries. They
 * fit within the Return Mass, as they were refused otherwise. Those whose
 * price falls sell after any of the same already sold or aboard.
 */
export function valueToLoad(
  state: CampaignState,
  available = toLoadAsTaken(state),
): number {
  return valueOf(
    available,
    inCatalogueOrder([...state.exportsSold, ...state.lander.exports]),
  );
}

/**
 * What the Exports aboard and to load will sell for together as the Lander
 * reaches Earth, worked out just as the sale will, on the lines they will
 * make once all are aboard, so that it comes to exactly what the sale
 * raises the Funding by.
 */
export function valueToSell(state: CampaignState): number {
  return valueOf(
    inCatalogueOrder([...state.lander.exports, ...toLoadAsTaken(state)]),
    state.exportsSold,
  );
}

/**
 * What a kilogram of an Export sells for once this many kilograms of it have
 * been sold: its price, or, for one whose price falls, the price of the step
 * those kilograms have reached.
 */
export function priceAfter(sold: Export, soldKilograms: number): number {
  const { priceFalls } = sold;
  if (priceFalls === undefined) return sold.priceMillionDollarsPerKilogram;
  const prices = [
    sold.priceMillionDollarsPerKilogram,
    ...priceFalls.thenMillionDollarsPerKilogram,
  ];
  const step = Math.floor(soldKilograms / priceFalls.everyKilograms);
  return prices[Math.min(step, prices.length - 1)] ?? 0;
}

/**
 * What these kilograms of an Export sell for, once this many kilograms of it
 * have been sold before them. One whose price falls sells each kilogram at the
 * price of the step it falls in, so kilograms that cross a step sell part at
 * each price. Every value the game gives an Export, sold or to sell, comes
 * from here.
 */
export function saleValue(
  sold: Export,
  kilograms: number,
  soldKilograms: number,
): number {
  const { priceFalls } = sold;
  if (priceFalls === undefined) {
    return sold.priceMillionDollarsPerKilogram * kilograms;
  }
  const { everyKilograms } = priceFalls;
  const lastStep = priceFalls.thenMillionDollarsPerKilogram.length;
  let value = 0;
  let before = soldKilograms;
  let left = kilograms;
  while (left > 0) {
    const step = Math.floor(before / everyKilograms);
    const inStep =
      step >= lastStep
        ? left
        : Math.min(left, (step + 1) * everyKilograms - before);
    value += priceAfter(sold, before) * inStep;
    before += inStep;
    left -= inStep;
  }
  return value;
}

/**
 * Whether the base has less of any of the Exports to load in stock than was
 * set, as a Plant has used some since, so that less will go aboard. Once
 * the Robot has loaded them, they are what it carries, and never short.
 */
export function isShortOfExportsToLoad(state: CampaignState): boolean {
  return (
    state.exportLoading?.collected !== true &&
    state.exportsToLoad.some(
      ({ resourceId, kilograms }) => kilograms > bulkInStock(state, resourceId),
    )
  );
}

/**
 * The Exports to load as they will go aboard: as much of each as the base
 * has in stock, or, once the Robot has loaded them, what it carries.
 */
function toLoadAsTaken(state: CampaignState): ExportLine[] {
  return state.exportLoading?.collected === true
    ? state.exportsToLoad
    : toLoadInStock(state);
}

/**
 * The Exports to load, cut to as much of each as the base has in stock,
 * leaving out any it has none of.
 */
function toLoadInStock(state: CampaignState): ExportLine[] {
  return state.exportsToLoad.flatMap(({ resourceId, kilograms }) => {
    const inStock = Math.min(kilograms, bulkInStock(state, resourceId));
    return inStock > 0 ? [{ resourceId, kilograms: inStock }] : [];
  });
}

function hasTakenOff(state: CampaignState): boolean {
  const { trip } = state.lander;
  return (
    trip !== undefined &&
    (trip.leg !== "travelling-to-earth" ||
      state.elapsedMinutes > trip.legStartedAtMinute)
  );
}

export function readExports(state: CampaignState): ExportsSnapshot {
  // Once it has left, it has burned what it took to lift what is aboard.
  const flying = hasTakenOff(state);
  const available = toLoadAsTaken(state);
  const passengers = passengerMass(state);
  return {
    departureKilograms:
      massOf(available) + massOf(state.lander.exports) + passengers,
    ...(passengers ? { passengerKilograms: passengers } : {}),
    toLoad: state.exportsToLoad.map((line) => ({ ...line })),
    massKilograms: massOf(state.exportsToLoad),
    returnMassKilograms: Math.max(
      returnMassWith(state, state.exportsToLoad),
      flying ? massOf(state.lander.exports) + passengerMass(state) : 0,
    ),
    propellantToBurnKilograms: flying
      ? 0
      : propellantToLift(
          massOf(state.exportsToLoad) +
            massOf(state.lander.exports) +
            passengerMass(state),
        ),
    valueMillionDollars: valueToLoad(state, available),
    aboard: state.lander.exports.map((line) => ({ ...line })),
    valueAboardMillionDollars: valueAboard(state),
    sold: state.exportsSold.map((line) => ({ ...line })),
  };
}

/**
 * The lines in the order the catalogue lists the Exports, each once with
 * their amounts added together, leaving out any of none.
 */
function inCatalogueOrder(
  lines: readonly ExportLine[],
): { resourceId: string; kilograms: number }[] {
  return catalogue.exports.flatMap(({ resourceId }) => {
    const kilograms = lines
      .filter((line) => line.resourceId === resourceId)
      .reduce((total, line) => total + line.kilograms, 0);
    return kilograms > 0 ? [{ resourceId, kilograms }] : [];
  });
}

function massOf(lines: readonly ExportLine[]): number {
  return lines.reduce((total, line) => total + line.kilograms, 0);
}

/**
 * What these lines will sell for, after the kilograms of each already sold or
 * to be sold before them, which only an Export whose price falls heeds.
 */
function valueOf(
  lines: readonly ExportLine[],
  before: readonly ExportLine[],
): number {
  return lines.reduce((total, { resourceId, kilograms }) => {
    const sold = findExport(resourceId);
    return sold === undefined
      ? total
      : total + saleValue(sold, kilograms, kilogramsOf(before, resourceId));
  }, 0);
}

function kilogramsOf(lines: readonly ExportLine[], resourceId: string): number {
  return massOf(lines.filter((line) => line.resourceId === resourceId));
}

/** An amount in kilograms, to the nearest tenth, as a refusal gives it. */
function kilogramsInWords(kilograms: number): string {
  return String(Math.round(kilograms * 10) / 10);
}

/**
 * A stock in kilograms, rounded down to the tenth, as a refusal gives it, so
 * it never reads as more than there is.
 */
function stockInWords(kilograms: number): string {
  return String(Math.floor(kilograms * 10) / 10);
}

function labelOf(resourceId: string): string {
  return (
    catalogue.bulkResources.find((resource) => resource.id === resourceId)
      ?.label ?? resourceId
  );
}

function findExport(resourceId: string): Export | undefined {
  return catalogue.exports.find((sold) => sold.resourceId === resourceId);
}

function refuse(
  reason: LoadExportsRefusal,
  message: string,
): LoadExportsResult {
  return { ok: false, reason, message };
}
