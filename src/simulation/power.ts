import { scheduledSites } from "./crew-jobs";
import { facility } from "../catalogue/community";
import { survival } from "./crew-supplies";
import { BERTHS, vaultDrawKilowatts } from "./vault-state";
import {
  catalogue,
  type GroundPosition,
  type StructureType,
} from "../catalogue";
import type { CampaignState } from "./campaign";
import { structurePerformance } from "./condition";
import { outputUnderCoating } from "./dust-coating";
import {
  distance,
  footprintRadius,
  isBroken,
  type ConstructionState,
  type StructureState,
  findStructureType,
} from "./construction";
import { isDueToBeDismantled } from "./dismantling";
import {
  bodyOf,
  drivenSpec,
  everyDriven,
  isDrivenBroken,
  isOutOnExpedition,
  type Driven,
} from "./driven";
import type { GameEvent } from "./events";
import { isExperimentsLab } from "./experiments-labs";
import { isGreenhouse } from "./greenhouses";
import { isInfraredTelescope } from "./infrared-telescopes";
import { partsAhead, readLunation } from "./lunation";
import { livesIn } from "./mission-director";
import {
  claimBatchInputs,
  workingRecipeOf,
  isPlant,
  plantCantRun,
  plantDrawKilowatts,
  recipesOf,
  type BatchClaims,
} from "./plants";

/**
 * A power cable from a powered Structure to a Construction, which joins the
 * two on one power network once the Construction is commissioned, or to a
 * commissioned Structure cut off from power.
 */
export interface CableState {
  fromStructureId: string;
  /**
   * The id of the Construction, which its Structure keeps once commissioned,
   * or of the Structure cut off from power.
   */
  toStructureId: string;
  /** Where the cable leaves the powered Structure's footprint. */
  start: GroundPosition;
  /** Where the cable reaches the footprint of the Structure it goes to. */
  end: GroundPosition;
  /** The cable laid so far, as a line of points from the start. */
  route: GroundPosition[];
  complete: boolean;
}

/**
 * Something a cable can be laid to: a Construction, or a commissioned
 * Structure cut off from power.
 */
export type CableTarget = Pick<
  ConstructionState | StructureState,
  "id" | "structureTypeId" | "position"
>;

/** The cable laid, or being laid, to a Construction or Structure, if any. */
export function findCable(
  state: CampaignState,
  structureId: string,
): CableState | undefined {
  return state.cables.find((cable) => cable.toStructureId === structureId);
}

/**
 * The cable being laid to a Construction or Structure, starting one from the
 * nearest powered Structure if there isn't one yet.
 */
export function cableTo(
  state: CampaignState,
  target: CableTarget,
): CableState | undefined {
  const existing = findCable(state, target.id);
  if (existing !== undefined) return existing;
  const source = nearestPoweredStructure(state, target.position);
  if (source === undefined) return undefined;
  // From the edge of one footprint to the edge of the other.
  const edge = (
    from: GroundPosition,
    towards: GroundPosition,
    radius: number,
  ) => {
    const gap = distance(from, towards);
    return gap === 0
      ? { ...from }
      : {
          x: from.x + ((towards.x - from.x) / gap) * radius,
          y: from.y + ((towards.y - from.y) / gap) * radius,
        };
  };
  const cable: CableState = {
    fromStructureId: source.id,
    toStructureId: target.id,
    start: edge(
      source.position,
      target.position,
      footprintRadius(source.structureTypeId),
    ),
    end: edge(
      target.position,
      source.position,
      footprintRadius(target.structureTypeId),
    ),
    route: [],
    complete: false,
  };
  state.cables.push(cable);
  return cable;
}

/**
 * Adds a point to a cable's route, replacing the last point instead when the
 * cable carries straight on, so that a straight run is kept as one segment.
 */
export function extendRoute(
  route: GroundPosition[],
  point: GroundPosition,
): void {
  const last = route.at(-1);
  const beforeLast = route.at(-2);
  if (last !== undefined && last.x === point.x && last.y === point.y) return;
  if (last !== undefined && beforeLast !== undefined) {
    const ax = last.x - beforeLast.x;
    const ay = last.y - beforeLast.y;
    const bx = point.x - last.x;
    const by = point.y - last.y;
    const straightOn =
      Math.abs(ax * by - ay * bx) <=
        1e-9 * Math.hypot(ax, ay) * Math.hypot(bx, by) && ax * bx + ay * by > 0;
    if (straightOn) {
      route[route.length - 1] = { ...point };
      return;
    }
  }
  route.push({ ...point });
}

/**
 * How many parts of a Lunation the power forecast looks ahead. Every Lunation
 * after the first fills or drains storage the same way, so three are enough
 * to see whether it ever runs out.
 */
const FORECAST_LUNATION_PARTS = 6;

/** Stored energy below this counts as none, so that rounding never leaves a trickle. */
const ENERGY_TOLERANCE_KWH = 1e-9;

/** Structures joined by cable, which share their power. */
export interface PowerNetwork {
  /** In the order they were commissioned. */
  readonly structures: readonly StructureState[];
  /** The Machines and Rovers plugged in to it, whose heaters it supplies at Night. */
  readonly heated: readonly Driven[];
  /** The power generated in Daylight. */
  readonly daylightGenerationKilowatts: number;
  readonly daylightConsumptionKilowatts: number;
  /**
   * What its Structures draw at Night, including any Night loads, and the
   * heaters of the Machines and Rovers plugged in to it.
   */
  readonly nightConsumptionKilowatts: number;
  /**
   * What its Night loads draw at Night while they are on, which is part of
   * its Night consumption: its lights while they shine and its telescopes
   * while they observe. They switch themselves off rather than leave
   * anything else without power (see `supplyPower`).
   */
  readonly nightLoadKilowatts: number;
  readonly storedKilowattHours: number;
  readonly storageCapacityKilowattHours: number;
}

/**
 * Groups the commissioned Structures into networks joined by complete
 * cables, with the Machines and Rovers plugged in to each (see
 * `pluggedIn`).
 */
export function powerNetworks(state: CampaignState): PowerNetwork[] {
  const networks = structureNetworks(state);
  const plugs = pluggedIn(state, networks);
  return networks.map((network) => {
    const heated = everyDriven(state).filter((driven) => {
      const plug = plugs.get(bodyOf(driven).id);
      return plug !== undefined && network.structures.includes(plug);
    });
    const heaters = heated.reduce(
      (sum, driven) => sum + drivenSpec(driven).heaterKilowatts,
      0,
    );
    return {
      ...network,
      heated,
      nightConsumptionKilowatts: network.nightConsumptionKilowatts + heaters,
    };
  });
}

/**
 * The commissioned Structure each Machine and Rover is plugged in to, by
 * its id: the nearest within the data catalogue's reach of its footprint
 * that is on a network with a power source, and isn't Broken or to be
 * dismantled. A Broken Machine or Rover, or a Rover out on an Expedition,
 * is plugged in to nothing.
 */
export function pluggedIn(
  state: CampaignState,
  networks: readonly Omit<PowerNetwork, "heated">[] = structureNetworks(state),
): Map<string, StructureState> {
  const sockets = powerSockets(state, networks);
  const footprints = sockets.map((structure) =>
    footprintRadius(structure.structureTypeId),
  );
  const plugs = new Map<string, StructureState>();
  for (const driven of everyDriven(state)) {
    if (isDrivenBroken(driven) || isOutOnExpedition(state, driven)) continue;
    const body = bodyOf(driven);
    const radius = drivenSpec(driven).footprintRadiusMetres;
    // The earlier Structure wins a tie, so the choice is always the same.
    let nearest: StructureState | undefined;
    let nearestGap = Number.POSITIVE_INFINITY;
    for (const [index, structure] of sockets.entries()) {
      const gap =
        distance(body.position, structure.position) -
        (footprints[index] ?? 0) -
        radius;
      if (nearest === undefined || gap < nearestGap) {
        nearest = structure;
        nearestGap = gap;
      }
    }
    if (
      nearest !== undefined &&
      nearestGap <= catalogue.cold.plugInReachMetres
    ) {
      plugs.set(body.id, nearest);
    }
  }
  return plugs;
}

/**
 * The commissioned Structures that are powered, in the order they were
 * commissioned: those on a network with a power source, a solar array or a
 * battery bank, that aren't Broken or to be dismantled. A cable can carry
 * power from one, and a Machine can plug in to one.
 */
export function powerSockets(
  state: CampaignState,
  networks: readonly Omit<PowerNetwork, "heated">[] = structureNetworks(state),
): StructureState[] {
  const powered = new Set(
    networks.filter(hasPowerSource).flatMap((network) => network.structures),
  );
  return state.structures.filter(
    (structure) =>
      powered.has(structure) &&
      !isBroken(structure) &&
      !isDueToBeDismantled(state, structure.id),
  );
}

/**
 * Groups the commissioned Structures into networks joined by complete
 * cables, without the Machines and Rovers plugged in to them (see
 * `powerNetworks`).
 */
export function structureNetworks(
  state: CampaignState,
): Omit<PowerNetwork, "heated">[] {
  return groupedStructures(state).map((structures) => {
    let generation = 0;
    let daylightConsumption = 0;
    let nightConsumption = 0;
    let nightLoad = 0;
    let stored = 0;
    let capacity = 0;
    for (const structure of structures) {
      const power = workingPower(structure);
      generation += power.generationKilowatts;
      daylightConsumption +=
        power.drawKilowatts + (power.daylightDrawKilowatts ?? 0);
      nightConsumption +=
        power.drawKilowatts +
        power.nightDrawKilowatts +
        (power.nightUpkeepKilowatts ?? 0);
      nightLoad += power.nightDrawKilowatts;
      // A Broken battery bank's energy is lost with it.
      if (!isBroken(structure)) stored += structure.storedKilowattHours;
      capacity += power.storageKilowattHours;
    }
    return {
      structures,
      daylightGenerationKilowatts: generation,
      daylightConsumptionKilowatts: daylightConsumption,
      nightConsumptionKilowatts: nightConsumption,
      nightLoadKilowatts: nightLoad,
      storedKilowattHours: stored,
      storageCapacityKilowattHours: capacity,
    };
  });
}

/** The latest grouping of a Campaign's Structures, and what it was worked out from. */
interface NetworkGrouping {
  readonly structures: readonly StructureState[];
  readonly cables: readonly Pick<
    CableState,
    "fromStructureId" | "toStructureId" | "complete"
  >[];
  readonly groups: readonly (readonly StructureState[])[];
}

/** Outside the state, so that it can't be saved or change how the game plays. */
const latestGroupings = new WeakMap<CampaignState, NetworkGrouping>();

/**
 * The commissioned Structures joined by complete cables, a group for each
 * network. Networks are grouped many times a game-minute, and which Structures
 * they join hardly ever changes, so the latest grouping is kept for as long as
 * the Structures and cables are found to be just what it was worked out from.
 */
function groupedStructures(
  state: CampaignState,
): readonly (readonly StructureState[])[] {
  const latest = latestGroupings.get(state);
  if (latest !== undefined && isGroupingOf(latest, state)) return latest.groups;
  const grouping: NetworkGrouping = {
    structures: [...state.structures],
    cables: state.cables.map(
      ({ fromStructureId, toStructureId, complete }) => ({
        fromStructureId,
        toStructureId,
        complete,
      }),
    ),
    groups: groupStructures(state),
  };
  latestGroupings.set(state, grouping);
  return grouping.groups;
}

function isGroupingOf(grouping: NetworkGrouping, state: CampaignState) {
  const { structures, cables } = grouping;
  return (
    structures.length === state.structures.length &&
    cables.length === state.cables.length &&
    structures.every((structure, i) => structure === state.structures[i]) &&
    cables.every((cable, i) => {
      const now = state.cables[i];
      return (
        now !== undefined &&
        cable.complete === now.complete &&
        cable.fromStructureId === now.fromStructureId &&
        cable.toStructureId === now.toStructureId
      );
    })
  );
}

function groupStructures(state: CampaignState): StructureState[][] {
  const group = new Map(
    state.structures.map((structure) => [structure.id, structure.id]),
  );
  const root = (id: string): string => {
    const parent = group.get(id) ?? id;
    return parent === id ? id : root(parent);
  };
  for (const cable of state.cables) {
    if (
      !cable.complete ||
      !group.has(cable.fromStructureId) ||
      !group.has(cable.toStructureId)
    ) {
      continue;
    }
    group.set(root(cable.toStructureId), root(cable.fromStructureId));
  }
  const members = new Map<string, StructureState[]>();
  for (const structure of state.structures) {
    const key = root(structure.id);
    const network = members.get(key);
    if (network === undefined) members.set(key, [structure]);
    else network.push(structure);
  }
  return [...members.values()];
}

/** The powered Structure nearest a position (see `powerSockets`). */
export function nearestPoweredStructure(
  state: CampaignState,
  position: GroundPosition,
): StructureState | undefined {
  // Structures are kept in the order they were commissioned, so the earlier
  // one wins a tie and the choice is always the same.
  return powerSockets(state).reduce<StructureState | undefined>(
    (best, structure) =>
      best === undefined ||
      distance(structure.position, position) < distance(best.position, position)
        ? structure
        : best,
    undefined,
  );
}

/** Whether a network has a power source: a solar array or a battery bank. */
export function hasPowerSource(
  network: Pick<
    PowerNetwork,
    "daylightGenerationKilowatts" | "storageCapacityKilowattHours"
  >,
): boolean {
  return (
    network.daylightGenerationKilowatts > 0 ||
    network.storageCapacityKilowattHours > 0
  );
}

/**
 * Whether a type of Structure has anything to do with power: it generates,
 * stores or draws some, if only while it runs, as a Plant does, or the data
 * catalogue has it cabled anyway, as a parking area is for its bay
 * sockets. One that doesn't, such as Regolith shielding, is never cabled.
 */
export function usesPower(structureTypeId: string): boolean {
  const power = powerOf(structureTypeId);
  return (
    power.cabled === true ||
    power.generationKilowatts > 0 ||
    power.storageKilowattHours > 0 ||
    power.drawKilowatts > 0 ||
    power.nightDrawKilowatts > 0 ||
    (power.nightUpkeepKilowatts ?? 0) > 0 ||
    (power.daylightDrawKilowatts ?? 0) > 0 ||
    recipesOf(structureTypeId).some((recipe) => recipe.drawKilowatts > 0)
  );
}

/**
 * What a network's Plants drew during the latest game-minute: those that
 * ran. They only ever run on power nothing else needs: in Daylight what
 * leaves the battery banks full a margin before Night falls, and at Night
 * what the battery banks hold beyond what everything else draws through
 * the rest of the Night and the reserve after it (see `supplyPower`). So
 * no forecast counts them: in Daylight they only slow the charging, never
 * past filling the banks before Night, and what they take at Night can
 * only shorten how long the stored energy lasts into a Daylight that
 * generates less than the network draws, and by then the forecast starts
 * from what is really stored.
 */
export function plantConsumptionKilowatts(network: PowerNetwork): number {
  return network.structures.reduce((sum, structure) => {
    if (!structure.powered) return sum;
    if (structure.structureTypeId === "mass-driver")
      return sum + powerOf(structure.structureTypeId).drawKilowatts;
    return isPlant(structure) ? sum + plantDrawKilowatts(structure) : sum;
  }, 0);
}

/**
 * What a network's Structures drew during the latest game-minute, apart
 * from its Plants, in the given part of the Lunation: at Night, only the
 * Night loads that were on count.
 */
export function consumptionKilowatts(
  network: PowerNetwork,
  daylight: boolean,
): number {
  if (daylight) return network.daylightConsumptionKilowatts;
  const loads = network.structures
    .filter((structure) => structure.lit)
    .reduce(
      (sum, structure) => sum + workingPower(structure).nightDrawKilowatts,
      0,
    );
  return network.nightConsumptionKilowatts - network.nightLoadKilowatts + loads;
}

/**
 * Supplies one game-minute of power on every network. Solar arrays generate
 * only in Daylight; any surplus charges the network's battery banks, and they
 * discharge to cover any shortfall. Power goes to the network's Structures by
 * priority (see `supplyOrder`). A Habitat has power only if the energy left
 * when its turn comes covers all it draws in the game-minute; part of it is
 * no use to a Habitat, so it then takes none. Any other Structure has power
 * while any energy is left when its turn comes, so the last of it may cover
 * only part of a game-minute, and those after it go without. A Structure
 * that draws nothing always has power, unless it is Broken: then it has
 * none, and stores nothing. A storage tank's upkeep counts as what it draws,
 * at Night only. The heaters of the Machines and Rovers plugged
 * in to a network come after all its Structures, Machines first, each in
 * their order; each has power while it is plugged in and, at Night, while
 * any energy is left for its heater when its turn comes. Any other has none.
 * Night loads, the lights and the telescopes, come after the heaters, in
 * the order they were commissioned. At Night one has power while any
 * energy is left when its turn comes, and switches itself on (a light
 * shines, a telescope observes) only if what is left after it draws would
 * still carry everything else on the network through the rest of the
 * Night and the data catalogue's reserve after it (see
 * `nightReserveHours`): otherwise it stays off to save power, so that no
 * Night load ever leaves the Habitat, or anything else, without power.
 * A Greenhouse, an automated experiments lab or an infrared telescope is a Plant
 * that draws as a Structure and a Night load do, in those turns, and works while
 * they have power, rather than on what is to spare (see `runGreenhouses`,
 * `researchSpeedUp` and `runInfraredTelescopes`); an infrared telescope only at
 * Night.
 * Any other Plant comes last of all, in the order they
 * were commissioned: each that can run (see `plantCantRun`) has power only
 * if the energy to spare covers all it draws in the game-minute. In
 * Daylight that is as much as the Plants can draw every game-minute until
 * the margin before Night falls, with the network's battery banks still
 * full by then (see `spareInDaylight`), so they run as the banks charge
 * whenever the surplus covers both; at Night, what they hold beyond what
 * everything else on the network, Night loads included, draws through the
 * rest of the Night and the
 * reserve after it, counting the heater of every Machine and Rover that
 * isn't Broken or plugged in to another network, as it may be parked on
 * this one before the Night ends. So no Plant ever takes power from
 * anything else. One given power claims the inputs for any batch it
 * starts, which no Plant after it, on any network, can count on. Each that
 * has none says why.
 */
export function supplyPower(state: CampaignState, daylight: boolean): void {
  // Test each panel line against the available supply without reserving
  // anything. Run the normal shift allocator before committing a batch.
  if (
    state.structures.some(
      (s) =>
        s.structureTypeId === "array-works" &&
        workingRecipeOf(s)?.id === "thin-film-panels",
    )
  ) {
    distribute(state, daylight, "preview");
    distribute(state, daylight, scheduledSites(state));
  } else distribute(state, daylight);
}
function distribute(
  state: CampaignState,
  daylight: boolean,
  lines?: "preview" | ReadonlySet<string>,
) {
  for (const driven of everyDriven(state)) bodyOf(driven).powered = false;
  // The game-minute being supplied has already been counted.
  const now = readLunation(state.elapsedMinutes, catalogue.lunation);
  const nightMinutesAfter = now.part === "night" ? now.minutesRemaining : 0;
  const daylightMinutesAfter =
    now.part === "daylight" ? now.minutesRemaining : 0;
  // The base's stocks are shared by every network's Plants.
  const claims: BatchClaims = new Map();
  const networks = powerNetworks(state);
  const unpluggedHeaters = unpluggedHeaterKilowatts(state, networks);
  for (const network of networks) {
    const generated = daylight ? network.daylightGenerationKilowatts : 0;
    let left = network.storedKilowattHours + generated / 60;
    const plants = network.structures.filter(isPlant);
    for (const structure of supplyOrder(
      state,
      network.structures.filter(
        (structure) => !isPlant(structure) || drawsAsAStructure(structure),
      ),
    )) {
      if (structure.structureTypeId === "mass-driver") {
        structure.powered = false;
        continue;
      }
      // Its Night load, if it has one, comes later.
      const drawn = drawKilowatts(structure, daylight, false) / 60;
      structure.powered =
        !isBroken(structure) &&
        !(structure.switchedOff && facility(structure.structureTypeId)) &&
        (drawn === 0 ||
          (isHabitat(structure) ||
          structure.vault !== undefined ||
          facility(structure.structureTypeId)
            ? left >= drawn - ENERGY_TOLERANCE_KWH
            : left > ENERGY_TOLERANCE_KWH));
      if (structure.powered) {
        left = Math.max(left - drawn, 0);
        if (
          structure.vault &&
          drawn > 0 &&
          hasPowerSource(network) &&
          !isDueToBeDismantled(state, structure.id)
        )
          structure.vault.passed = true;
      }
      structure.lit = false;
    }
    for (const driven of network.heated) {
      const body = bodyOf(driven);
      const drawn = daylight ? 0 : drivenSpec(driven).heaterKilowatts / 60;
      body.powered = drawn === 0 || left > ENERGY_TOLERANCE_KWH;
      if (body.powered) left = Math.max(left - drawn, 0);
    }
    if (!daylight) {
      const reserve = keptFromNightLoads(network, nightMinutesAfter);
      for (const load of network.structures.filter(hasNightLoad)) {
        const drawn = workingPower(load).nightDrawKilowatts / 60;
        load.powered = load.powered && left > ENERGY_TOLERANCE_KWH;
        load.lit =
          load.powered && left - drawn >= reserve - ENERGY_TOLERANCE_KWH;
        if (load.lit) left = Math.max(left - drawn, 0);
      }
    }
    let spare = Math.max(
      daylight
        ? spareInDaylight(network, left, daylightMinutesAfter)
        : left - keptFromPlants(network, unpluggedHeaters, nightMinutesAfter),
      0,
    );
    for (const plant of plants) {
      const drawn = plantDrawKilowatts(plant) / 60;
      const panel = lines && workingRecipeOf(plant)?.id === "thin-film-panels";
      const cantRun =
        daylight && isInfraredTelescope(plant)
          ? { reason: "daylight" as const }
          : (plantCantRun(state, plant, claims) ??
            (panel && lines !== "preview" && !lines.has(plant.id)
              ? { reason: "no-engineer" as const }
              : undefined));
      const greenhouse = drawsAsAStructure(plant);
      plant.powered =
        cantRun === undefined &&
        (greenhouse
          ? daylight
            ? plant.powered
            : plant.lit
          : spare >= drawn - ENERGY_TOLERANCE_KWH);
      if (plant.powered && !(panel && lines === "preview")) {
        spare = Math.max(spare - drawn, 0);
        left = Math.max(left - drawn, 0);
        claimBatchInputs(state, plant, claims);
      }
      plant.plantStop = plant.powered
        ? undefined
        : (cantRun ?? {
            reason: daylight || greenhouse ? "no-power" : "night",
          });
    }
    if (lines === "preview") continue;
    // Only a full minute of spare power buys a minute of shipment progress.
    if (state.driverShipment) {
      const driver = network.structures.find(
        (s) => s.id === state.driverShipment?.structureId,
      );
      if (driver && !driver.switchedOff && !isBroken(driver)) {
        const drawn = powerOf(driver.structureTypeId).drawKilowatts / 60;
        driver.powered = spare >= drawn - ENERGY_TOLERANCE_KWH;
        if (driver.powered) left = Math.max(0, left - drawn);
      }
    }
    const stored = Math.min(left, network.storageCapacityKilowattHours);
    // Charge only from energy that would otherwise spill on this network.
    let excess = left - stored;
    if (excess > ENERGY_TOLERANCE_KWH) {
      const unit = vaultDrawKilowatts(BERTHS) / 60;
      for (const { vault, powered } of network.structures) {
        if (!powered || vault?.backupMinutes === undefined) continue;
        const minutes = Math.min(
          survival.backup - vault.backupMinutes,
          1,
          excess / unit,
        );
        vault.backupMinutes += minutes;
        excess = Math.max(0, excess - minutes * unit);
      }
    }

    for (const structure of network.structures) {
      // Each battery bank holds its share, in proportion to its capacity.
      const capacity = workingPower(structure).storageKilowattHours;
      structure.storedKilowattHours =
        stored <= ENERGY_TOLERANCE_KWH ||
        network.storageCapacityKilowattHours === 0
          ? 0
          : (stored * capacity) / network.storageCapacityKilowattHours;
    }
  }
}

/**
 * The heaters of the Machines and Rovers that aren't Broken or plugged in to
 * any of the given networks, as they may be parked on one before the Night
 * ends.
 */
function unpluggedHeaterKilowatts(
  state: CampaignState,
  networks: readonly PowerNetwork[],
): number {
  return everyDriven(state)
    .filter(
      (driven) =>
        !isDrivenBroken(driven) &&
        !networks.some((network) =>
          network.heated.some((heated) => bodyOf(heated) === bodyOf(driven)),
        ),
    )
    .reduce((sum, driven) => sum + drivenSpec(driven).heaterKilowatts, 0);
}

/**
 * The Plants running on and off at Night, by the latest game-minute's power
 * (see `supplyPower`), given whether it was Night: at most one on each
 * network. What a network's Plants must leave stored counts heaters not
 * plugged in, which draw nothing, so what is to spare grows, by less than a
 * Plant draws. Once it has nearly run out, the Plant that draws least, the
 * earlier commissioned of any that draw the same, runs each time a game-minute
 * of its draw has built up, and stands idle in between; what it spends never
 * builds up enough for any other. A Night load that is off frees power too,
 * but only with less stored than the reserve, so never anything to spare. It
 * can only say so by looking ahead, as each game-minute's power is decided
 * with no memory of the one before.
 */
export function plantsRunningOnAndOff(
  state: CampaignState,
  night: boolean,
): ReadonlySet<StructureState> {
  const onAndOff = new Set<StructureState>();
  if (!night) return onAndOff;
  const now = readLunation(state.elapsedMinutes, catalogue.lunation);
  const nightMinutesAfter = now.part === "night" ? now.minutesRemaining : 0;
  const networks = powerNetworks(state);
  const unpluggedHeaters = unpluggedHeaterKilowatts(state, networks);
  for (const network of networks) {
    const least = network.structures
      .filter(
        (plant) =>
          isPlant(plant) &&
          !drawsAsAStructure(plant) &&
          !isBroken(plant) &&
          !(plant.switchedOff && plant.batch === undefined) &&
          (plant.powered || plant.plantStop?.reason === "night"),
      )
      .reduce<StructureState | undefined>(
        (best, plant) =>
          best === undefined ||
          plantDrawKilowatts(plant) < plantDrawKilowatts(best)
            ? plant
            : best,
        undefined,
      );
    if (least === undefined) continue;
    const draw = plantDrawKilowatts(least);
    const spare =
      network.storedKilowattHours -
      keptFromPlants(network, unpluggedHeaters, nightMinutesAfter);
    if (
      unpluggedHeaters > 0 &&
      unpluggedHeaters < draw &&
      spare >= -ENERGY_TOLERANCE_KWH &&
      spare < draw / 60
    ) {
      onAndOff.add(least);
    }
  }
  return onAndOff;
}

/**
 * The Night loads, lights and telescopes, that switched themselves off to
 * save power during the latest game-minute (see `supplyPower`), given
 * whether it was Night.
 */
export function nightLoadsSavingPower(
  state: CampaignState,
  night: boolean,
): StructureState[] {
  return night
    ? state.structures.filter(
        (structure) =>
          hasNightLoad(structure) && structure.powered && !structure.lit,
      )
    : [];
}

/**
 * Says when the lights on a network start switching themselves off to save
 * power, once the game-minute's power has been supplied: the first time
 * any of them does, with none of them off to save power the game-minute
 * before, given the ids of those that were then.
 */
export function watchLights(
  state: CampaignState,
  night: boolean,
  savingBefore: ReadonlySet<string>,
): GameEvent[] {
  const saving = nightLoadsSavingPower(state, night).filter(isLight);
  return structureNetworks(state).flatMap((network) => {
    const off = saving.filter((light) => network.structures.includes(light));
    return off.length === 0 || off.some((light) => savingBefore.has(light.id))
      ? []
      : [
          {
            kind: "lights-switched-off" as const,
            atMinute: state.elapsedMinutes,
            structureIds: off.map((light) => light.id),
          },
        ];
  });
}

/**
 * The order a network supplies its Structures in: the Habitat the Mission
 * Director lives in first, occupied vaults, other Habitats, other Structures and finally trials,
 * each in the order they were commissioned.
 */
export function supplyOrder(
  state: CampaignState,
  structures: readonly StructureState[],
): StructureState[] {
  const rank = (structure: StructureState) => {
    if (livesIn(state, structure.id)) return 0;
    if (structure.vault?.occupiedBerths) return 1;
    if (structure.vault?.trialBerths) return 4;
    return isHabitat(structure) ? 2 : 3;
  };
  // Sorting is stable, so each group keeps the order of commissioning.
  return [...structures].sort((a, b) => rank(a) - rank(b));
}

/**
 * How many game-minutes a network's stored energy lasts, following the
 * Daylight and Night ahead of it; or undefined if it has no storage or its
 * stored energy doesn't run out within the next few Lunations.
 */
export function minutesUntilEmpty(
  network: PowerNetwork,
  elapsedMinutes: number,
): number | undefined {
  const capacity = network.storageCapacityKilowattHours;
  if (capacity === 0) return undefined;
  let stored = network.storedKilowattHours;
  for (const part of partsAhead(elapsedMinutes, FORECAST_LUNATION_PARTS)) {
    const generated = part.daylight ? network.daylightGenerationKilowatts : 0;
    const perMinute =
      (generated - partConsumptionKilowatts(network, part, stored)) / 60;
    if (perMinute < 0) {
      const minutes = Math.max(
        Math.ceil((stored - ENERGY_TOLERANCE_KWH) / -perMinute),
        0,
      );
      if (minutes <= part.minutes) return part.start + minutes;
    }
    stored = Math.min(Math.max(stored + perMinute * part.minutes, 0), capacity);
  }
  return undefined;
}

/**
 * How many game-minutes until a Habitat supplied first on its network goes
 * without power, following the Daylight and Night ahead: once what is
 * generated and stored can no longer cover all it draws in a game-minute.
 * Undefined if that doesn't happen within the next few Lunations.
 */
export function minutesUntilPowerLost(
  network: PowerNetwork,
  habitat: StructureState,
  elapsedMinutes: number,
): number | undefined {
  let stored = network.storedKilowattHours;
  for (const part of partsAhead(elapsedMinutes, FORECAST_LUNATION_PARTS)) {
    const generated = part.daylight ? network.daylightGenerationKilowatts : 0;
    const consumption = partConsumptionKilowatts(network, part, stored);
    // What has to be left in storage at the start of a game-minute for the
    // Habitat to have power in it, on top of what is generated.
    const needed =
      (drawKilowatts(habitat, part.daylight, true) - generated) / 60;
    if (needed > ENERGY_TOLERANCE_KWH) {
      // Storage falls by the network's shortfall each game-minute (the
      // network draws at least what the Habitat does, so there is one) until
      // it can't cover the Habitat; any last part-minute goes to the rest.
      const shortfall = (consumption - generated) / 60;
      const minutesPowered =
        stored < needed - ENERGY_TOLERANCE_KWH
          ? 0
          : Math.floor((stored - needed + ENERGY_TOLERANCE_KWH) / shortfall) +
            1;
      if (minutesPowered < part.minutes) {
        return part.start + minutesPowered + 1;
      }
    }
    stored = Math.min(
      Math.max(stored + ((generated - consumption) / 60) * part.minutes, 0),
      network.storageCapacityKilowattHours,
    );
  }
  return undefined;
}

/**
 * What a network draws on average through a part of the Lunation ahead,
 * apart from its Plants, given the energy stored as it starts. In Daylight
 * no Night load is on. At Night everything else draws all the time, and
 * the Night loads only the energy beyond what everything else needs through the
 * rest of the Night and the reserve after it (see `supplyPower`): with
 * none to spare they stay off all through it, and with some to spare they
 * take no more than that, so that the energy stored never runs out during
 * the part on their account.
 */
export function partConsumptionKilowatts(
  network: PowerNetwork,
  part: { daylight: boolean; minutes: number },
  storedKilowattHours: number,
): number {
  if (part.daylight) return network.daylightConsumptionKilowatts;
  const spare = storedKilowattHours - keptFromNightLoads(network, part.minutes);
  return (
    restOfNetworkAtNight(network) +
    Math.min(
      network.nightLoadKilowatts,
      (Math.max(spare, 0) * 60) / part.minutes,
    )
  );
}

/**
 * The energy a network's Night loads leave stored at Night: what everything else
 * on it draws through the given game-minutes of Night left and the data
 * catalogue's reserve after them.
 */
function keptFromNightLoads(
  network: PowerNetwork,
  nightMinutesLeft: number,
): number {
  return (
    (restOfNetworkAtNight(network) *
      (nightMinutesLeft + catalogue.nightReserveHours * 60)) /
    60
  );
}

/**
 * The energy a network's Plants may draw in a game-minute of Daylight, given
 * what is left once everything else has drawn and the game-minutes of
 * Daylight after it: as much as, drawn every game-minute from now on while
 * what is generated and drawn stays as it is, still leaves the battery banks
 * full the data catalogue's margin before Night falls (see
 * `daylightChargeMarginHours`). With no more Daylight than the margin left,
 * that is only what the banks can't store; with them full, everything the
 * network generates beyond what it draws. Negative if the banks would not
 * be full in time even without the Plants.
 */
function spareInDaylight(
  network: PowerNetwork,
  left: number,
  daylightMinutesLeft: number,
): number {
  const minutes = Math.max(
    daylightMinutesLeft - catalogue.daylightChargeMarginHours * 60,
    0,
  );
  // What each game-minute adds to what is stored, before the Plants draw.
  const surplus = left - network.storedKilowattHours;
  // A Plant's draw this game-minute and in each of those ahead of the margin
  // all have to come out of what fills the banks by then.
  return (
    (left - network.storageCapacityKilowattHours + surplus * minutes) /
    (1 + minutes)
  );
}

/**
 * The energy a network's Plants leave stored at Night: what everything else
 * on it, Night loads included, and the given heaters of Machines and Rovers not
 * yet plugged in, draw through the given game-minutes of Night left and
 * the data catalogue's reserve after them.
 */
function keptFromPlants(
  network: PowerNetwork,
  unpluggedHeaterKilowatts: number,
  nightMinutesLeft: number,
): number {
  return (
    ((network.nightConsumptionKilowatts + unpluggedHeaterKilowatts) *
      (nightMinutesLeft + catalogue.nightReserveHours * 60)) /
    60
  );
}

/** What everything on a network but its Night loads draws at Night, apart from its Plants. */
function restOfNetworkAtNight(network: PowerNetwork): number {
  return network.nightConsumptionKilowatts - network.nightLoadKilowatts;
}

/**
 * Whether a Structure has a Night load, which draws power only at Night,
 * while it is on, and switches itself off to save power: a light, or a
 * telescope, that isn't Broken.
 */
function hasNightLoad(structure: StructureState): boolean {
  return workingPower(structure).nightDrawKilowatts > 0;
}

/** Whether a Structure is a light, a Night load that lights the ground round it. */
function isLight(structure: StructureState): boolean {
  return (
    hasNightLoad(structure) &&
    (findStructureType(structure.structureTypeId)?.lightRadiusMetres ?? 0) > 0
  );
}

function isHabitat(structure: StructureState): boolean {
  return findStructureType(structure.structureTypeId)?.habitat === true;
}

/**
 * What a Structure draws in the given part of the Lunation, with or without any
 * Night load, which may be off.
 */
export function drawKilowatts(
  structure: StructureState,
  daylight: boolean,
  nightLoad: boolean,
): number {
  const power = workingPower(structure);
  if (daylight) return power.drawKilowatts + (power.daylightDrawKilowatts ?? 0);
  return (
    power.drawKilowatts +
    (power.nightUpkeepKilowatts ?? 0) +
    (nightLoad ? power.nightDrawKilowatts : 0)
  );
}

/**
 * Whether a Plant draws its power as a Structure and a Night load do, rather than
 * as a recipe does: a Greenhouse, an automated experiments lab or an infrared
 * telescope.
 */
function drawsAsAStructure(
  structure: Pick<StructureState, "structureTypeId">,
): boolean {
  return (
    isGreenhouse(structure) ||
    isExperimentsLab(structure) ||
    isInfraredTelescope(structure)
  );
}

/**
 * Whether a Plant that draws as a Structure does draws no power for now: something
 * it is kept clear of is near, or it has finished its last batch and starts no
 * other, as it is switched off, or it is an automated experiments lab that has
 * found no Research Task running to speed up, or an infrared telescope that has
 * found too little propellant for a batch. It looks again each game-minute.
 */
function isIdle(
  structure: Pick<
    StructureState,
    "structureTypeId" | "switchedOff" | "batch" | "plantStop"
  >,
): boolean {
  if (structure.switchedOff && facility(structure.structureTypeId)) return true;
  if (!drawsAsAStructure(structure)) return false;
  const reason = structure.plantStop?.reason;
  if (reason === "too-close") return true;
  return (
    structure.batch === undefined &&
    (structure.switchedOff ||
      reason === "no-research-task" ||
      (reason === "no-input" && isInfraredTelescope(structure)))
  );
}

type Power = StructureType["power"];

const noPower: Power = {
  generationKilowatts: 0,
  storageKilowattHours: 0,
  drawKilowatts: 0,
  nightDrawKilowatts: 0,
};

function powerOf(structureTypeId: string): Power {
  return findStructureType(structureTypeId)?.power ?? noPower;
}

/**
 * What a Structure does on the power network: it generates and stores less
 * as its performance falls with its Condition, a solar array generates less
 * under a Dust coating, and it does nothing once it is Broken, or a Greenhouse
 * or an automated experiments lab once it is idle (see `isIdle`). What it draws
 * doesn't change until then.
 */
function workingPower(structure: StructureState): Power {
  // The mass driver competes for spare power only, outside fixed demand.
  if (
    structure.structureTypeId === "mass-driver" ||
    isBroken(structure) ||
    isIdle(structure)
  )
    return noPower;
  const power = powerOf(structure.structureTypeId);
  const vault = structure.vault;
  if (vault)
    return {
      ...power,
      drawKilowatts: vaultDrawKilowatts(
        vault.occupiedBerths || vault.trialBerths,
      ),
    };
  // Most Structures neither generate nor store, and this is asked of each of
  // them many times a game-minute.
  if (power.generationKilowatts === 0 && power.storageKilowattHours === 0) {
    return power;
  }
  const performance = structurePerformance(structure);
  return {
    ...power,
    generationKilowatts:
      power.generationKilowatts * performance * outputUnderCoating(structure),
    storageKilowattHours: power.storageKilowattHours * performance,
  };
}
