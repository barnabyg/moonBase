import { loadCampaign } from "../../src/simulation";
import type { CampaignState } from "../../src/simulation/campaign";
import { crewLaunchSave } from "./campaign";
import { saveWith, addComponents } from "./save-editing";
import type { TryScenario } from "./try-scenario";

export function beforeInfirmary() {
  const base = loadCampaign(crewLaunchSave());
  if (!base.ok) throw Error(base.message);
  const loaded = loadCampaign(
    saveWith(base.campaign, (state) => {
      addComponents(state, [
        { componentId: "vault-section", count: 2 },
        { componentId: "airlock", count: 1 },
      ]);
    }),
  );
  if (!loaded.ok) throw Error(loaded.message);
  const game = loaded.campaign;
  const site = game.snapshot().structures.find((s) => s.vault);
  if (!site) throw Error("No vault");
  for (const role of ["scientist", "medic"]) {
    const booked = game.bookCrew(role + "-0", site.id);
    if (!booked.ok) throw Error(booked.message);
  }
  const order = game.setLaunchManifest([
    { itemId: "medical-kit", count: 3 },
    { itemId: "food", count: 3 },
  ]);
  if (!order.ok) throw Error(order.message);
  const sent = game.sendLander();
  if (!sent.ok) throw Error(sent.message);
  game.advance(14400);
  return game;
}

export function medicalSave() {
  const game = beforeInfirmary();
  const plan = game.planConstruction({
    structureTypeId: "infirmary",
    position: { x: 25, y: 22 },
  });
  if (!plan.ok) throw Error(plan.message);
  for (let i = 0; i < 480; i++) {
    game.advance(60);
    if (
      !game
        .snapshot()
        .structures.some((s) => s.structureTypeId === "infirmary" && s.powered)
    )
      continue;
    const doc = JSON.parse(game.save()) as { state: CampaignState };
    const p = doc.state.crew?.residents[0];
    if (!p) throw Error("No patient");
    p.exposure = { airUsed: 0, foodDebt: 0, waterDebt: 1442, waterShort: true };
    const result = loadCampaign(JSON.stringify(doc));
    if (!result.ok) throw Error(result.message);
    result.campaign.advance(1);
    return result.campaign.save();
  }
  throw Error("Infirmary failed to open");
}
export const medicalScenario: TryScenario = {
  id: "medical-care",
  title: "An off-duty scientist and a medic",
  steps: [
    "Open Crew jobs and set Medics to assign to 1.",
    "Run for a minute. The treatment takes one kit. Set staffing back to zero to compare the longer recovery estimate.",
  ],
  save: medicalSave,
};
