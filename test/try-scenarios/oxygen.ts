import { load, site } from "../arrival-trials";
import { staffedLabSave } from "./campaign";
import { saveWith, addComponents, stockOf } from "./save-editing";
import type { TryScenario } from "./try-scenario";
import type { CampaignState } from "../../src/simulation/campaign";

export function oxygenSave() {
  const game = load(
    saveWith(load(staffedLabSave()), (s) => {
      addComponents(s, [{ componentId: "oxygen-separator", count: 2 }]);
      stockOf(s, "respiration", 30);
      for (const stock of s.lifeSupport)
        stock.kilograms = stock.stockId === "water" ? 250 : 100;
    }),
  );
  const result = game.startProject(
    "oxygen-recovery",
    site(game, "staffed-lab"),
  );
  if (!result.ok) throw Error(result.message);
  const doc = JSON.parse(game.save()) as { state: CampaignState };
  const crew = doc.state.crew;
  const project = crew?.projects?.[0];
  if (!project || !crew.oxygenRecovery) throw Error("Missing sample");
  crew.oxygenRecovery.grossKilograms = 30;
  project.workedMinutes = 10 * 480 - 60;
  return JSON.stringify(doc);
}
export const oxygenScenario: TryScenario = {
  id: "oxygen-recovery",
  title: "An hour left on Carbon dioxide processing",
  steps: [
    "Assign one scientist in Crew jobs. Run at 20x for an hour, then unlock Carbon dioxide processing in the Tech Tree.",
    "Build a carbon dioxide processor under Life Support. Check Oxygen balance in Research Tasks → Staffed projects for 0.6 kg recovered per powered hour.",
  ],
  save: oxygenSave,
};
