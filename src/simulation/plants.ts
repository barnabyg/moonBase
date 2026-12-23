import type { GameEvent } from "./events";
import {
  freeMetals,
  orderProblem,
  stopOrders,
  workshopForecast,
} from "./workshop";
import { facility } from "../catalogue/community";
import { fabricationProblem, recordProduction } from "./fabrication";
import {
  batchHoursOf,
  catalogue,
  componentOutputs,
  resourceOutputs,
  type PlantRecipe,
  type ResourceFlow,
  type ResourceRef,
  inSentence,
} from "../catalogue";
import type { CampaignState } from "./campaign";
import { structurePerformance } from "./condition";
import { depositFactor } from "./deposits";
import {
  isBroken,
  type StructureState,
  findStructureType,
} from "./construction";
import {
  kilogramsAboveReserve,
  crewReserveKilograms,
  reserveKilograms,
} from "./life-support-reserve";
import { propellantKeptForTheLander } from "./exports";
import { structuresInTheWay } from "./keep-clear";
import { readLunation } from "./lunation";
import { recordLifeSupport, recordSpareComponents } from "./self-sufficiency";
import { addToStock, inStock } from "./stockpile";
import {
  addWithinLimit,
  amountOf,
  isSameResource,
  spaceKilograms,
  storageLimitKilograms,
} from "./storage-limits";

/**
 * How many game-minutes of work at full performance a batch of a recipe
 * takes: a game-hour of it, unless it says longer.
 */
function batchMinutes(recipe: PlantRecipe): number {
  return batchHoursOf(recipe) * 60;
}

/** A batch a Plant has started and not yet finished. */
export interface PlantBatch {
  purified?: boolean | undefined;
  /** Additional fraction of resource yield earned while a qualified engineer attended. */
  bonus?: number | undefined;
  /** The recipe it took the batch's inputs for, which it finishes it with. */
  recipeId: string;
  /** Game-minutes of work done on it at full performance: less at a lower Condition. */
  minutesWorked: number;
}

/** Why a Plant didn't run during the latest game-minute. */
export type PlantStop =
  | { readonly reason: "no-engineer" }
  | { readonly reason: "broken" }
  /**
   * It has no batch started and too little of one of its inputs to start
   * one: the first in its recipe it is short of. Of a life support stock,
   * that means too little above the Mission Director's reserve.
   */
  | { readonly reason: "no-input"; readonly resource: ResourceRef }
  /**
   * It has no batch started, and none of what it makes has room for a batch's
   * worth, beyond what the batches under way will make: the first in its recipe.
   * It starts none until there is.
   */
  | { readonly reason: "output-full"; readonly resource: ResourceRef }
  /**
   * It was Night, and its network's battery banks held no more than
   * everything else on it needs through the Night and the reserve after it.
   */
  | { readonly reason: "night" }
  /** Its network had no power to spare for it in Daylight. */
  | { readonly reason: "no-power" }
  /**
   * The player has switched it off, and it has no batch started: it
   * starts none until it is switched on again.
   */
  | { readonly reason: "switched-off" }
  /**
   * It was switched off between batches, and the player has switched it
   * on since: it starts its next batch as soon as it can.
   */
  | { readonly reason: "switched-on" }
  /**
   * It is an automated experiments lab with no batch started, and no Research
   * Task is running for it to speed up: it starts none, and draws no power, until
   * one is.
   */
  | { readonly reason: "no-research-task" }
  /**
   * It works only at Night, as an infrared telescope does, and it is Daylight: a
   * batch it has started waits for the Night.
   */
  | { readonly reason: "daylight" }
  /**
   * A Structure of the kind it is kept clear of stands within its radius (see
   * `structuresInTheWay`): it does nothing, and draws no power, until there is
   * none. A batch it has started waits.
   */
  | { readonly reason: "too-close" };

/** Why a Plant isn't running, as the player sees it. */
export type PlantStopSnapshot =
  | Exclude<PlantStop, { readonly reason: "no-input" | "output-full" }>
  | {
      readonly reason: "output-full";
      readonly resource: ResourceRef;
      /** How much of it the base has. */
      readonly kilograms: number;
      /** How much of it the base can hold. */
      readonly limitKilograms: number;
    }
  | {
      readonly reason: "no-input";
      readonly resource: ResourceRef;
      /** How much of it the base has, up to what a batch needs. */
      readonly kilograms: number;
      /** How much of it a batch needs. */
      readonly kilogramsNeeded: number;
    }
  /**
   * It has too little of a life support stock to start a batch and leave the
   * Mission Director's reserve: saved as `no-input`, as a stock's shortage
   * always comes to this.
   */
  | {
      readonly reason: "reserve";
      readonly resource: ResourceRef;
      /** How much of it the base has, up to what the Plant waits for. */
      readonly kilograms: number;
      /** What the Plant waits for: a batch's worth above the reserve. */
      readonly kilogramsNeeded: number;
      /** How much of it is kept for the Mission Director. */
      readonly reserveKilograms: number;
    };

/** Whether a Plant is running, why not if it isn't, and how far its batch has got. */
export interface PlantSnapshot {
  readonly workshop?: ReturnType<typeof workshopForecast>;
  /** Advanced filter fitted for subsequent batches. */
  readonly purified?: boolean;
  /** Whether it worked on a batch during the latest game-minute. */
  readonly running: boolean;
  readonly stoppedFor: PlantStopSnapshot | undefined;
  /**
   * Set if it is running a game-minute at a time at Night on what little is
   * freed, so that `running` and `stoppedFor` alternate from one to the next
   * (see `plantsRunningOnAndOff`).
   */
  readonly runningOnAndOff?: true;
  /**
   * The batch it has started and not finished, with the game-minutes of
   * work left on it as fast as its Condition allows; undefined between
   * batches.
   */
  readonly batch:
    { readonly recipeId: string; readonly minutesLeft: number } | undefined;
  /**
   * What it makes more of through filtration or a Deposit, with the recipe it
   * is working, each with how many times as much (see `depositFactor`); left
   * out for a Plant that gains by none.
   */
  readonly makesMore?: readonly {
    readonly resource: ResourceRef;
    readonly times: number;
  }[];
}

export type SetRecipeRefusal =
  "unknown-structure" | "not-a-plant" | "unknown-recipe" | "campaign-ended";

export type SetRecipeResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: SetRecipeRefusal;
      /** The reason in words the player can read. */
      readonly message: string;
    };

/** Whether to switch a Plant off or on. */
export type PlantSwitchSetting = "on" | "off";

export type SwitchPlantRefusal =
  "unknown-structure" | "not-a-plant" | "campaign-ended";

export type SwitchPlantResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: SwitchPlantRefusal;
      /** The reason in words the player can read. */
      readonly message: string;
    };

/** The recipes a type of Structure can run, the default first: none unless it is a Plant. */
export function recipesOf(structureTypeId: string): readonly PlantRecipe[] {
  return findStructureType(structureTypeId)?.recipes ?? [];
}

/**
 * The recipe a Structure is set to run, if it is a Plant: the one chosen
 * for it, or else its default. A batch it has started goes on with the
 * recipe it was started with (see `workingRecipeOf`).
 */
export function recipeOf(
  structure: Pick<StructureState, "structureTypeId" | "recipeId">,
): PlantRecipe | undefined {
  return findRecipe(structure.structureTypeId, structure.recipeId);
}

/** A type of Structure's recipe of the given id, or else its default. */
function findRecipe(
  structureTypeId: string,
  recipeId: string | undefined,
): PlantRecipe | undefined {
  const recipes = recipesOf(structureTypeId);
  return recipes.find((recipe) => recipe.id === recipeId) ?? recipes[0];
}

/** The recipe a Plant is working with: its batch's, while it has one, or else the one it is set to. */
export function workingRecipeOf(
  structure: Pick<StructureState, "structureTypeId" | "recipeId"> & {
    readonly batch: Pick<PlantBatch, "recipeId"> | undefined;
  },
): PlantRecipe | undefined {
  return findRecipe(
    structure.structureTypeId,
    structure.batch === undefined
      ? structure.recipeId
      : structure.batch.recipeId,
  );
}

/** The recipe a newly commissioned Structure runs: its type's default, if it is a Plant. */
export function defaultRecipeId(structureTypeId: string): string | undefined {
  return recipesOf(structureTypeId)[0]?.id;
}

export function isPlant(structure: Pick<StructureState, "structureTypeId">) {
  return recipesOf(structure.structureTypeId).length > 0;
}

/**
 * Has a commissioned Plant run one of its type's recipes from its next
 * batch on, in place of the one it runs now: a batch it has started it
 * finishes with the recipe it took the inputs for. It is a setting, so no
 * Robot works on it. A Structure that isn't a commissioned Plant, or a
 * recipe its type doesn't have, is refused with the reason.
 */
export function setPlantRecipe(
  state: CampaignState,
  structureId: string,
  recipeId: string,
  quantity?: number,
): SetRecipeResult {
  const structure = state.structures.find(
    (candidate) => candidate.id === structureId,
  );
  if (structure === undefined) {
    return refuse(
      "unknown-structure",
      `There is no commissioned Structure "${structureId}".`,
    );
  }
  const label = labelOf(structure.structureTypeId);
  const recipes = recipesOf(structure.structureTypeId);
  if (recipes.length === 0) {
    return refuse(
      "not-a-plant",
      `The ${label} isn't a Plant, so it runs no recipe.`,
    );
  }
  if (!recipes.some((recipe) => recipe.id === recipeId)) {
    const choices = recipes.map((recipe) => recipe.label);
    const last = choices.pop() ?? "";
    const can =
      choices.length === 0 ? last : `${choices.join(", ")} or ${last}`;
    return refuse(
      "unknown-recipe",
      `The ${label} has no recipe "${recipeId}". It can run ${can}.`,
    );
  }
  if (recipeId === "thin-film-panels") {
    const problem = fabricationProblem(state);
    if (problem) return refuse("unknown-recipe", problem);
  }
  if (structure.structureTypeId === "workshop") {
    if (recipeId !== "spare-components") {
      const problem = orderProblem(state, structure, recipeId, quantity);
      if (problem) return refuse("unknown-recipe", problem);
      structure.workshopRemaining = quantity;
      structure.switchedOff = false;
    } else if (structure.workshopRemaining) {
      stopOrders(structure);
    }
  }
  structure.recipeId = recipeId;
  // Why it waited may not hold for the new recipe.
  structure.plantStop = undefined;
  return { ok: true };
}

/**
 * Switches a commissioned Plant off or on. Switched off, it starts no new
 * batch, so it takes no inputs and draws no power once any batch it has
 * started is finished, and its share of its network's spare power goes to
 * the Plants after it. Switched on, it starts its next batch as soon as it
 * can. It is a setting, so no Robot works on it. Community facilities use the same
 * switch and stop serving at once. Other Structures are refused.
 */
export function switchPlant(
  state: CampaignState,
  structureId: string,
  setting: PlantSwitchSetting,
): SwitchPlantResult {
  const structure = state.structures.find(
    (candidate) => candidate.id === structureId,
  );
  if (structure === undefined) {
    return refuse(
      "unknown-structure",
      `There is no commissioned Structure "${structureId}".`,
    );
  }
  if (
    !isPlant(structure) &&
    !facility(structure.structureTypeId) &&
    structure.structureTypeId !== "mass-driver"
  ) {
    return refuse(
      "not-a-plant",
      `The ${labelOf(structure.structureTypeId)} isn't a Plant, so it can't be switched off or on.`,
    );
  }
  structure.switchedOff = setting === "off";
  if (structure.switchedOff && structure.structureTypeId === "mass-driver")
    structure.powered = false;
  // Switched off, it says so at once (see `readPlant`), and any other
  // reason it had still holds once it is switched on again. Only being
  // switched off no longer does: until it next tries to run, it is
  // switched on, and what it will wait for, if anything, isn't known.
  if (
    !structure.switchedOff &&
    structure.plantStop?.reason === "switched-off"
  ) {
    structure.plantStop = { reason: "switched-on" };
  }
  return { ok: true };
}

function labelOf(structureTypeId: string): string {
  const label = findStructureType(structureTypeId)?.label;
  return label === undefined ? structureTypeId : inSentence(label);
}

/** A refusal of a command to a Plant, with the reason in words the player can read. */
function refuse<Reason extends SetRecipeRefusal | SwitchPlantRefusal>(
  reason: Reason,
  message: string,
): { readonly ok: false; readonly reason: Reason; readonly message: string } {
  return { ok: false, reason, message };
}

/** How many kilograms of a resource a batch of a recipe takes in or puts out. */
function batchKilograms(recipe: PlantRecipe, flow: ResourceFlow): number {
  return flow.kilogramsPerHour * batchHoursOf(recipe);
}

/**
 * What a Plant makes of each resource in an hour of a recipe, where it stands:
 * the recipe's own rates, with more of a Deposit's resource for a Plant standing
 * wholly on it (see `depositFactor`).
 */
export function outputsOf(
  state: Pick<CampaignState, "deposits">,
  structure: Pick<
    StructureState,
    "structureTypeId" | "position" | "purified"
  > & { batch?: PlantBatch | undefined },
  recipe: PlantRecipe | undefined,
): readonly ResourceFlow[] {
  const flows = resourceOutputs(recipe);
  if (
    recipe?.id === "recover-water" &&
    (structure.batch ? structure.batch.purified : structure.purified)
  )
    return flows.map((flow) => ({
      ...flow,
      kilogramsPerHour: catalogue.crew.purifiedKilograms,
    }));
  if (recipe === undefined || state.deposits.length === 0) return flows;
  return flows.map((flow) => {
    const times = depositFactor(
      state.deposits,
      structure,
      recipe.id,
      flow.resource,
    );
    return times === 1
      ? flow
      : { ...flow, kilogramsPerHour: flow.kilogramsPerHour * times };
  });
}

/** Kilograms too few to count, from rounding in adding up a stock. */
const AMOUNT_TOLERANCE = 1e-9;

/** Game-minutes too few to count, from rounding in adding up work. */
const MINUTE_TOLERANCE = 1e-9;

/**
 * The kilograms of each bulk resource and life support stock that the
 * Plants given power so far in a game-minute will take as they start their
 * batches, so that no two count on the same kilograms, and the room they will
 * need for what those batches make, so that no two count on the same room.
 */
export type BatchClaims = Map<string, number>;

function claimKey(resource: ResourceRef): string {
  return resource.kind === "bulk-resource"
    ? `bulk-resource:${resource.resourceId}`
    : `life-support:${resource.stockId}`;
}

function spaceClaimKey(resource: ResourceRef): string {
  return `space:${claimKey(resource)}`;
}

/**
 * How many kilograms of a resource a Plant may take as it starts a batch: all
 * there is of an ordinary bulk resource, excluding pending metals Exports for
 * Workshop orders. Of propellant, what is above what the
 * Lander needs for the Exports set to load (see `propellantKeptForTheLander`), and
 * of a life support stock what is above the Mission Director's reserve.
 */
function amountToTake(
  state: CampaignState,
  resource: ResourceRef,
  recipe: PlantRecipe,
): number {
  if (
    resource.kind === "bulk-resource" &&
    resource.resourceId === "metals" &&
    recipe.orderOnly
  )
    return freeMetals(state);
  if (resource.kind === "life-support") {
    return kilogramsAboveReserve(state, resource.stockId);
  }
  return resource.resourceId === catalogue.lander.propellant.resourceId
    ? amountOf(state, resource) - propellantKeptForTheLander(state)
    : amountOf(state, resource);
}

/**
 * The first of a recipe's inputs that the base has too little of to start
 * a batch, once what other Plants have claimed is set aside, if any.
 */
function shortInput(
  state: CampaignState,
  recipe: PlantRecipe,
  claims: BatchClaims,
): ResourceRef | undefined {
  return recipe.inputs.find(
    (flow) =>
      amountToTake(state, flow.resource, recipe) -
        (claims.get(claimKey(flow.resource)) ?? 0) <
      batchKilograms(recipe, flow) - AMOUNT_TOLERANCE,
  )?.resource;
}

/** The kilograms of a resource that the batches under way will make as they finish. */
function makingKilograms(state: CampaignState, resource: ResourceRef): number {
  return state.structures.reduce((sum, structure) => {
    const recipe =
      structure.batch === undefined ? undefined : workingRecipeOf(structure);
    if (recipe === undefined) return sum;
    return (
      sum +
      outputsOf(state, structure, recipe)
        .filter((flow) => isSameResource(flow.resource, resource))
        .reduce((total, flow) => total + batchKilograms(recipe, flow), 0)
    );
  }, 0);
}

/**
 * Whether a batch's worth of a recipe's output has room, beyond what the batches
 * under way and the Plants given power so far this game-minute will make.
 */
function hasRoomForBatch(
  state: CampaignState,
  recipe: PlantRecipe,
  flow: ResourceFlow,
  claims: BatchClaims,
): boolean {
  const space = spaceKilograms(state, flow.resource);
  if (space === Infinity) return true;
  return (
    space -
      makingKilograms(state, flow.resource) -
      (claims.get(spaceClaimKey(flow.resource)) ?? 0) >=
    batchKilograms(recipe, flow) - AMOUNT_TOLERANCE
  );
}

/**
 * The first output of a recipe with no room for a batch, if none of its outputs
 * has any: a Plant that makes anything else, Components among them, keeps running
 * so that a full store can't block it, and what doesn't fit is lost.
 */
function fullOutput(
  state: CampaignState,
  structure: StructureState,
  recipe: PlantRecipe,
  claims: BatchClaims,
): ResourceRef | undefined {
  if (
    componentOutputs(recipe).length > 0 ||
    outputsOf(state, structure, recipe).some((flow) =>
      hasRoomForBatch(state, recipe, flow, claims),
    )
  ) {
    return undefined;
  }
  return resourceOutputs(recipe)[0]?.resource;
}

/**
 * Why a commissioned Plant couldn't run whatever power it had, if it
 * couldn't: it is Broken, or something it is kept clear of is near, or it has
 * no batch started and is switched off,
 * or is an automated experiments lab with no Research Task running to speed
 * up, or has too little of an input to start one, beyond what other Plants
 * have claimed this game-minute and any reserve kept of it, or has no room for
 * what it makes. Undefined for any other Structure.
 */
export function plantCantRun(
  state: CampaignState,
  structure: StructureState,
  claims: BatchClaims,
): PlantStop | undefined {
  const recipe = recipeOf(structure);
  if (recipe === undefined) return undefined;
  if (isBroken(structure)) return { reason: "broken" };
  if (
    structuresInTheWay(
      structure.structureTypeId,
      structure.position,
      state.structures,
      structure.id,
    ).length > 0
  ) {
    return { reason: "too-close" };
  }
  if (structure.batch !== undefined) return undefined;
  if (structure.switchedOff) return { reason: "switched-off" };
  if (
    state.researchTask === undefined &&
    findStructureType(structure.structureTypeId)?.speedsResearch !== undefined
  ) {
    return { reason: "no-research-task" };
  }
  const short = shortInput(state, recipe, claims);
  if (short !== undefined) {
    return { reason: "no-input", resource: { ...short } };
  }
  const full = fullOutput(state, structure, recipe, claims);
  return full === undefined
    ? undefined
    : { reason: "output-full", resource: { ...full } };
}

/**
 * Claims the inputs a Plant given power will take as it starts a batch
 * this game-minute, if it has none started.
 */
export function claimBatchInputs(
  state: CampaignState,
  structure: StructureState,
  claims: BatchClaims,
): void {
  if (structure.batch !== undefined) return;
  const recipe = recipeOf(structure);
  if (recipe === undefined) return;
  for (const flow of recipe.inputs) {
    const key = claimKey(flow.resource);
    claims.set(key, (claims.get(key) ?? 0) + batchKilograms(recipe, flow));
  }
  for (const flow of outputsOf(state, structure, recipe)) {
    const key = spaceClaimKey(flow.resource);
    claims.set(key, (claims.get(key) ?? 0) + batchKilograms(recipe, flow));
  }
}

/** The power a Plant draws in a game-minute it runs, in kilowatts. */
export function plantDrawKilowatts(
  structure: Pick<StructureState, "structureTypeId" | "recipeId" | "batch">,
): number {
  return workingRecipeOf(structure)?.drawKilowatts ?? 0;
}

/**
 * Lets every Plant that had power this game-minute work on a batch, as
 * fast as its Condition allows. One with no batch started starts one with
 * the recipe it is set to, taking a batch's inputs from the base's stocks,
 * which it claimed as it was given power (see `supplyPower`). A batch is
 * done after its recipe's length of work at full performance, when its
 * outputs are added to the base's stocks, any Components among them, as far as
 * each stock's limit, what doesn't fit being lost, though still counted as made.
 * A Plant standing wholly on a Deposit makes more of its resource (see
 * `outputsOf`).
 * A batch keeps the work done on it while its Plant has no power, as at Night, or is
 * Broken.
 */
export function runPlants(
  state: CampaignState,
  crewRates: ReadonlyMap<string, number>,
  events?: GameEvent[],
): void {
  for (const structure of state.structures) {
    if (!isPlant(structure) || !structure.powered) continue;
    const rate = crewRates.get(structure.id);
    const advanced = workingRecipeOf(structure)?.id === "thin-film-panels";
    if (advanced && !rate) {
      structure.plantStop = { reason: "no-engineer" };
      continue;
    }
    if (structure.batch === undefined) {
      const recipe = recipeOf(structure);
      if (recipe === undefined) continue;
      for (const flow of recipe.inputs) {
        addWithinLimit(state, flow.resource, -batchKilograms(recipe, flow));
      }
      structure.batch = { recipeId: recipe.id, minutesWorked: 0 };
      if (structure.purified) structure.batch.purified = true;
      // A paid Batch owns its recipe. Stop after it unless the player orders more.
      if (structure.workshopRemaining !== undefined) {
        structure.workshopRemaining -= 1;
        if (structure.workshopRemaining === 0) stopOrders(structure);
      }
    }
    const working = workingRecipeOf(structure);
    const minutes =
      structurePerformance(structure) * (advanced ? (rate ?? 0) : 1);
    if (!advanced && rate && working) {
      const duration = batchMinutes(working);
      const share =
        Math.min(minutes, duration - structure.batch.minutesWorked) / duration;
      structure.batch.bonus =
        (structure.batch.bonus ?? 0) +
        share * rate * catalogue.crew.engineeringBonus;
    }
    structure.batch.minutesWorked += minutes;
    if (
      working === undefined ||
      structure.batch.minutesWorked < batchMinutes(working) - MINUTE_TOLERANCE
    ) {
      continue;
    }
    for (const flow of outputsOf(state, structure, working)) {
      const made =
        batchKilograms(working, flow) * (1 + (structure.batch.bonus ?? 0));
      const kept = addWithinLimit(state, flow.resource, made);
      if (working.id === "recover-oxygen" && state.crew?.oxygenRecovery) {
        state.crew.oxygenRecovery.returnedKilograms += kept;
        for (const input of working.inputs)
          state.crew.oxygenRecovery.processedKilograms += batchKilograms(
            working,
            input,
          );
      }
      if (working.id === "recover-water" && state.crew?.waterRecovery)
        state.crew.waterRecovery.returnedKilograms += kept;
      if (flow.resource.kind === "life-support") {
        recordLifeSupport(state, flow.resource.stockId, { produced: made });
      }
    }
    if (
      structure.structureTypeId === "workshop" ||
      working.id === "array-masts"
    )
      state.furnaceBatch = true;
    const ordered = working.orderOnly;
    if (ordered)
      events?.push({
        kind: "workshop-unit-completed",
        componentId: working.id,
        remaining:
          structure.recipeId === working.id
            ? (structure.workshopRemaining ?? 0)
            : 0,
        atMinute: state.elapsedMinutes,
      });
    if (ordered || structure.structureTypeId === "array-works")
      recordProduction(state, componentOutputs(working));
    addToStock(state, componentOutputs(working));
    recordSpareComponents(state, {
      made: madeInABatch(working, catalogue.maintenance.spareComponentId),
    });
    structure.batch = undefined;
  }
}

/**
 * How many kilograms an hour of a resource the base's Plants are making
 * now: what those that worked on a batch during the latest game-minute,
 * and aren't switched off, make in an hour of their recipes, as fast as
 * their Condition allows.
 */
export function productionPerHour(
  state: CampaignState,
  resource: ResourceRef,
): number {
  return flowPerHour(state, resource, (recipe, structure) =>
    outputsOf(state, structure, recipe),
  );
}

/**
 * How many kilograms an hour of a resource the base's Plants are using up
 * now: what those that worked on a batch during the latest game-minute,
 * and aren't switched off, use in an hour of their recipes, as fast as
 * their Condition allows.
 */
export function consumptionPerHour(
  state: CampaignState,
  resource: ResourceRef,
): number {
  return flowPerHour(state, resource, (recipe) => recipe.inputs);
}

/**
 * How many kilograms of a resource a forecast counts on, for a stock that
 * changes in a batch at a time, so that the forecast runs on smoothly
 * through each batch and never ahead of the stock. Only the Plants that
 * ran during the latest game-minute, and aren't switched off, count, as
 * their rates do (see `countsOnPlant`). What is left of the inputs one
 * took for its batch counts with the stock, as if it used them evenly; its
 * outputs count a batch late, as they come only as the batch finishes:
 * what its batch has made so far, less a whole batch.
 */
export function kilogramsToCountOn(
  state: CampaignState,
  resource: ResourceRef,
): number {
  return state.structures.reduce(
    (sum, structure) => {
      if (!countsOnPlant(structure)) return sum;
      const recipe = workingRecipeOf(structure);
      if (recipe === undefined) return sum;
      const done = batchDone(structure, recipe);
      const kilograms = (flows: readonly ResourceFlow[]) => {
        let total = 0;
        for (const flow of flows) {
          if (isSameResource(flow.resource, resource)) {
            total += batchKilograms(recipe, flow);
          }
        }
        return total;
      };
      const held = structure.batch === undefined ? 0 : 1 - done;
      return (
        sum +
        kilograms(recipe.inputs) * held -
        kilograms(outputsOf(state, structure, recipe)) * (1 - done)
      );
    },
    amountOf(state, resource),
  );
}

/**
 * How much of a Plant's batch is done, from 0 to 1. Just finished, it has no
 * batch: the next one's is still to come.
 */
function batchDone(structure: StructureState, recipe: PlantRecipe): number {
  return structure.batch === undefined
    ? 0
    : Math.min(structure.batch.minutesWorked / batchMinutes(recipe), 1);
}

/**
 * How many of a Component a forecast counts on, as `kilogramsToCountOn` does
 * for a resource: what is in stock, less what the Plants counted on have yet
 * to make of their batches, which come only as each finishes. It needn't be a
 * whole number.
 */
export function componentsToCountOn(
  state: CampaignState,
  componentId: string,
): number {
  return state.structures.reduce(
    (sum, structure) => {
      const recipe = workingRecipeOf(structure);
      if (!countsOnPlant(structure) || recipe === undefined) return sum;
      return (
        sum -
        madeInABatch(recipe, componentId) * (1 - batchDone(structure, recipe))
      );
    },
    inStock(state, componentId),
  );
}

/**
 * How many of a Component an hour the base's Plants are making now, as
 * `productionPerHour` says for a resource.
 */
export function componentsPerHour(
  state: CampaignState,
  componentId: string,
): number {
  return state.structures.reduce((sum, structure) => {
    const recipe = workingRecipeOf(structure);
    if (!countsOnPlant(structure) || recipe === undefined) return sum;
    return (
      sum +
      (madeInABatch(recipe, componentId) / batchHoursOf(recipe)) *
        structurePerformance(structure)
    );
  }, 0);
}

function madeInABatch(recipe: PlantRecipe, componentId: string): number {
  return componentOutputs(recipe)
    .filter((output) => output.componentId === componentId)
    .reduce((total, output) => total + output.count, 0);
}

/**
 * Whether any of the base's Plants will make a Component in the next Daylight:
 * one set to, and neither Broken, switched off nor short of an input. Unlike
 * `isMadeByPlants`, one waiting for an input doesn't count, as how soon it
 * will get some isn't known.
 */
export function isComponentMadeByPlants(
  state: CampaignState,
  componentId: string,
): boolean {
  return state.structures.some((structure) => {
    const recipe = recipeOf(structure);
    return (
      recipe !== undefined &&
      madeInABatch(recipe, componentId) > 0 &&
      !structure.switchedOff &&
      plantCantRun(state, structure, new Map()) === undefined
    );
  });
}

/**
 * Whether the forecasts count on what a Plant makes and uses: only while
 * it runs and isn't switched off. One switched off counts as making
 * nothing even while it finishes its last batch: that batch's outputs join
 * the stocks only as it finishes, so counting none of them never runs a
 * forecast ahead of the stocks.
 */
function countsOnPlant(structure: StructureState): boolean {
  return (
    structure.powered &&
    structure.plantStop?.reason !== "no-engineer" &&
    !structure.switchedOff
  );
}

function flowPerHour(
  state: CampaignState,
  resource: ResourceRef,
  flows: (
    recipe: PlantRecipe,
    structure: StructureState,
  ) => readonly ResourceFlow[],
): number {
  return state.structures.reduce((sum, structure) => {
    if (!countsOnPlant(structure)) return sum;
    const recipe = workingRecipeOf(structure);
    if (recipe === undefined) return sum;
    let moved = 0;
    for (const flow of flows(recipe, structure)) {
      if (isSameResource(flow.resource, resource)) {
        moved += flow.kilogramsPerHour;
      }
    }
    return moved === 0 ? sum : sum + moved * structurePerformance(structure);
  }, 0);
}

/**
 * How many kilograms an hour of a resource the base's Plants could be making
 * now but for having no room for it: what those waiting for it make in an hour
 * of their recipes, as fast as their Condition allows. One that is Broken,
 * switched off or short of an input doesn't say it is waiting for this.
 */
export function waitingForSpacePerHour(
  state: CampaignState,
  resource: ResourceRef,
): number {
  return state.structures.reduce((sum, structure) => {
    if (structure.plantStop?.reason !== "output-full") return sum;
    const moved = outputsOf(state, structure, recipeOf(structure))
      .filter((flow) => isSameResource(flow.resource, resource))
      .reduce((total, flow) => total + flow.kilogramsPerHour, 0);
    return sum + moved * structurePerformance(structure);
  }, 0);
}

/**
 * Whether a resource is being held full by the Plants that make it: one is
 * waiting for room for it, or running with no room for another batch, so that
 * what it makes tops the stock up and no more.
 */
export function isHeldFull(
  state: CampaignState,
  resource: ResourceRef,
): boolean {
  return state.structures.some((structure) => {
    const recipe = workingRecipeOf(structure);
    const flow = outputsOf(state, structure, recipe).find((output) =>
      isSameResource(output.resource, resource),
    );
    if (
      recipe === undefined ||
      flow === undefined ||
      structure.switchedOff ||
      isBroken(structure)
    ) {
      return false;
    }
    if (structure.plantStop?.reason === "output-full") return true;
    return (
      structure.powered && !hasRoomForBatch(state, recipe, flow, new Map())
    );
  });
}

/**
 * Whether any of the base's Plants makes a resource with the recipe it is
 * set to, and isn't Broken or switched off, whether or not it ran during
 * the latest game-minute.
 */
export function isMadeByPlants(
  state: Pick<CampaignState, "structures">,
  resource: ResourceRef,
): boolean {
  return state.structures.some(
    (structure) =>
      !isBroken(structure) &&
      !structure.switchedOff &&
      resourceOutputs(recipeOf(structure)).some((flow) =>
        isSameResource(flow.resource, resource),
      ),
  );
}

/**
 * Whether any of the base's Plants makes a resource (see `isMadeByPlants`) and isn't
 * short of what it makes it from, whether or not it had the power to run during
 * the latest game-minute.
 */
export function isMadeByPlantsWithInputs(
  state: CampaignState,
  resource: ResourceRef,
): boolean {
  return state.structures.some(
    (structure) =>
      structure.plantStop?.reason !== "no-input" &&
      isMadeByPlants({ structures: [structure] }, resource),
  );
}

/**
 * Whether a Plant is running, why not, and how far its batch has got, or
 * undefined for any other Structure.
 */
export function readPlant(
  state: CampaignState,
  structure: StructureState,
): PlantSnapshot | undefined {
  const recipe = recipeOf(structure);
  if (recipe === undefined) return undefined;
  const batch = readBatch(structure);
  const more = {
    ...readMakesMore(state, structure),
    ...(structure.structureTypeId === "workshop"
      ? { workshop: workshopForecast(state, structure) }
      : {}),
    ...(structure.purified ? { purified: true } : {}),
  };
  // Switched off between batches, it starts no other: it says so at once.
  if (
    structure.switchedOff &&
    structure.batch === undefined &&
    !isBroken(structure)
  ) {
    return {
      running: false,
      stoppedFor: { reason: "switched-off" },
      batch,
      ...more,
    };
  }
  if (structure.powered && structure.plantStop?.reason !== "no-engineer") {
    return { running: true, stoppedFor: undefined, batch, ...more };
  }
  return {
    running: false,
    stoppedFor: readStop(
      state,
      recipe,
      structure.plantStop ?? stopOf(state, structure),
    ),
    batch,
    ...more,
  };
}

/** What a Plant makes more of through filtration or a Deposit, with the recipe it is working, if anything. */
function readMakesMore(
  state: CampaignState,
  structure: StructureState,
): Pick<PlantSnapshot, "makesMore"> {
  const recipe = workingRecipeOf(structure);
  if (recipe?.id === "recover-water" && structure.purified) {
    const output = outputsOf(state, structure, recipe)[0];
    const base = resourceOutputs(recipe)[0];
    if (output && base)
      return {
        makesMore: [
          {
            resource: { ...base.resource },
            times: output.kilogramsPerHour / base.kilogramsPerHour,
          },
        ],
      };
  }
  if (recipe === undefined || state.deposits.length === 0) return {};
  const makesMore = resourceOutputs(recipe).flatMap((flow) => {
    const times = depositFactor(
      state.deposits,
      structure,
      recipe.id,
      flow.resource,
    );
    return times === 1 ? [] : [{ resource: { ...flow.resource }, times }];
  });
  return makesMore.length === 0 ? {} : { makesMore };
}

function readBatch(structure: StructureState): PlantSnapshot["batch"] {
  const { batch } = structure;
  if (batch === undefined) return undefined;
  const performance = structurePerformance(structure);
  const recipe = workingRecipeOf(structure);
  const left =
    (recipe === undefined ? 0 : batchMinutes(recipe)) - batch.minutesWorked;
  // Broken, it works at no pace: say what is left at full performance.
  const minutes = performance > 0 ? left / performance : left;
  return {
    recipeId: batch.recipeId,
    minutesLeft: Math.max(Math.ceil(minutes - MINUTE_TOLERANCE), 0),
  };
}

/**
 * Why a Plant isn't running when nothing has said why since its recipe was
 * switched, or since an older save was loaded: from the base as it is now.
 */
function stopOf(state: CampaignState, structure: StructureState): PlantStop {
  const now = readLunation(state.elapsedMinutes, catalogue.lunation);
  return (
    plantCantRun(state, structure, new Map()) ??
    (now.part === "night" ? { reason: "night" } : { reason: "no-power" })
  );
}

function readStop(
  state: CampaignState,
  recipe: PlantRecipe,
  stop: PlantStop,
): PlantStopSnapshot {
  if (stop.reason === "output-full") {
    const kilograms = amountOf(state, stop.resource);
    return {
      reason: "output-full",
      resource: { ...stop.resource },
      kilograms,
      limitKilograms: storageLimitKilograms(state, stop.resource) ?? kilograms,
    };
  }
  if (stop.reason !== "no-input") return { ...stop };
  const flow = recipe.inputs.find((input) =>
    isSameResource(input.resource, stop.resource),
  );
  const needed = flow === undefined ? 0 : batchKilograms(recipe, flow);
  if (stop.resource.kind === "life-support") {
    const reserve =
      reserveKilograms(stop.resource.stockId) +
      crewReserveKilograms(state, stop.resource.stockId);
    return {
      reason: "reserve",
      resource: { ...stop.resource },
      kilograms: Math.min(amountOf(state, stop.resource), reserve + needed),
      kilogramsNeeded: reserve + needed,
      reserveKilograms: reserve,
    };
  }
  return {
    reason: "no-input",
    resource: { ...stop.resource },
    // A Plant later in the game-minute may have made enough since, for it
    // to start a batch in the next one.
    kilograms: Math.min(
      Math.max(amountToTake(state, stop.resource, recipe), 0),
      needed,
    ),
    kilogramsNeeded: needed,
  };
}
