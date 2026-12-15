import { beforeAll, expect, it } from "vitest";
import { loadCampaign } from "../src/simulation";
import type { CampaignState } from "../src/simulation/campaign";
import { crewResidentSave } from "./try-scenarios/campaign";

const day = 1440;
let start: string;
beforeAll(() => {
  start = crewResidentSave();
}, 60000);
function load(text = start, change?: (state: CampaignState) => void) {
  const doc = JSON.parse(text) as { state: CampaignState };
  change?.(doc.state);
  const loaded = loadCampaign(JSON.stringify(doc));
  if (!loaded.ok) throw Error(loaded.message);
  return loaded.campaign;
}

it("half rations stretch food at the cost of work and a deficit which heals over time", () => {
  const game = load();
  expect(game.setHalfRations(true)).toEqual({ ok: true });
  game.advance(day);
  expect(game.snapshot().food.kilograms).toBeCloseTo(94.4);
  const next = load(game.save());
  expect(next.snapshot().crew.residents[0]).toMatchObject({
    workFactor: 0.75,
    exposure: { foodDebt: 720 },
  });
  next.setHalfRations(false);
  next.advance(60);
  expect(next.snapshot().crew.residents[0]).toMatchObject({
    workFactor: 1,
    exposure: { foodDebt: 660 },
  });
  next.advance(660);
  expect(next.snapshot().crew.residents[0]?.exposure?.foodDebt).toBe(0);
});

function shortage(need: "food" | "water" | "oxygen", debt = 0) {
  return load(start, (state) => {
    if (need === "food" && state.food) state.food.kilograms = 0;
    const stock = state.lifeSupport.find((s) => s.stockId === need);
    if (stock) stock.kilograms = 10;
    const home = state.structures.find((s) => s.vault)?.vault;
    if (home && need === "water") home.waterKilograms = 0;
    if (home && need === "oxygen") home.oxygenKilograms = 0;
    for (const person of state.crew?.residents ?? [])
      person.exposure = {
        foodDebt: need === "food" ? debt : 0,
        waterDebt: need === "water" ? debt : 0,
        airUsed: need === "oxygen" ? debt : 0,
      };
  });
}

it.each([
  ["water", day, 3 * day],
  ["food", 5 * day, 15 * day],
] as const)(
  "stops at %s danger, incapacity and death, freeing the last berth without ending play",
  (need, harm, death) => {
    const game = shortage(need, harm - 2);
    expect(game.advanceToNextEvent()).toContainEqual(
      expect.objectContaining({ kind: "crew-danger" }),
    );
    expect(game.snapshot().crew.residents[0]?.workFactor).toBe(1);
    const next = load(game.save());
    expect(next.advanceToNextEvent()).toContainEqual(
      expect.objectContaining({ kind: "crew-danger" }),
    );
    expect(next.snapshot().crew.residents[0]?.workFactor).toBe(0);
    const end = shortage(need, death - 1);
    expect(end.setCrewReturn("scientist-0", true).ok).toBe(true);
    const before = end.snapshot();
    end.advance(1);
    const after = load(end.save()).snapshot();
    expect(after.crew.residents).toHaveLength(0);
    expect(after.crew.returnIds).toHaveLength(0);
    expect(after.crew.casualties).toHaveLength(4);
    expect(after.crew.casualties[0]).toMatchObject({
      name: before.crew.residents[0]?.name,
    });
    expect(after.crew.casualties[0]?.cause).toContain(need);
    expect(after.structures.find((s) => s.vault)?.vault?.occupiedBerths).toBe(
      0,
    );
    end.advance(1);
    expect(end.snapshot().clock.elapsedMinutes).toBe(
      before.clock.elapsedMinutes + 2,
    );
  },
);

it("exhausts personal air after six hours and refills it from real oxygen", () => {
  const game = shortage("oxygen", 358);
  game.advance(1);
  const partial = game.save();
  expect(game.snapshot().crew.residents[0]?.exposure?.airUsed).toBe(359);
  game.advance(1);
  expect(game.snapshot().crew.casualties).toHaveLength(4);
  const fixed = load(partial, (state) => {
    const v = state.structures.find((s) => s.vault)?.vault;
    if (v) v.oxygenKilograms = 5;
  });
  fixed.advance(1);
  expect(fixed.snapshot().crew.residents[0]?.exposure?.airUsed).toBe(358);
  expect(
    fixed.snapshot().structures.find((s) => s.vault)?.vault?.oxygenKilograms,
  ).toBeCloseTo(5 - (8 * 0.84) / day, 8);
});

it("spends only the disconnected vault's backup before emergency air and recharges on surplus", () => {
  const game = load(start, (state) => {
    const home = state.structures.find((s) => s.vault);
    if (!home?.vault) throw Error("Missing vault");
    state.cables = state.cables.filter(
      (c) => c.fromStructureId !== home.id && c.toStructureId !== home.id,
    );
  });
  game.advance(1);
  expect(
    game.snapshot().structures.find((s) => s.vault)?.vault?.backupMinutes,
  ).toBe(1439);
  const next = load(game.save(), (state) => {
    const v = state.structures.find((s) => s.vault)?.vault;
    if (v) v.backupMinutes = 1;
  });
  next.advance(1);
  expect(next.snapshot().crew.residents[0]?.exposure?.airUsed).toBe(0);
  next.advance(1);
  expect(next.snapshot().crew.residents[0]?.exposure?.airUsed).toBe(1);
  const restored = load(start, (state) => {
    const v = state.structures.find((s) => s.vault)?.vault;
    if (v) v.backupMinutes = 1;
  });
  restored.advance(day);
  expect(
    restored.snapshot().structures.find((s) => s.vault)?.vault?.backupMinutes,
  ).toBeGreaterThan(1);
});

it("treats food covering the exact last minute before landing as sufficient", () => {
  const game = load();
  expect(game.setLaunchManifest([{ itemId: "food", count: 1 }]).ok).toBe(true);
  expect(game.sendLander().ok).toBe(true);
  game.advance(10 * day - 1);
  const boundary = load(game.save(), (state) => {
    if (state.food) state.food.kilograms = 3.2 / day;
  });
  expect(boundary.advance(1)).not.toContainEqual(
    expect.objectContaining({ kind: "crew-danger" }),
  );
  expect(boundary.snapshot().food.kilograms).toBeGreaterThan(1);
  expect(boundary.snapshot().crew.residents[0]?.exposure?.foodDebt).toBe(0);
}, 60000);

it("promotes a Broken vault ahead of other pending maintenance without interrupting active repairs", () => {
  const game = load(start, (state) => {
    for (const s of state.structures)
      if (s.vault || s.structureTypeId === "solar-array")
        s.conditionPercent = 0;
  });
  game.advance(1);
  const home = game.snapshot().structures.find((s) => s.vault);
  if (!home) throw Error("Expected Crew vault");
  expect(game.snapshot().crew.residents[0]?.exposure?.airUsed).toBe(1);
  expect(game.prioritiseRepair(home.id).ok).toBe(true);
  const saved = load(game.save());
  expect(saved.snapshot().maintenance[0]?.target).toMatchObject({
    structureId: home.id,
  });
  expect(saved.prioritiseRepair("unknown").ok).toBe(false);
});
