import { catalogue } from "../catalogue";
import type { CampaignState } from "./campaign";
import { MINUTES_PER_EARTH_DAY } from "./clock";
import { reserveKilograms } from "./life-support-reserve";

export interface CrewSupply {
  /** Fractions of one minute's needs met, per resident of this vault. */
  oxygen: number;
  water: number;
  food: number;
}

/** Account for the elapsed minute before newly landed people or cargo join the base. */
export function useCrewSupplies(state: CampaignState): Map<string, CrewSupply> {
  const served = new Map<string, CrewSupply>();
  const count = state.crew?.residents.length ?? 0;
  if (!count) return served;
  const foodDemand =
    (count * catalogue.food.perResidentDayKilograms) / MINUTES_PER_EARTH_DAY;
  const food = Math.min(1, (state.food?.kilograms ?? 0) / foodDemand);
  if (state.food)
    state.food.kilograms = Math.max(0, state.food.kilograms - foodDemand);
  const homes = state.structures.flatMap(({ id, vault }) => {
    if (!vault?.occupiedBerths) return [];
    const supply = { oxygen: 0, water: 0, food };
    served.set(id, supply);
    return [{ vault, supply }];
  });
  for (const stock of state.lifeSupport) {
    const id = stock.stockId;
    if (id !== "oxygen" && id !== "water") continue;
    const field = id === "oxygen" ? "oxygenKilograms" : "waterKilograms";
    const demandPerPerson = catalogue.crew[id] / MINUTES_PER_EARTH_DAY;
    const requests = homes.map(({ vault, supply }) => {
      const need = demandPerPerson * vault.occupiedBerths;
      const missing = Math.max(0, need - vault[field]);
      return { vault, supply, need, missing };
    });
    const short = requests.reduce((sum, r) => sum + r.missing, 0);
    const demand = demandPerPerson * count;
    const common = Math.min(
      demand,
      Math.max(0, stock.kilograms - reserveKilograms(id)),
    );
    stock.kilograms -= common;
    // When common supplies are scarce, share them among homes unable to cover their own demand first.
    for (const { vault, supply, need, missing } of requests) {
      const shared =
        common >= demand
          ? need
          : common < short
            ? (common * missing) / short
            : missing +
              ((common - short) * (need - missing)) / (demand - short);
      const local = Math.min(vault[field], Math.max(0, need - shared));
      vault[field] -= local;
      supply[id] = Math.min(1, (shared + local) / need);
    }
  }
  return served;
}
