import { expect, it } from "vitest";
import { addComponents, saveWith, stockOf } from "./try-scenarios/save-editing";
import { arrivalSave, staffedLabSave } from "./try-scenarios/campaign";
import { experimentsLabSave } from "./try-scenarios/science";
import { load, site, dozenResidents } from "./arrival-trials";

it("excludes oxygen spent by automated experiments", () => {
  const game = load(experimentsLabSave());
  const oxygen = () =>
    game.snapshot().lifeSupport.find((s) => s.stockId === "oxygen")
      ?.kilograms ?? 0;
  const before = oxygen();
  game.advance(120);
  expect(oxygen()).toBeLessThan(before);
  expect(game.snapshot().crew.oxygenRecovery).toMatchObject({
    grossKilograms: 0,
    returnedKilograms: 0,
    storedKilograms: 0,
  });
});

it("loads an older vault with an empty collector, captures only resident breaths and vents excess", () => {
  const saved = JSON.parse(staffedLabSave()) as {
    state: {
      crew: { oxygenRecovery?: unknown };
      bulkResources: { resourceId: string }[];
    };
  };
  delete saved.state.crew.oxygenRecovery;
  saved.state.bulkResources = saved.state.bulkResources.filter(
    (r) => r.resourceId !== "respiration",
  );
  const game = load(JSON.stringify(saved));
  expect(game.snapshot().crew.oxygenRecovery.storedKilograms).toBe(0);
  game.advance(1440);
  const after = load(game.save()).snapshot().crew.oxygenRecovery;
  expect(after.grossKilograms).toBeCloseTo(3.36);
  expect(after.storedKilograms).toBeCloseTo(3.36);
  const full = load(
    saveWith(game, (s) => {
      stockOf(s, "respiration", 49);
    }),
  );
  full.advance(1440);
  expect(full.snapshot().crew.oxygenRecovery.overflowKilograms).toBeCloseTo(
    2.36,
  );
});

const project = "oxygen-recovery";
const structureTypeId = "carbon-dioxide-processor";
it("takes a sample once and holds the paid batch during a power cut until the cable is restored", () => {
  const base = load(staffedLabSave());
  const lab = site(base, "staffed-lab");
  const game = load(
    saveWith(base, (s) => {
      addComponents(s, [{ componentId: "oxygen-separator", count: 2 }]);
      stockOf(s, "respiration", 0);
      for (const stock of s.lifeSupport)
        stock.kilograms = stock.stockId === "water" ? 800 : 100;
    }),
  );
  const refusal = game.startProject(project, lab);
  expect(refusal.ok).toBe(false);
  if (!refusal.ok) expect(refusal.message).toContain("exhaled");
  game.advance(1440);
  expect(game.startProject(project, lab)).toEqual({ ok: true });
  expect(game.snapshot().crew.oxygenRecovery.storedKilograms).toBeCloseTo(2.36);
  expect(game.unlockDesign(project).ok).toBe(false);
  game.setCrewJob("scientist", 1, 1);
  game.advance(12 * 1440);
  expect(game.unlockDesign(project)).toMatchObject({ ok: true });
  expect(
    game.planConstruction({ structureTypeId, position: { x: 25, y: 38 } }),
  ).toMatchObject({ ok: true });
  for (
    let i = 0;
    i < 720 &&
    !game
      .snapshot()
      .structures.some(
        (s) => s.structureTypeId === structureTypeId && s.plant?.batch,
      );
    i++
  )
    game.advance(10);
  const id = site(game, structureTypeId);
  type Grid = { state: { cables: { toStructureId: string }[] } };
  const saved = JSON.parse(game.save()) as Grid;
  const cables = saved.state.cables;
  saved.state.cables = cables.filter((c) => c.toStructureId !== id);
  const offline = load(JSON.stringify(saved));
  offline.advance(60);
  expect(offline.snapshot().structures.find((s) => s.id === id)?.powered).toBe(
    false,
  );
  expect(offline.snapshot().crew.oxygenRecovery.returnedKilograms).toBe(0);
  const repaired = JSON.parse(offline.save()) as Grid;
  repaired.state.cables = cables;
  const powered = load(JSON.stringify(repaired));
  powered.advance(60);

  expect(powered.snapshot().crew.oxygenRecovery).toMatchObject({
    returnedKilograms: 0.6,
    processedKilograms: 1,
  });
});

it("recovers at least half the oxygen used by twelve residents over a full Lunation", () => {
  const base = dozenResidents(arrivalSave()).game;
  const game = load(
    saveWith(base, (s) => {
      addComponents(s, [{ componentId: "oxygen-separator", count: 2 }]);
      for (const stock of s.lifeSupport)
        if (stock.stockId === "oxygen") stock.kilograms = 280;
    }),
  );
  expect(game.startProject(project, site(game, "staffed-lab"))).toMatchObject({
    ok: true,
  });
  game.advance(5 * 1440);
  expect(game.unlockDesign(project)).toMatchObject({ ok: true });
  expect(
    game.planConstruction({ structureTypeId, position: { x: 61, y: 14 } }),
  ).toMatchObject({ ok: true });
  game.advance(3 * 1440);
  const before = game.snapshot().crew.oxygenRecovery;
  expect(before.returnedKilograms).toBeGreaterThan(0);
  game.advance(42480);
  const { sustainability, oxygenRecovery } = load(game.save()).snapshot().crew;
  expect(sustainability.oxygen.demand).toBeCloseTo(297.36);
  expect(sustainability.oxygen.returned).toBeCloseTo(
    oxygenRecovery.returnedKilograms - before.returnedKilograms,
  );
  expect(sustainability.oxygen.covered).toBe(true);
  expect(oxygenRecovery.returnedKilograms).toBeLessThanOrEqual(
    0.6 * oxygenRecovery.grossKilograms,
  );
});
