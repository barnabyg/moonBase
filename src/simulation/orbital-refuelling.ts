import { catalogue } from "../catalogue";
import { addBulk, bulkInStock } from "./bulk-resources";
import type { CampaignState } from "./campaign";
import { MINUTES_PER_EARTH_DAY } from "./clock";
import type { GameEvent } from "./events";
import { propellantKeptForTheLander } from "./exports";
import { storageLimitKilograms } from "./storage-limits";

export interface RefuellingState {
  firstOpening: number;
  lastFulfilled?: number | undefined;
}

const offer = catalogue.orbitalRefuelling;
const interval = offer.intervalDays * MINUTES_PER_EARTH_DAY;
const duration = offer.durationDays * MINUTES_PER_EARTH_DAY;

export function validRefuelling(state: CampaignState): boolean {
  const schedule = state.orbitalRefuelling;
  if (!schedule) return true;
  const { firstOpening, lastFulfilled } = schedule;
  return (
    state.unlockedDesignIds.includes(offer.designId) &&
    firstOpening <= state.elapsedMinutes &&
    (lastFulfilled === undefined ||
      (lastFulfilled >= firstOpening &&
        lastFulfilled <= state.elapsedMinutes &&
        (lastFulfilled - firstOpening) % interval === 0))
  );
}

/** Windows are derived from Campaign time. Passing one costs nothing and never interrupts Skip. */
export function readRefuelling(state: CampaignState) {
  const schedule = state.orbitalRefuelling;
  if (!schedule) return undefined;
  const now = state.elapsedMinutes;
  const opened = now - ((now - schedule.firstOpening) % interval);
  const closes = opened + duration;
  const status: "open" | "fulfilled" | "closed" =
    schedule.lastFulfilled === opened
      ? "fulfilled"
      : now < closes
        ? "open"
        : "closed";
  const { resourceId } = catalogue.lander.propellant;
  const stock = bulkInStock(state, resourceId);
  const reservedKilograms = propellantKeptForTheLander(state);
  const freeKilograms = Math.max(0, stock - reservedKilograms);
  const required = offer.kilograms + reservedKilograms;
  const capacity =
    storageLimitKilograms(state, { kind: "bulk-resource", resourceId }) ?? 0;
  return {
    opened,
    closes,
    nextOpening: opened + interval,
    status,
    reservedKilograms,
    freeKilograms,
    shortfallKilograms: Math.max(0, required - stock),
    // A Broken plant may leave usable stock above the current limit.
    capacityShortfallKilograms:
      stock >= required ? 0 : Math.max(0, required - capacity),
    remainingFreeKilograms: Math.max(0, freeKilograms - offer.kilograms),
  } as const;
}

export type RefuellingResult =
  | {
      readonly ok: true;
      readonly event: Extract<GameEvent, { kind: "tanker-refuelled" }>;
    }
  | { readonly ok: false; readonly message: string };

export function refuelTanker(state: CampaignState): RefuellingResult {
  const window = readRefuelling(state);
  if (!window || !state.orbitalRefuelling || window.status !== "open")
    return { ok: false, message: "There is no open refuelling offer." };
  if (window.shortfallKilograms > 0)
    return {
      ok: false,
      message: "There is too little free propellant for this offer.",
    };
  addBulk(state, catalogue.lander.propellant.resourceId, -offer.kilograms);
  state.fundingMillionDollars += offer.paymentMillionDollars;
  state.orbitalRefuelling.lastFulfilled = window.opened;
  return {
    ok: true,
    event: {
      kind: "tanker-refuelled",
      atMinute: state.elapsedMinutes,
      kilograms: offer.kilograms,
      earnedMillionDollars: offer.paymentMillionDollars,
    },
  };
}
