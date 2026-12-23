import { catalogue, type OutpostExpedition } from "../catalogue";
import { addBulk, bulkInStock } from "./bulk-resources";
import type { CampaignState } from "./campaign";
import { MINUTES_PER_EARTH_DAY } from "./clock";
import type { GameEvent } from "./events";
import { propellantKeptForTheLander } from "./exports";
import { designLabel } from "./tech-tree";
import { freeMetals } from "./workshop";

export interface OutpostState {
  typeId: string;
  delivered: number;
  commissionedAtMinute?: number | undefined;
  nextPaymentMinute?: number | undefined;
  reserve?: boolean | undefined;
}

const facilities = catalogue.expeditions.types.filter(
  (t): t is OutpostExpedition => t.kind === "outpost",
);
const { resupply } = catalogue.expeditions;
const period = resupply.periodEarthDays * MINUTES_PER_EARTH_DAY;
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
  const commissioned = current?.commissionedAtMinute !== undefined;
  const nextPaymentMinute = current?.nextPaymentMinute;
  const reserve = current?.reserve ?? false;
  const freight = commissioned ? resupply : type;
  const metals = load(freight.metalsKg, freeMetals(state));
  const propellant = load(
    freight.propellantKg,
    bulkInStock(state, catalogue.lander.propellant.resourceId) -
      propellantKeptForTheLander(state),
  );
  const missing = prerequisites(state, type);
  const stage = stages[delivered];
  const refusal = missing.length
    ? "Needs " + missing.join(" and ") + "."
    : inTransit
      ? "A load is already on the way."
      : reserve
        ? "One period is already in reserve."
        : metals.short || propellant.short
          ? "Too little free stock for this load."
          : undefined;
  return {
    typeId: type.id,
    delivered,
    stages,
    stage,
    commissionedAtMinute: current?.commissionedAtMinute,
    nextPaymentMinute,
    suppliedUntilMinute:
      nextPaymentMinute === undefined
        ? undefined
        : nextPaymentMinute + (reserve ? period : 0),
    reserve,
    recurring: type.recurring,
    idle: commissioned && nextPaymentMinute === undefined,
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
export function towLoad(
  state: CampaignState,
  offer: ReturnType<typeof forecastOutpost>,
) {
  addBulk(state, "metals", -offer.metals.required);
  addBulk(
    state,
    catalogue.lander.propellant.resourceId,
    -offer.propellant.required,
  );
}

export function settleOutposts(state: CampaignState, events: GameEvent[]) {
  for (const site of state.outposts) {
    if (site.nextPaymentMinute !== state.elapsedMinutes) continue;
    const type = facilities.find((t) => t.id === site.typeId);
    if (!type) throw Error("Unknown Outpost");
    const { science, funding } = type.recurring;
    state.science += science;
    state.fundingMillionDollars += funding;
    site.nextPaymentMinute = site.reserve
      ? state.elapsedMinutes + period
      : undefined;
    site.reserve = false;
    events.push({
      kind: "outpost-paid",
      atMinute: state.elapsedMinutes,
      label: type.label,
      science,
      funding,
    });
  }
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
  if (site.commissionedAtMinute !== undefined) {
    if (site.nextPaymentMinute === undefined)
      site.nextPaymentMinute = atMinute + period;
    else site.reserve = true;
    return {
      kind: "outpost-delivered",
      atMinute,
      label: type.label,
      stage: "Resupply",
      science: 0,
      funding: 0,
    };
  }
  const stage = stages[site.delivered];
  if (!stage) throw Error("Missing Outpost stage");
  site.delivered++;
  const complete = site.delivered === stages.length;
  if (complete) {
    site.commissionedAtMinute = atMinute;
    site.nextPaymentMinute = atMinute + period;
  }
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

/** A commissioned site always earns its included period unless it already expired. */
function validSchedule(site: OutpostState, now: number) {
  const { commissionedAtMinute: start, nextPaymentMinute: due, reserve } = site;
  if (start === undefined) return due === undefined && !reserve;
  if (start > now) return false;
  const first = start + period;
  if (now < first) return due === first;
  return due === undefined
    ? !reserve
    : due > now && due <= now + period && due >= first + period;
}

/** Each facility has one freight slot, shared by a delivery in transit and a stored reserve. */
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
      !validSchedule(site, state.elapsedMinutes)
    )
      return false;
  }
  if (
    state.expeditions.some(
      (e) => e.resupply && !facilities.some((t) => t.id === e.typeId),
    )
  )
    return false;
  for (const type of facilities) {
    const current = saved.find((p) => p.typeId === type.id);
    const trips = state.expeditions.filter((e) => e.typeId === type.id);
    const [trip] = trips;
    if (
      trip &&
      (trips.length > 1 ||
        trip.recalled ||
        state.crew?.residents.some((p) => p.fieldRoverId === trip.roverId) ||
        prerequisites(state, type).length ||
        current?.reserve ||
        !!trip.resupply !== (current?.commissionedAtMinute !== undefined))
    )
      return false;
  }
  return true;
}
