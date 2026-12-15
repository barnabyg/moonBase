import { opticsBaseSave } from "./try-scenarios/stores";
import { expect, it, beforeAll } from "vitest";
import { loadCampaign } from "../src/simulation";
import { addComponents, saveWith, stockOf } from "./try-scenarios/save-editing";
import { staffedLabSave, waterRecoverySave } from "./try-scenarios/campaign";

let ready: string;
beforeAll(() => {
  ready = staffedLabSave();
});
function load(text = ready) {
  const r = loadCampaign(text);
  if (!r.ok) throw Error(r.message);
  return r.campaign;
}
it("collects only actual resident use and loses overflow across save and load", () => {
  const game = load();
  const before = game.snapshot().crew.waterRecovery;
  game.advance(1440);
  const after = load(game.save()).snapshot().crew.waterRecovery;
  expect(after.grossKilograms - before.grossKilograms).toBeCloseTo(14);
  const full = load(
    saveWith(game, (s) => {
      stockOf(s, "wastewater", 199);
    }),
  );
  full.advance(1440);
  expect(full.snapshot().crew.waterRecovery.storedKilograms).toBe(200);
  expect(
    full.snapshot().crew.waterRecovery.overflowKilograms -
      after.overflowKilograms,
  ).toBeCloseTo(13);
});

it("requires a wastewater sample, thirty person-days and a new powered plant", () => {
  const empty = load(
    saveWith(load(), (s) => {
      stockOf(s, "wastewater", 0);
    }),
  );
  const lab = empty.snapshot().crew.labs[0];
  if (!lab) throw Error("Expected a laboratory");
  const project = "water-recovery";
  const refused = empty.startProject(project, lab.id);
  expect(refused.ok).toBe(false);
  if (!refused.ok) expect(refused.message).toContain("wastewater");
  const supply = JSON.parse(
    saveWith(load(), (s) => {
      addComponents(s, [{ componentId: "water-purifier", count: 2 }]);
      for (const stock of s.lifeSupport)
        stock.kilograms = stock.stockId === "water" ? 800 : 200;
    }),
  ) as { state: { food: { kilograms: number } } };
  supply.state.food.kilograms = 200;
  const game = load(JSON.stringify(supply));
  expect(game.unlockDesign(project).ok).toBe(false);
  const before = game.snapshot().crew.waterRecovery.storedKilograms;
  expect(game.startProject(project, lab.id).ok).toBe(true);
  expect(game.snapshot().crew.waterRecovery.storedKilograms).toBeCloseTo(
    before - 1,
  );
  game.setCrewJob("scientist", 1, 1);
  game.advance(20 * 1440);
  expect(game.unlockDesign(project).ok).toBe(false);
  const resumed = load(game.save());
  resumed.advance(14 * 1440);
  expect(resumed.snapshot().crew.projects[0]?.workedMinutes).toBe(14400);
  const plan = {
    structureTypeId: "water-recovery-plant",
    position: { x: 25, y: 38 },
  };
  expect(resumed.planConstruction(plan).ok).toBe(false);
  expect(resumed.unlockDesign(project)).toMatchObject({ ok: true });
  expect(resumed.planConstruction(plan)).toMatchObject({ ok: true });
  resumed.advance(4320);

  expect(
    resumed.snapshot().crew.waterRecovery.returnedKilograms,
  ).toBeGreaterThan(1);
});

it("a Broken plant keeps its paid batch until repair, then clears the backlog one powered hour at a time", () => {
  const game = load(waterRecoverySave());
  game.setCrewJob("scientist", 1, 1);
  game.advance(60);
  expect(game.unlockDesign("water-recovery").ok).toBe(true);
  const structureTypeId = "water-recovery-plant";
  expect(
    game.planConstruction({ structureTypeId, position: { x: 25, y: 38 } }).ok,
  ).toBe(true);
  const plant = (g: typeof game) =>
    g.snapshot().structures.find((s) => s.structureTypeId === structureTypeId);
  for (let i = 0; i < 720 && !plant(game)?.plant?.batch; i++) game.advance(10);
  expect(plant(game)?.plant?.batch).toBeDefined();
  expect(game.snapshot().crew.jobs.some((j) => j.id === plant(game)?.id)).toBe(
    false,
  );
  const save = JSON.parse(game.save()) as {
    state: {
      structures: { structureTypeId: string; conditionPercent: number }[];
    };
  };
  const site = save.state.structures.find(
    (s) => s.structureTypeId === structureTypeId,
  );
  if (!site) throw Error("Need a commissioned plant");
  site.conditionPercent = 0;
  const broken = load(JSON.stringify(save));
  broken.advance(60);
  expect(plant(broken)?.plant?.stoppedFor?.reason).toBe("broken");
  expect(broken.snapshot().crew.waterRecovery.returnedKilograms).toBe(0);
  for (let i = 0; i < 720 && !plant(broken)?.powered; i++) broken.advance(10);
  expect(plant(broken)?.powered).toBe(true);
  const resumed = load(broken.save());
  const start = resumed.snapshot().crew.waterRecovery;
  resumed.advance(60);
  const next = resumed.snapshot().crew.waterRecovery;
  expect(next.overflowKilograms).toBeGreaterThan(start.overflowKilograms);
  expect(next.returnedKilograms - start.returnedKilograms).toBeCloseTo(2.8);
  expect(start.storedKilograms - next.storedKilograms).toBeCloseTo(
    4 - 14 / 24 + (next.overflowKilograms - start.overflowKilograms),
  );
  expect(next.recoveryPerDay).toBeCloseTo(67.2);
  expect(next.freshKilograms).toBeCloseTo(
    next.grossKilograms - next.returnedKilograms,
  );
});

it("loads an older base with an empty collector and cannot recover optics coolant or the Director's share", () => {
  const saved = JSON.parse(opticsBaseSave(8)) as {
    state: { bulkResources: { resourceId: string }[] };
  };
  saved.state.bulkResources = saved.state.bulkResources.filter(
    (r) => r.resourceId !== "wastewater",
  );
  const game = load(JSON.stringify(saved));
  game.advance(120);
  expect(game.snapshot().crew.waterRecovery).toMatchObject({
    grossKilograms: 0,
    storedKilograms: 0,
    returnedKilograms: 0,
    opticsPerDay: 24,
  });
});
