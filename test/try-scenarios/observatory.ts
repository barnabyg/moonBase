import type { CampaignState } from "../../src/simulation/campaign";
import { loadCampaign } from "../../src/simulation";
export function observatorySave(base: string) {
  const doc = JSON.parse(base) as { state: CampaignState };
  const s = doc.state;
  const source = s.structures.find((p) => p.structureTypeId === "solar-array");
  if (!source) throw Error("Missing solar array");
  s.structures.push({
    ...source,
    id: "survey",
    structureTypeId: "radio-telescope-array",
    position: { x: 155, y: 25 },
  });
  const end = { x: 147, y: 25 };
  s.cables.push({
    fromStructureId: source.id,
    toStructureId: "survey",
    start: source.position,
    end,
    route: [source.position, end],
    complete: true,
  });
  s.production = [
    { componentId: "solar-panel", made: 3, installed: 0, discarded: 0 },
  ];
  for (const line of s.stockpile.components) {
    if (line.componentId === "solar-panel" || line.componentId === "array-mast")
      line.count = 4;
    if (line.componentId === "antenna-tile") line.count = 16;
    if (line.componentId === "array-correlator") line.count = 1;
  }
  const game = loadCampaign(JSON.stringify(doc));
  if (!game.ok) throw Error(game.message);
  game.campaign.advance(1);
  return game.campaign.save();
}
