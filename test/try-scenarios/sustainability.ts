import { dozenResidents } from "../arrival-trials";
import { arrivalSave } from "./campaign";
import type { TryScenario } from "./try-scenario";

export const sustainability: TryScenario = {
  id: "sustainability",
  title: "Twelve residents with four days of full supplies recorded",
  slow: true,
  steps: [
    "Pause and open Crew jobs → Sustainable population. Check the minimum of 12, four days elapsed and a gap in local food.",
    "Close Crew jobs. In Base, open the Large-scale Crew Habitat and choose Half rations. Run a minute and pause.",
    "Check Crew jobs again. Half rations should appear as the last interruption. Restore Full rations in the vault and run to start a new window.",
  ],
  save: () => dozenResidents(arrivalSave()).game.save(),
};
