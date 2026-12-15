import { loadCampaign } from "../../src/simulation";
import { waterRecoverySave } from "./campaign";
import { addComponents, saveWith } from "./save-editing";
import type { TryScenario } from "./try-scenario";
export function purificationSave() {
  const source = loadCampaign(waterRecoverySave());
  if (!source.ok) throw Error(source.message);
  const game = source.campaign;
  game.setCrewJob("scientist", 1, 1);
  game.advance(60);
  if (
    !game.unlockDesign("water-recovery").ok ||
    !game.planConstruction({
      structureTypeId: "water-recovery-plant",
      position: { x: 25, y: 38 },
    }).ok
  )
    throw Error("Need recovery plant");
  for (
    let i = 0;
    i < 720 && !game.snapshot().crew.waterRecovery.returnedKilograms;
    i++
  )
    game.advance(10);
  game.advance(1);
  const stocked = loadCampaign(
    saveWith(game, (s) => {
      s.science = 10;
      addComponents(s, [{ componentId: "water-purifier", count: 1 }]);
    }),
  );
  if (!stocked.ok) throw Error(stocked.message);
  const study = stocked.campaign;
  if (
    !study.startProject(
      "advanced-purification",
      game.snapshot().crew.labs[0]?.id ?? "",
    ).ok
  )
    throw Error("Need evidence");
  const save = JSON.parse(study.save()) as {
    state: { crew: { projects: { id: string; workedMinutes: number }[] } };
  };
  for (const p of save.state.crew.projects)
    if (p.id === "advanced-purification") p.workedMinutes = 10 * 480 - 10;
  return JSON.stringify(save);
}
export const purificationScenario: TryScenario = {
  id: "purification",
  title: "Advanced purification needs ten minutes with an engineer",
  steps: [
    "Open Crew jobs and assign one engineer. A scientist is already assigned.",
    "Run at 20x until Advanced purification completes in Research Tasks → Staffed projects. Upgrade the plant. The existing Batch still returns 2.8 kg. Each later Batch returns 3.6 kg.",
  ],
  save: purificationSave,
};
