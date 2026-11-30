import {
  catalogue,
  type GroundPosition,
  type ObservingSiteKind,
} from "../catalogue";
import type { CampaignState } from "./campaign";
import { type StructureState, findStructureType } from "./construction";
import { nextFraction, seedRandom, type RandomState } from "./random";
import { isDesignUnlocked } from "./tech-tree";

// Observing sites (ADR-0009, #264): the dark and radio-quiet places a Survey
// finds for the late telescopes. A Survey back once a telescope's Design is
// unlocked finds a site of its kind, the first the base hasn't found, and a
// telescope standing wholly on one works its rounds faster (see
// `siteRoundsFactor`). Where a site lies is drawn from the Campaign's generator,
// but from a copy of it, so that finding one leaves the hazards to come as they
// were.

/** A site a Survey has found. */
export interface ObservingSiteState {
  /** Its kind, in the data catalogue. */
  kindId: string;
  /** The centre of its circle. */
  position: GroundPosition;
}

/** A found site, as the player sees it. */
export interface ObservingSiteSnapshot {
  readonly kindId: string;
  readonly label: string;
  readonly position: GroundPosition;
  readonly radiusMetres: number;
  /** The kind of Structure the telescopes it suits are kept clear of. */
  readonly keptClearOf: ObservingSiteKind["keptClearOf"];
  /** How far its centre is from the Lander, in metres. */
  readonly fromLanderMetres: number;
}

/**
 * How many places are tried for a site clear of those found before, and for a
 * Deposit likewise.
 */
export const PLACE_TRIES = 20;

/**
 * Draws a place evenly over the ground between two distances from the Lander,
 * as a site's centre is drawn, and a Deposit's.
 */
export function drawPlaceFromLander(
  draws: RandomState,
  lander: GroundPosition,
  { least, most }: { readonly least: number; readonly most: number },
): GroundPosition {
  const angle = nextFraction(draws) * 2 * Math.PI;
  const distance = Math.sqrt(
    least * least + nextFraction(draws) * (most * most - least * least),
  );
  return {
    x: lander.x + distance * Math.cos(angle),
    y: lander.y + distance * Math.sin(angle),
  };
}

/** How far apart two places on the ground are, in metres. */
export function metresBetween(a: GroundPosition, b: GroundPosition): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Whether the whole footprint of a Structure of a type at a position stands
 * within a circle on the map, as it must to gain by a site or a Deposit.
 */
export function standsWhollyWithin(
  circle: { readonly position: GroundPosition; readonly radiusMetres: number },
  structure: Pick<StructureState, "structureTypeId" | "position">,
): boolean {
  const type = findStructureType(structure.structureTypeId);
  return (
    type !== undefined &&
    metresBetween(circle.position, structure.position) +
      type.footprintRadiusMetres <=
      circle.radiusMetres
  );
}

/**
 * How far a site of a kind and a Deposit are kept apart, centre to centre
 * (ADR-0014): far enough that a Plant standing anywhere on the Deposit is
 * outside the radius the telescopes the site suits must be kept clear within,
 * wherever on the site they stand.
 */
export function siteClearOfDepositsMetres(kindId: string): number {
  const keptClearWithin = catalogue.structureTypes
    .filter((type) => observingSiteKindFor(type.id)?.id === kindId)
    .reduce(
      (most, type) => Math.max(most, type.keepClear?.radiusMetres ?? 0),
      0,
    );
  return (
    catalogue.expeditions.observingSites.radiusMetres +
    catalogue.expeditions.deposits.radiusMetres +
    keptClearWithin
  );
}

/** The kind of site with this id; a kind gone from the catalogue is refused on loading. */
export function observingSiteKind(
  kindId: string,
): ObservingSiteKind | undefined {
  return catalogue.expeditions.observingSites.kinds.find(
    ({ id }) => id === kindId,
  );
}

/**
 * The kind of site that suits a type of Structure: one that earns Science by
 * rounds, as a telescope does, and is kept clear of what the kind is clear of.
 * Undefined for any other, an antenna field among them.
 */
export function observingSiteKindFor(
  structureTypeId: string,
): ObservingSiteKind | undefined {
  const type = findStructureType(structureTypeId);
  if (
    type === undefined ||
    (type.observingRounds === undefined && type.radioArray === undefined)
  ) {
    return undefined;
  }
  return catalogue.expeditions.observingSites.kinds.find(
    ({ keptClearOf }) => keptClearOf === type.keepClear?.of,
  );
}

/**
 * Finds a site, as a Survey comes back: the first kind whose Design is unlocked
 * and that the base hasn't found, if any.
 */
export function findObservingSite(
  state: CampaignState,
): ObservingSiteState | undefined {
  const { kinds, radiusMetres, fromLanderMetres } =
    catalogue.expeditions.observingSites;
  const index = kinds.findIndex(
    (kind) =>
      isDesignUnlocked(state, kind.designId) &&
      !state.observingSites.some(({ kindId }) => kindId === kind.id),
  );
  const kind = kinds[index];
  if (kind === undefined) return undefined;
  const { a, b, c, d } = state.random;
  const draws = seedRandom((a ^ b ^ c ^ d ^ (index + 1)) >>> 0);
  const lander = state.lander.position;
  const clearOfDeposits = siteClearOfDepositsMetres(kind.id);
  let position: GroundPosition = lander;
  for (let tries = 0; tries < PLACE_TRIES; tries++) {
    position = drawPlaceFromLander(draws, lander, fromLanderMetres);
    // Clear of the other site, and of any Deposit found before it. With no
    // Deposit found, a site lies where it did before there were any.
    const clear =
      state.observingSites.every(
        (found) => metresBetween(found.position, position) >= 2 * radiusMetres,
      ) &&
      state.deposits.every(
        (found) => metresBetween(found.position, position) >= clearOfDeposits,
      );
    if (clear) break;
  }
  const site = { kindId: kind.id, position };
  state.observingSites.push(site);
  return site;
}

/**
 * The found site a Structure stands wholly on, of the kind that suits it (see
 * `observingSiteKindFor`). Undefined for a Structure no kind suits, or one that
 * stands on no such site.
 */
export function observingSiteUnder(
  sites: readonly ObservingSiteState[],
  structure: Pick<StructureState, "structureTypeId" | "position">,
): ObservingSiteState | undefined {
  const kind = observingSiteKindFor(structure.structureTypeId);
  if (kind === undefined) return undefined;
  const { radiusMetres } = catalogue.expeditions.observingSites;
  return sites.find(
    (site) =>
      site.kindId === kind.id &&
      standsWhollyWithin({ position: site.position, radiusMetres }, structure),
  );
}

/**
 * How much faster a telescope works its rounds for where it stands: half as fast
 * again, as the catalogue has it, on a site that suits it, else as usual.
 */
export function siteRoundsFactor(
  state: CampaignState,
  structure: Pick<StructureState, "structureTypeId" | "position">,
): number {
  return observingSiteUnder(state.observingSites, structure) === undefined
    ? 1
    : 1 + catalogue.expeditions.observingSites.roundsFasterBy;
}

export function readObservingSites(
  state: CampaignState,
): ObservingSiteSnapshot[] {
  const { radiusMetres } = catalogue.expeditions.observingSites;
  const lander = state.lander.position;
  return state.observingSites.flatMap((site) => {
    const kind = observingSiteKind(site.kindId);
    if (kind === undefined) return [];
    return [
      {
        kindId: kind.id,
        label: kind.label,
        position: { ...site.position },
        radiusMetres,
        keptClearOf: kind.keptClearOf,
        fromLanderMetres: metresBetween(site.position, lander),
      },
    ];
  });
}
