import { catalogue } from "../catalogue";
import {
  depositKind,
  depositsUnder,
  findStructureType,
  isSuitedToDeposits,
  type DepositSnapshot,
  type GroundPosition,
} from "../simulation";
import { listInWords } from "./format";
import { inSentence, resourceLabel, structureLabel } from "./labels";

// What the player reads of Deposits (#351): the places Prospecting finds, where
// an extraction plant makes more of a resource.

const { kinds, makesMoreBy, plants } = catalogue.expeditions.deposits;

/** How much more of its resource a Plant on a Deposit makes, for example "50%". */
export function formatDepositGain(): string {
  return `${Math.round(makesMoreBy * 100)}%`;
}

/** The name of a kind of Deposit in a sentence, for example "metals Deposit". */
export function depositName(kindId: string): string {
  return `${resourceOf(kindId)} Deposit`;
}

/** The resource a kind of Deposit is richer in, in a sentence, for example "metals". */
function resourceOf(kindId: string): string {
  return inSentence(resourceLabel(depositKind(kindId)?.resourceId ?? kindId));
}

/**
 * The Plants a Deposit suits, in words with their article, for example "an
 * extraction plant or a large extraction plant".
 */
export function plantsSuited(): string {
  return plants
    .map(({ structureTypeId }) =>
      withArticle(inSentence(structureLabel(structureTypeId))),
    )
    .join(" or ");
}

function withArticle(name: string): string {
  return `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;
}

/**
 * When a Plant on a Deposit gains by it, for example "while it runs for metals
 * and silicon": the recipes the catalogue names for the Plants a Deposit suits.
 */
export function whileItRunsFor(): string {
  const labels = [
    ...new Set(
      plants.map(({ structureTypeId, recipeId }) =>
        inSentence(
          findStructureType(structureTypeId)?.recipes?.find(
            ({ id }) => id === recipeId,
          )?.label ?? recipeId,
        ),
      ),
    ),
  ];
  return `while it runs for ${labels.join(" or ")}`;
}

/**
 * Says what Prospecting found, for its notification, for example "found a metals
 * Deposit, where an extraction plant or a large extraction plant makes 50% more
 * metals".
 */
export function formatDepositFound(kindId: string): string {
  return `found a ${depositName(kindId)}, where ${plantsSuited()} makes ${formatDepositGain()} more ${resourceOf(kindId)}`;
}

/**
 * Says what a found Deposit is good for, for the Expeditions screen, for example
 * "Metals Deposit, 180 m from the Lander: an extraction plant or a large
 * extraction plant standing wholly on it makes 50% more metals while it runs for
 * metals and silicon."
 */
export function describeFoundDeposit(deposit: DepositSnapshot): string {
  return `${deposit.label}, ${Math.round(deposit.fromLanderMetres)} m from the Lander: ${plantsSuited()} standing wholly on it makes ${formatDepositGain()} more ${resourceOf(deposit.kindId)} ${whileItRunsFor()}.`;
}

/**
 * Says what the next Expedition of a type back will find as well as its load,
 * for the Expeditions screen, or undefined if it will find nothing: the Deposit
 * that type finds, until it has been found.
 */
export function describeNextDeposit(
  expeditionTypeId: string,
  found: readonly DepositSnapshot[],
): string | undefined {
  const next = kinds.find(
    (kind) =>
      kind.expeditionTypeId === expeditionTypeId &&
      !found.some(({ kindId }) => kindId === kind.id),
  );
  return next === undefined
    ? undefined
    : `The first one back also finds a ${depositName(next.id)}, where ${plantsSuited()} makes ${formatDepositGain()} more ${resourceOf(next.id)}.`;
}

/**
 * Says whether a Plant at a position stands on a Deposit, for its pop-up and the
 * build menu's hint, for example "making 50% more metals on the metals Deposit,
 * while it runs for metals and silicon", "not wholly on the metals Deposit,
 * 180 m from the Lander", or "no Deposit found yet: Prospecting finds one";
 * undefined for a Structure that no Deposit suits. What it gains comes first, as
 * the pop-up shows only the start of a long line.
 */
export function formatDepositFor(
  structureTypeId: string,
  position: GroundPosition,
  deposits: readonly DepositSnapshot[],
): string | undefined {
  if (!isSuitedToDeposits(structureTypeId)) return undefined;
  if (deposits.length === 0) {
    return "no Deposit found yet: Prospecting finds one";
  }
  const under = depositsUnder(deposits, { structureTypeId, position });
  if (under.length === 0) {
    return `not wholly on ${deposits
      .map(
        ({ kindId, fromLanderMetres }) =>
          `the ${depositName(kindId)}, ${Math.round(fromLanderMetres)} m from the Lander`,
      )
      .join(", or ")}`;
  }
  return `making ${formatDepositGain()} more ${listInWords(under.map(({ kindId }) => resourceOf(kindId)))} on ${listInWords(under.map(({ kindId }) => `the ${depositName(kindId)}`))}, ${whileItRunsFor()}`;
}
