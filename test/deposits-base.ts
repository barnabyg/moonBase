import { catalogue } from "../src/catalogue";
import {
  findStructureType,
  loadCampaign,
  type Campaign,
  type DepositSnapshot,
  type GameEvent,
  type GroundPosition,
} from "../src/simulation";
import {
  addComponents,
  fillStocks,
  freshSaveWith,
  stockOf,
} from "./try-scenarios/save-editing";

// A base that prospects, finds a Deposit and builds on it (#351), for the
// simulation test and the end-to-end spec of Deposits, which both play it
// through the simulation interface.

/** The recipe an extraction plant gains by a Deposit on. */
export const RICHER_RECIPE = "metals-and-silicon";

/** How far from the Deposit's centre its solar array is built, in metres. */
const ARRAY_OFFSET_METRES = 12;

function load(text: string): Campaign {
  const loaded = loadCampaign(text);
  if (!loaded.ok) throw new Error(loaded.message);
  return loaded.campaign;
}

/**
 * A Campaign an hour in that can send Prospecting, with the Components for a
 * solar array and an extraction plant to build on what it finds, a full stock
 * of Regolith, and the Mission Director's stocks full.
 */
export function prospectingBaseSave(): string {
  const componentsOf = (id: string) => findStructureType(id)?.components ?? [];
  return freshSaveWith((state) => {
    state.unlockedDesignIds.push("prospecting-expeditions");
    addComponents(state, [
      ...componentsOf("solar-array"),
      ...componentsOf("extraction-plant"),
      { componentId: catalogue.maintenance.spareComponentId, count: 30 },
    ]);
    stockOf(
      state,
      catalogue.digging.resourceId,
      catalogue.digging.fullKilograms,
    );
    fillStocks(state);
  });
}

/** Sends an Expedition of a type and plays on until it is back, returning what it reported. */
export function sendExpedition(campaign: Campaign, typeId: string): GameEvent {
  const started = campaign.startExpedition(typeId);
  if (!started.ok) throw new Error(started.message);
  for (let hours = 0; hours < 40 * 24; hours++) {
    const back = campaign
      .advance(60)
      .find(
        ({ kind }) =>
          kind === "expedition-returned" || kind === "survey-returned",
      );
    if (back !== undefined) return back;
  }
  throw new Error("The Expedition never came back.");
}

/** Where `depositPlantSave` builds on a Deposit: the plant at its centre, the array beside it. */
export function depositPlantSites(deposit: Pick<DepositSnapshot, "position">): {
  readonly plant: GroundPosition;
  readonly array: GroundPosition;
} {
  return {
    plant: { ...deposit.position },
    array: {
      x: deposit.position.x + ARRAY_OFFSET_METRES,
      y: deposit.position.y,
    },
  };
}

/**
 * The base of `prospectingBaseSave` once Prospecting for metals has come back
 * with a metals Deposit found, and a solar array and an extraction plant have
 * been built on it: the plant at the Deposit's centre, set to metals and
 * silicon and running, an hour into a batch in Daylight.
 */
export function depositPlantSave(): string {
  const campaign = load(prospectingBaseSave());
  sendExpedition(campaign, "prospecting-metals");
  const [deposit] = campaign.snapshot().deposits;
  if (deposit === undefined) throw new Error("No Deposit was found.");
  const sites = depositPlantSites(deposit);
  for (const [structureTypeId, position] of [
    ["solar-array", sites.array],
    ["extraction-plant", sites.plant],
  ] as const) {
    const planned = campaign.planConstruction({ structureTypeId, position });
    if (!planned.ok) throw new Error(planned.message);
  }
  for (let hours = 0; campaign.snapshot().constructions.length > 0; hours++) {
    if (hours > 80 * 24) throw new Error("The plant was never built.");
    campaign.advance(60);
  }
  const plantOf = () =>
    campaign
      .snapshot()
      .structures.find(
        ({ structureTypeId }) => structureTypeId === "extraction-plant",
      );
  const plant = plantOf();
  if (plant === undefined) throw new Error("expected an extraction plant");
  const set = campaign.setPlantRecipe(plant.id, RICHER_RECIPE);
  if (!set.ok) throw new Error(set.message);
  // A batch it had started for oxygen finishes first, and between batches it
  // has none, so this steps a game-minute at a time to the middle of one.
  for (let minutes = 0; ; minutes++) {
    if (minutes > 40 * 24 * 60) throw new Error("The plant never ran.");
    const now = plantOf()?.plant;
    if (
      now?.running === true &&
      now.batch?.recipeId === RICHER_RECIPE &&
      now.batch.minutesLeft === 30
    ) {
      break;
    }
    campaign.advance(1);
  }
  return campaign.save();
}
