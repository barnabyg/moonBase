import { candidate } from "../../src/simulation/crew";
import type { CampaignState } from "../../src/simulation/campaign";
import { load } from "../arrival-trials";
import { crewResidentSave } from "./campaign";
import { addComponents, saveWith } from "./save-editing";

export function communitySave() {
  const game = load(
    saveWith(load(crewResidentSave()), (s) => {
      addComponents(s, [
        { componentId: "vault-section", count: 4 },
        { componentId: "airlock", count: 2 },
      ]);
    }),
  );
  for (const [structureTypeId, x, y] of [
    ["dining-hall", 23, 22],
    ["recreation-room", 25, 38],
  ] as const) {
    const plan = game.planConstruction({
      structureTypeId,
      position: { x, y },
    });
    if (!plan.ok) throw Error(plan.message);
  }
  for (let hours = 0; hours < 480; hours++) {
    game.advance(60);
    const snap = game.snapshot();
    if (
      snap.lunation.part === "daylight" &&
      snap.structures.filter(
        (s) =>
          ["dining-hall", "recreation-room"].includes(s.structureTypeId) &&
          s.powered,
      ).length === 2
    )
      break;
  }
  const doc = JSON.parse(game.save()) as { state: CampaignState };
  const s = doc.state,
    crew = s.crew,
    home = s.structures.find((v) => v.vault),
    cable = s.cables.find((c) => c.toStructureId === home?.id);
  if (!crew || !home?.vault || !cable || !s.food)
    throw Error("Missing Crew vault");
  home.vault.occupiedBerths = 24;
  const second = {
    ...home,
    id: "second",
    position: { x: 80, y: 80 },
    vault: { ...home.vault },
  };
  s.structures.push(second);
  s.cables.push({ ...cable, toStructureId: second.id });
  s.food.kilograms = 1200;
  crew.generations[0] = 45;
  for (let i = 4; i < 48; i++)
    crew.residents.push({
      ...candidate("scientist", i - 3),
      vaultId: i < 24 ? home.id : second.id,
      berth: (i % 24) + 1,
      arrivedAtMinute: s.elapsedMinutes - 1,
    });
  return load(JSON.stringify(doc)).save();
}

// Start immediately before buying the room Design. Keep an existing crew
// and berth so each test can put the commissioned building to use.
export function beforeCommunityDesign() {
  const doc = JSON.parse(crewResidentSave()) as { state: CampaignState };
  const s = doc.state,
    crew = s.crew;
  if (!crew || !s.food) throw Error();
  s.unlockedDesignIds = s.unlockedDesignIds.filter(
    (id) => id !== "crew-habitats",
  );
  s.science = 100;
  s.food.kilograms = 500;
  const tech = crew.residents.find((p) => p.specialism === "technician");
  const scientist = crew.residents.find((p) => p.specialism === "scientist");
  if (!tech || !scientist) throw Error();
  Object.assign(tech, candidate("medic", 0));
  Object.assign(scientist, candidate("geologist", 0));
  crew.generations[4] = crew.generations[5] = 1;
  s.deposits = [{ kindId: "metals", position: { x: 10, y: -20 } }];
  addComponents(s, [
    { componentId: "vault-section", count: 2 },
    { componentId: "airlock", count: 1 },
  ]);
  return JSON.stringify(doc);
}
