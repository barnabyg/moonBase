import { catalogue } from "../catalogue";
import type { CampaignState } from "./campaign";

const rules = catalogue.food.recovery;
const empty = { wasteKg: 0, overflowKg: 0, minutes: 0, packsMade: 0 };
export type NutrientRecovery = typeof empty;
type Food = NonNullable<CampaignState["food"]>;

export function collectOrganics(food: Food, eatenKg: number) {
  if (!eatenKg) return;
  const bin = (food.recovery ??= { ...empty });
  const total = bin.wasteKg + eatenKg * rules.wasteFraction;
  bin.wasteKg = Math.min(rules.wasteCapacityKg, total);
  bin.overflowKg += total - bin.wasteKg;
}

function running(state: CampaignState) {
  return state.structures.filter((s) => s.crop && s.powered && !s.switchedOff)
    .length;
}

export function readRecovery(state: CampaignState) {
  return { ...(state.food?.recovery ?? empty), running: running(state) };
}

// Fitted processors share one bin. Leave the input there until a complete
// pack fits, so power loss or a delivery during the batch cannot waste it.
export function processOrganics(state: CampaignState) {
  const food = state.food;
  const bin = food?.recovery;
  if (
    !food ||
    !bin ||
    bin.wasteKg + 1e-9 < rules.batchKg ||
    (food.nutrients ?? 0) >= rules.packLimit
  )
    return;
  bin.minutes += running(state);
  if (bin.minutes < rules.batchMinutes) return;
  bin.wasteKg = Math.max(0, bin.wasteKg - rules.batchKg);
  bin.minutes = 0;
  bin.packsMade++;
  food.nutrients = (food.nutrients ?? 0) + 1;
}
