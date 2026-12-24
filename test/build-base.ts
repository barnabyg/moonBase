import type { Campaign, GroundPosition } from "../src/simulation";
import { findStructureType } from "../src/simulation/construction";
import { scenario } from "./scenario";
import { changed } from "./worn";

/**
 * The Structures given, built in the first Daylight from Components
 * brought for each as a Launch would.
 */
export function buildBase(
  plans: readonly [string, GroundPosition][],
): Campaign {
  const campaign = changed(scenario().campaign, (state) => {
    for (const [structureTypeId] of plans) {
      const type = findStructureType(structureTypeId);
      for (const need of type?.components ?? []) {
        const stock = state.stockpile.components.find(
          (candidate) => candidate.componentId === need.componentId,
        );
        if (stock !== undefined) stock.count += need.count;
      }
    }
  });
  for (const [structureTypeId, position] of plans) {
    const planned = campaign.planConstruction({ structureTypeId, position });
    if (!planned.ok) throw new Error(planned.message);
  }
  for (let hours = 0; campaign.snapshot().constructions.length > 0; hours++) {
    if (hours > 10 * 24) throw new Error("The Constructions never finished.");
    campaign.advance(60);
  }
  return campaign;
}
