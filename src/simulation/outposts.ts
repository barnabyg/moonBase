import { catalogue, type OutpostExpedition } from "../catalogue";
import { addBulk, bulkInStock } from "./bulk-resources";
import type { CampaignState } from "./campaign";
import type { GameEvent } from "./events";
import { propellantKeptForTheLander } from "./exports";
import { designLabel } from "./tech-tree";
import { freeMetals } from "./workshop";

export interface OutpostState {
  typeId: string;
  delivered: number;
  commissionedAtMinute?: number | undefined;
}

const facilities = catalogue.expeditions.types.filter(
  (t): t is OutpostExpedition => t.kind === "outpost",
);
const stages = ["Foundation", "Installation", "Commissioning"] as const;

function prerequisites(state: CampaignState, type: OutpostExpedition) {
  const missing = [type.designId, ...(type.alsoNeedsDesignIds ?? [])].flatMap(
    (id) =>
      id && !state.unlockedDesignIds.includes(id) ? [designLabel(id)] : [],
  );
  if (!state.surveyedLandmarkIds.includes(type.landmarkId))
    missing.push("Landmark survey");
  return missing;
}

function load(required: number, available: number) {
  return {
    required,
    free: Math.max(0, available),
    short: Math.max(0, required - available),
    remaining: Math.max(0, available - required),
  };
}

export function forecastOutpost(state: CampaignState, type: OutpostExpedition) {
  const current = state.outposts.find((p) => p.typeId === type.id);
  const delivered = current?.delivered ?? 0;
  const inTransit = state.expeditions.some((e) => e.typeId === type.id);
  const metals = load(type.metalsKg, freeMetals(state));
  const propellant = load(
    type.propellantKg,
    bulkInStock(state, catalogue.lander.propellant.resourceId) -
      propellantKeptForTheLander(state),
  );
  const missing = prerequisites(state, type);
  const stage = stages[delivered];
  const refusal = missing.length
    ? "Needs " + missing.join(" and ") + "."
    : inTransit
      ? "A load is already on the way."
      : !stage
        ? "Already commissioned."
        : metals.short || propellant.short
          ? "Too little free stock for this load."
          : undefined;
  return {
    typeId: type.id,
    delivered,
    stages,
    stage,
    commissionedAtMinute: current?.commissionedAtMinute,
    inTransit,
    missing,
    metals,
    propellant,
    refusal,
  } as const;
}

export function readOutposts(state: CampaignState) {
  return facilities.map((t) => forecastOutpost(state, t));
}

/** Only after all stock and fleet checks. The Expedition owns this load until unloading. */
export function towLoad(state: CampaignState, type: OutpostExpedition) {
  addBulk(state, "metals", -type.metalsKg);
  addBulk(state, catalogue.lander.propellant.resourceId, -type.propellantKg);
}

export function unloadOutpost(
  state: CampaignState,
  type: OutpostExpedition,
  atMinute: number,
): GameEvent {
  let site = state.outposts.find((p) => p.typeId === type.id);
  if (!site) {
    site = { typeId: type.id, delivered: 0 };
    state.outposts.push(site);
  }
  const stage = stages[site.delivered];
  if (!stage) throw Error("Outpost already commissioned");
  site.delivered++;
  const complete = site.delivered === stages.length;
  if (complete) site.commissionedAtMinute = atMinute;
  const { science, funding } = complete
    ? type.commissioning
    : { science: 0, funding: 0 };
  state.science += science;
  state.fundingMillionDollars += funding;
  return {
    kind: "outpost-delivered",
    atMinute,
    label: type.label,
    stage,
    science,
    funding,
  };
}

/** A trip in progress is always the next undelivered stage of its own site. */
export function validOutposts(state: CampaignState) {
  const saved = state.outposts;
  if (new Set(saved.map((p) => p.typeId)).size !== saved.length) return false;
  for (const site of saved) {
    const type = facilities.find((t) => t.id === site.typeId);
    if (
      !type ||
      prerequisites(state, type).length ||
      site.delivered < 1 ||
      site.delivered > stages.length ||
      (site.delivered === stages.length) !==
        (site.commissionedAtMinute !== undefined) ||
      (site.commissionedAtMinute !== undefined &&
        site.commissionedAtMinute > state.elapsedMinutes)
    )
      return false;
  }
  for (const type of facilities) {
    const trips = state.expeditions.filter((e) => e.typeId === type.id);
    const [trip] = trips;
    if (
      trip &&
      (trips.length > 1 ||
        trip.recalled ||
        state.crew?.residents.some((p) => p.fieldRoverId === trip.roverId) ||
        prerequisites(state, type).length ||
        saved.some(
          (p) => p.typeId === type.id && p.commissionedAtMinute !== undefined,
        ))
    )
      return false;
  }
  return true;
}
