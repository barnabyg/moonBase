import type { CampaignState } from "../../src/simulation/campaign";

export function gardenSave(base: string) {
  const doc = JSON.parse(base) as { state: CampaignState };
  const s = doc.state;
  const hall = s.structures.find((p) => p.structureTypeId === "greenhouse");
  if (!hall || !s.food) throw Error("Need a greenhouse");
  hall.structureTypeId = "growing-hall";
  hall.crop = { mode: "science", careMinutes: 0 };
  s.food.kits = 0;
  s.food.nutrients = 6;
  for (const line of s.stockpile.components) {
    if (
      line.componentId === "hall-vault-section" ||
      line.componentId === "solar-panel"
    )
      line.count = 4;
    if (line.componentId === "light-pipe") line.count = 6;
    if (line.componentId === "airlock") line.count = 1;
  }
  s.production = [
    { componentId: "solar-panel", made: 3, installed: 0, discarded: 0 },
  ];
  return JSON.stringify(doc);
}
