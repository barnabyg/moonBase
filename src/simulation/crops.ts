import { qualified } from "./university";
import { gardenAt, nutrientPacks, gardenSupplyProblem } from "./garden";
import { recordResult } from "./undertakings";
import { residentMinutes } from "./robot-expedition";
import { catalogue } from "../catalogue";
import type { CampaignState } from "./campaign";
import { MINUTES_PER_EARTH_DAY } from "./clock";
import { findStructureType, type StructureState } from "./construction";
import { structurePerformance } from "./condition";
import type { GameEvent, GreenhouseRoundLoss } from "./events";
import { crewWorkFactor } from "./crew-supplies";
import { readJobs, minutesToday, availability } from "./crew-jobs";
import { readFood } from "./food";
import type { VaultResult } from "./vault";

export type CropMode = "science" | keyof typeof catalogue.food.yields;
export type Timing = "now" | "confirm" | "next";
export interface Crop {
  mode: CropMode;
  next?: CropMode | undefined;
  careMinutes: number;
}
export function fitCropKit(state: CampaignState, id: string): VaultResult {
  const s = state.structures.find((s) => s.id === id);
  if (
    state.ended ||
    !s ||
    !findStructureType(s.structureTypeId)?.growing ||
    s.crop
  )
    return {
      ok: false,
      message: "Choose a Greenhouse or growing hall without a cultivation kit.",
    };
  if (!state.food?.kits)
    return {
      ok: false,
      message: "Import a cultivation kit in Launch manifest under Supplies.",
    };
  state.food.kits--;
  s.crop = { mode: "science", careMinutes: 0 };
  return { ok: true };
}
export function chooseCrop(
  state: CampaignState,
  id: string,
  mode: CropMode,
  timing: Timing,
): VaultResult {
  const s = state.structures.find((s) => s.id === id);
  if (state.ended || !s?.crop)
    return { ok: false, message: "Fit a cultivation kit first." };
  if (mode === s.crop.mode) {
    s.crop.next = undefined;
    return { ok: true };
  }
  if (s.growingMinutes > 0) {
    if (timing === "next") {
      s.crop.next = mode;
      return { ok: true };
    }
    if (timing !== "confirm")
      return {
        ok: false,
        message:
          "Changing now loses the current round. Confirm or choose the next round.",
      };
  }
  s.crop.next = mode;
  nextRound(s, s.crop);
  return { ok: true };
}
export function nextRound(s: StructureState, crop: Crop) {
  s.growingMinutes = 0;
  crop.mode = crop.next ?? crop.mode;
  crop.next = undefined;
  crop.careMinutes = 0;
}
export function cropYield(
  type: string,
  mode: keyof typeof catalogue.food.yields,
) {
  const rules = catalogue.food;
  return (
    rules.yields[mode] * (type === "growing-hall" ? rules.hallMultiplier : 1)
  );
}

/** Conditional date at current performance and rations, with one botanist every shift.
 * Each shift adds care faster than growth uses it, so supplied minutes form one
 * continuous block from the start of each day. No future imports or crops assumed. */
export function projectHarvest(
  state: CampaignState,
  s: StructureState,
  food: ReturnType<typeof readFood>,
  jobs = readJobs(state),
  startMinute = state.elapsedMinutes,
) {
  const crop = s.crop;
  if (!crop || crop.mode === "science") return undefined;
  const garden = gardenAt(state, s.id);
  const packs = nutrientPacks(garden);
  const kilograms = cropYield(s.structureTypeId, crop.mode) * packs;
  const residents = state.crew?.residents ?? [];
  const half = state.crew?.halfRations;
  const job = jobs.find((j) => j.id === s.id);
  const botanist =
    residents.find((p) => job?.workers.includes(p.id)) ??
    residents.find(
      (p) =>
        qualified(p, "botanist") &&
        availability(p, state.elapsedMinutes) !== "incapacitated" &&
        (!p.reservation || p.reservation === s.id),
    );
  const day = MINUTES_PER_EARTH_DAY;
  const shift = catalogue.crew.shiftMinutes;
  let worked = 0;
  let remaining = Math.ceil(
    (catalogue.food.cropDays * day - s.growingMinutes) /
      (structurePerformance(s) || 1) -
      1e-9,
  );
  let atMinute = startMinute;
  let care = crop.careMinutes;
  let today = shift - (botanist ? minutesToday(botanist, startMinute) : 0);
  while (remaining > 0) {
    const span = day - (atMinute % day);
    const duration = Math.min(today, span);
    const current = (botanist?.work?.productiveMinutes ?? 0) + worked;
    const first = Math.min(duration, shift - (current % shift));
    const factor = (extra: number) =>
      botanist
        ? crewWorkFactor(state, botanist, extra)
        : half
          ? catalogue.crew.halfRationWorkFactor
          : 1;
    const effort =
      first * factor(worked) + (duration - first) * factor(worked + first);
    worked += duration;
    const supplied = Math.min(day + duration, care + (effort * day) / shift);
    const grown = Math.min(span, supplied);
    if (remaining <= grown) {
      atMinute += Math.ceil(remaining - 1e-9);
      break;
    }
    remaining -= grown;
    care = Math.max(0, supplied - span);
    atMinute += span;
    today = shift;
  }
  const demand =
    (residentMinutes(state, atMinute - state.elapsedMinutes) / day) *
    catalogue.food.perResidentDayKilograms *
    (half ? 0.5 : 1);
  const before = Math.max(0, food.kilograms - demand);
  const lost = Math.min(
    kilograms,
    Math.max(0, before + kilograms - food.capacityKilograms),
  );
  const needs =
    !s.growingMinutes && food.nutrients < packs
      ? "Wait for waste processing or import Nutrients in Supplies."
      : s.switchedOff
        ? "Switch on to restart."
        : !s.powered
          ? "Restore water, power and Condition."
          : !botanist
            ? "Book a fit botanist or release a reservation."
            : !job?.target ||
                !state.crew?.jobs?.some((g) => g.id === "botanist" && g.target)
              ? "Assign one botanist in Crew jobs and check the workplace limit."
              : !job.workers.length &&
                  availability(botanist, state.elapsedMinutes) !== "resting"
                ? "Reserve a botanist here under Crew jobs."
                : undefined;
  return {
    kilograms,
    before,
    lost,
    atMinute,
    needs: (garden && gardenSupplyProblem(state)) ?? needs,
    shortfall: Math.max(0, demand - food.kilograms),
  };
}

/** All edible varieties take the same time. Compare an immediate switch with
 * waiting for the current round, assuming a botanist free at sowing. */
export function cropPreviews(
  state: CampaignState,
  s: StructureState,
  food: ReturnType<typeof readFood>,
  jobs: ReturnType<typeof readJobs>,
) {
  const harvest = projectHarvest(state, s, food, jobs);
  const growing = findStructureType(s.structureTypeId)?.growing;
  if (!growing) return { harvest };
  const end =
    harvest?.atMinute ??
    state.elapsedMinutes +
      Math.ceil(
        (growing.lengthHours * 60 - s.growingMinutes) /
          (structurePerformance(s) || 1),
      );
  const newRound: StructureState = {
    ...s,
    growingMinutes: 0,
    crop: { mode: "staple", careMinutes: 0 },
  };
  const date = (start: number) =>
    projectHarvest(state, newRound, food, jobs, start)?.atMinute;
  const immediate = date(state.elapsedMinutes);
  const queued = s.growingMinutes ? date(end) : immediate;
  return {
    harvest,
    cropDates: {
      immediate,
      queued,
      packs: nutrientPacks(gardenAt(state, s.id)),
    },
  };
}

/** Earliest conditional harvest, gross of any overflow at that time. */
export function nextHarvest(state: CampaignState) {
  const edible = state.structures.filter(
    (s) => s.crop && s.crop.mode !== "science",
  );
  if (!edible.length) return undefined;
  const jobs = readJobs(state),
    food = readFood(state);
  return edible
    .map((s) => projectHarvest(state, s, food, jobs))
    .filter((h) => h && !h.needs)
    .sort((a, b) => (a?.atMinute ?? Infinity) - (b?.atMinute ?? Infinity))[0];
}
export function runCrop(
  state: CampaignState,
  s: StructureState,
  crop: Crop,
  rate: number,
  reason: GreenhouseRoundLoss | undefined,
  loseHarvest = false,
): GameEvent[] {
  const food = state.food;
  if (!food || crop.mode === "science") return [];
  const rules = catalogue.food;
  const garden = gardenAt(state, s.id);
  const packs = nutrientPacks(garden);
  const supply = garden && gardenSupplyProblem(state);
  const yieldKg = cropYield(s.structureTypeId, crop.mode) * packs;
  const atMinute = state.elapsedMinutes;
  if (!s.powered || supply) {
    if ((!reason && !supply) || !s.growingMinutes) return [];
    nextRound(s, crop);
    return [
      {
        kind: "crew-danger",
        atMinute,
        message: `Lost ${yieldKg} kg crop (${supply ?? reason}).${crop.mode === "experimental" ? " No crop evidence." : ""} Check the Greenhouse or growing hall for the new date and supplies.`,
      },
    ];
  }
  if (!s.growingMinutes) {
    if ((food.nutrients ?? 0) < packs || !rate) return [];
    food.nutrients = (food.nutrients ?? 0) - packs;
  }
  // One full shift prepares a day's growth. Rest uses that care without booking another worker.
  crop.careMinutes +=
    (rate * MINUTES_PER_EARTH_DAY) / catalogue.crew.shiftMinutes;
  const growth = Math.min(1, crop.careMinutes);
  crop.careMinutes = Math.min(MINUTES_PER_EARTH_DAY, crop.careMinutes - growth);
  s.growingMinutes += growth * structurePerformance(s);
  if (s.growingMinutes < rules.cropDays * MINUTES_PER_EARTH_DAY - 1e-9)
    return [];
  const kept = Math.min(
    loseHarvest ? 0 : yieldKg,
    Math.max(0, readFood(state).capacityKilograms - food.kilograms),
  );
  if (kept > 0) {
    if (garden) recordResult(state, garden);
    if (crop.mode === "experimental")
      food.cropEvidence = (food.cropEvidence ?? 0) + 1;
    if (crop.mode === "fresh") food.freshHarvestMinute = atMinute;
    food.recentVarieties = [...(food.recentVarieties ?? []), crop.mode].slice(
      -3,
    );
  }
  food.kilograms += kept;
  food.harvestedKilograms = (food.harvestedKilograms ?? 0) + kept;
  nextRound(s, crop);
  return [
    {
      kind: "food-harvested",
      atMinute,
      structureId: s.id,
      kept,
      lost: yieldKg - kept,
    },
  ];
}
