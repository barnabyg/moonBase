import { purificationSave } from "./try-scenarios/purification";
import { it, expect } from "vitest";
import { loadCampaign } from "../src/simulation";
import { waterRecoverySave } from "./try-scenarios/campaign";
import { saveWith } from "./try-scenarios/save-editing";

function load(text: string) {
  const r = loadCampaign(text);
  if (!r.ok) throw Error(r.message);
  return r.campaign;
}
const project = "advanced-purification";
it("needs measured plant output, Science and simultaneous engineer and scientist shifts", () => {
  const game = load(waterRecoverySave());
  game.setCrewJob("scientist", 1, 1);
  game.advance(60);
  const lab = game.snapshot().crew.labs[0]?.id ?? "";
  function refused(reason: string) {
    const result = game.startProject(project, lab);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain(reason);
  }
  refused("plant");
  expect(game.unlockDesign("water-recovery").ok).toBe(true);
  expect(
    game.planConstruction({
      structureTypeId: "water-recovery-plant",
      position: { x: 25, y: 38 },
    }).ok,
  ).toBe(true);
  for (
    let i = 0;
    i < 720 &&
    !game
      .snapshot()
      .structures.some((s) => s.structureTypeId === "water-recovery-plant");
    i++
  )
    game.advance(10);
  refused("return");
  game.advance(60);
  refused("Science");
  const ready = load(
    saveWith(game, (s) => {
      s.science = 10;
    }),
  );
  expect(ready.startProject(project, lab).ok).toBe(true);
  expect(ready.snapshot().science).toBe(0);
  ready.advance(10);
  expect(
    ready.snapshot().crew.projects.find((p) => p.id === project)?.workedMinutes,
  ).toBe(0);
  expect(ready.setCrewJob("engineer", 1, 1).ok).toBe(true);
  ready.advance(10);
  const resumed = load(ready.save());
  expect(
    resumed.snapshot().crew.projects.find((p) => p.id === project)
      ?.workedMinutes,
  ).toBeGreaterThan(0);
});
it("upgrades only the selected plant's future batches with no second use of the water", () => {
  const game = load(purificationSave());
  const site = game
    .snapshot()
    .structures.find((s) => s.structureTypeId === "water-recovery-plant");
  if (!site) throw Error("Missing plant");
  expect(game.upgradePurification(site.id).ok).toBe(false);
  game.setCrewJob("engineer", 1, 1);
  game.advance(10);
  expect(game.snapshot().crew.waterRecovery.recoveryPerDay).toBeCloseTo(67.2);
  expect(game.upgradePurification(site.id)).toMatchObject({ ok: true });
  const resumed = load(game.save());
  expect(resumed.upgradePurification(site.id).ok).toBe(false);
  const before = resumed.snapshot().crew.waterRecovery;
  resumed.advance(60);
  const mid = resumed.snapshot().crew.waterRecovery;
  expect(mid.returnedKilograms - before.returnedKilograms).toBeCloseTo(2.8);
  expect(mid.recoveryPerDay).toBeCloseTo(86.4);
  resumed.advance(60);
  const end = resumed.snapshot().crew.waterRecovery;
  expect(end.returnedKilograms - mid.returnedKilograms).toBeCloseTo(3.6);
  expect(mid.storedKilograms - end.storedKilograms).toBeCloseTo(4 - 14 / 24);
  const plant = () =>
    resumed.snapshot().structures.find((s) => s.id === site.id)?.plant;
  resumed.advance(plant()?.batch?.minutesLeft ?? 0);
  expect(plant()?.batch).toBeUndefined();
  const finished = resumed.snapshot().crew.waterRecovery.returnedKilograms;
  for (const reason of ["broken", "output-full", "no-input"]) {
    const saved = JSON.parse(resumed.save()) as {
      state: {
        structures: { id: string; conditionPercent: number }[];
        lifeSupport: { stockId: string; kilograms: number }[];
        bulkResources: { resourceId: string; kilograms: number }[];
      };
    };
    const s = saved.state;
    for (const item of s.structures)
      if (item.id === site.id && reason === "broken") item.conditionPercent = 0;
    for (const item of s.lifeSupport)
      if (item.stockId === "water" && reason === "output-full")
        item.kilograms = 50000;
    for (const item of s.bulkResources)
      if (item.resourceId === "wastewater" && reason === "no-input")
        item.kilograms = 3;
    const stalled = load(JSON.stringify(saved));
    stalled.advance(60);
    const snapshot = stalled.snapshot();
    expect(
      snapshot.structures.find((s) => s.id === site.id)?.plant?.stoppedFor
        ?.reason,
    ).toBe(reason);
    expect(snapshot.crew.waterRecovery.returnedKilograms).toBe(finished);
  }
});
