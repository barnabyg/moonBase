import {
  catalogue,
  type DepositKind,
  type GroundPosition,
  type ResourceRef,
} from "../catalogue";
import type { CampaignState } from "./campaign";
import type { StructureState } from "./construction";
import {
  drawPlaceFromLander,
  metresBetween,
  PLACE_TRIES,
  siteClearOfDepositsMetres,
  standsWhollyWithin,
} from "./observing-sites";
import { seedRandom } from "./random";

// Deposits (ADR-0014, #351): each Survey finds the next missing Deposit.
// An extraction plant standing wholly on one
// makes more of that resource (see `depositFactor`). They sit beside observing
// sites, with a list of their own, and share only what is the same for both:
// how a place is drawn and what standing wholly within one means. Where a
// Deposit lies is drawn from the Campaign's generator, but from a copy of it, so
// that finding one leaves the hazards to come as they were.

/** A discovered Deposit. */
export interface DepositState {
  /** Its kind, in the data catalogue. */
  kindId: string;
  /** The centre of its circle. */
  position: GroundPosition;
}

/** A found Deposit, as the player sees it. */
export interface DepositSnapshot {
  readonly kindId: string;
  readonly label: string;
  /** The bulk resource a Plant standing on it makes more of. */
  readonly resourceId: string;
  readonly position: GroundPosition;
  readonly radiusMetres: number;
  /** How far its centre is from the Lander, in metres. */
  readonly fromLanderMetres: number;
}

/**
 * Sets a Deposit's draws apart from an observing site's, which are seeded from
 * the same generator: without it the two would lie in the same direction from
 * the Lander.
 */
const DRAWS_APART = 0x6465706f;

/** The kind of Deposit with this id; a kind gone from the catalogue is refused on loading. */
export function depositKind(kindId: string): DepositKind | undefined {
  return catalogue.expeditions.deposits.kinds.find(({ id }) => id === kindId);
}

/** Whether a Deposit suits a type of Structure: an extraction plant, of either size. */
export function isSuitedToDeposits(structureTypeId: string): boolean {
  return catalogue.expeditions.deposits.plants.some(
    (plant) => plant.structureTypeId === structureTypeId,
  );
}

/** Surveys discover one missing Deposit at a time, in catalogue order. */
export function nextSurveyDeposit(
  found: readonly Pick<DepositState, "kindId">[],
): DepositKind | undefined {
  return catalogue.expeditions.deposits.kinds.find(
    (kind) => !found.some((d) => d.kindId === kind.id),
  );
}

/**
 * A Survey finds the next undiscovered Deposit. Old journeys already in flight
 * still discover their own resource. It is kept clear of the
 * other Deposit, and of the observing sites found before it (see
 * `siteClearOfDepositsMetres`), as far as the tries for a place allow.
 */
export function findDeposit(
  state: CampaignState,
  legacyRoute?: string,
): DepositState | undefined {
  const { kinds, radiusMetres, fromLanderMetres } =
    catalogue.expeditions.deposits;
  const kind =
    legacyRoute === undefined
      ? nextSurveyDeposit(state.deposits)
      : kinds.find(
          (k) =>
            k.expeditionTypeId === legacyRoute &&
            !state.deposits.some((d) => d.kindId === k.id),
        );
  if (kind === undefined) return undefined;
  const index = kinds.indexOf(kind);
  const { a, b, c, d } = state.random;
  const draws = seedRandom((a ^ b ^ c ^ d ^ (DRAWS_APART + index)) >>> 0);
  const lander = state.lander.position;
  let position: GroundPosition = lander;
  for (let tries = 0; tries < PLACE_TRIES; tries++) {
    position = drawPlaceFromLander(draws, lander, fromLanderMetres);
    const clear =
      state.deposits.every(
        (found) => metresBetween(found.position, position) >= 2 * radiusMetres,
      ) &&
      state.observingSites.every(
        (site) =>
          metresBetween(site.position, position) >=
          siteClearOfDepositsMetres(site.kindId),
      );
    if (clear) break;
  }
  const deposit = { kindId: kind.id, position };
  state.deposits.push(deposit);
  return deposit;
}

/**
 * The found Deposits a Structure stands wholly on, if Deposits suit its type
 * (see `isSuitedToDeposits`): none for any other Structure, or one that stands
 * on none. Deposits are found clear of one another, so it is one at most unless
 * no clear place could be found.
 */
export function depositsUnder<Deposit extends DepositState>(
  deposits: readonly Deposit[],
  structure: Pick<StructureState, "structureTypeId" | "position">,
): Deposit[] {
  if (deposits.length === 0 || !isSuitedToDeposits(structure.structureTypeId)) {
    return [];
  }
  const { radiusMetres } = catalogue.expeditions.deposits;
  return deposits.filter((deposit) =>
    standsWhollyWithin({ position: deposit.position, radiusMetres }, structure),
  );
}

/**
 * How many times as much of a resource a Plant makes for where it stands: half
 * as much again, as the catalogue has it, of the resource of a Deposit it stands
 * wholly on, while it works the recipe the catalogue names for its type, else
 * as usual. What the recipe takes in, its power and everything else it makes
 * are as they were.
 */
export function depositFactor(
  deposits: readonly DepositState[],
  structure: Pick<StructureState, "structureTypeId" | "position">,
  recipeId: string,
  resource: ResourceRef,
): number {
  if (deposits.length === 0 || resource.kind !== "bulk-resource") return 1;
  const { plants, makesMoreBy } = catalogue.expeditions.deposits;
  const gains = plants.some(
    (plant) =>
      plant.structureTypeId === structure.structureTypeId &&
      plant.recipeId === recipeId,
  );
  if (!gains) return 1;
  return depositsUnder(deposits, structure).some(
    ({ kindId }) => depositKind(kindId)?.resourceId === resource.resourceId,
  )
    ? 1 + makesMoreBy
    : 1;
}

export function readDeposits(state: CampaignState): DepositSnapshot[] {
  const { radiusMetres } = catalogue.expeditions.deposits;
  const lander = state.lander.position;
  return state.deposits.flatMap((deposit) => {
    const kind = depositKind(deposit.kindId);
    if (kind === undefined) return [];
    return [
      {
        kindId: kind.id,
        label: kind.label,
        resourceId: kind.resourceId,
        position: { ...deposit.position },
        radiusMetres,
        fromLanderMetres: metresBetween(deposit.position, lander),
      },
    ];
  });
}
