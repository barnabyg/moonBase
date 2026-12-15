import type { CampaignState } from "../../src/simulation/campaign";
import { candidate } from "../../src/simulation/crew";
import { load } from "../arrival-trials";
import { staffedLabSave } from "./campaign";

export function parallelResearchSave() {
  const game = load(staffedLabSave());
  const plan = game.planConstruction({
    structureTypeId: "staffed-lab",
    position: { x: 25, y: 38 },
  });
  if (!plan.ok) throw Error(plan.message);
  for (let i = 0; i < 480; i++) {
    game.advance(60);
    const { crew, clock, structures } = game.snapshot();
    if (
      crew.labs.length === 2 &&
      crew.labs.every((l) =>
        structures.some((s) => s.id === l.id && s.powered),
      ) &&
      clock.hour < 14
    ) {
      const doc = JSON.parse(game.save()) as { state: CampaignState };
      const { state } = doc;
      const team = state.crew;
      const second = team?.residents[1];
      if (!second) throw Error("Missing residents");
      Object.assign(second, candidate("scientist", 1));
      team.generations[0] = 2;
      const tasks = ["regolith-sample-analysis", "ice-volatiles-assay"];
      state.completedResearchTaskIds = state.completedResearchTaskIds.filter(
        (id) => !tasks.includes(id),
      );
      const base = load(JSON.stringify(doc));
      for (const id of tasks) {
        const result = base.queueResearchTask(id);
        if (!result.ok) throw Error(result.message);
      }
      return base.save();
    }
  }
  throw Error("Need two powered laboratories");
}
