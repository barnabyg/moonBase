import { expect, it } from "vitest";
import { loadCampaign } from "../src/simulation";
import { loadSample } from "./sample-saves";
import { freshSaveWith, saveWith, stockOf } from "./try-scenarios/save-editing";

const day = 1440;
function load(save: string) {
  const result = loadCampaign(save);
  if (!result.ok) throw new Error(result.message);
  return result.campaign;
}

function unlocked(kilograms: number) {
  const game = load(
    saveWith(loadSample("version-22.moonbase"), (state) => {
      state.unlockedDesignIds.push(
        "molten-regolith-electrolysis",
        "cold-trap-mining",
      );
      state.science = 500;
      stockOf(state, "propellant", kilograms);
      stockOf(state, "metals", 400);
    }),
  );
  expect(game.unlockDesign("propellant-production").ok).toBe(true);
  return game;
}

it("opens at unlock and closes exactly five days later, with no arrears or backlog", () => {
  const game = load(
    freshSaveWith((state) => {
      state.unlockedDesignIds.push(
        "molten-regolith-electrolysis",
        "cold-trap-mining",
      );
      state.science = 500;
      stockOf(state, "propellant", 2000);
    }),
  );
  expect(game.snapshot().orbitalRefuelling).toBeUndefined();
  expect(game.refuelTanker().ok).toBe(false);
  const start = game.snapshot().clock.elapsedMinutes;
  expect(game.unlockDesign("propellant-production").ok).toBe(true);
  expect(game.snapshot().orbitalRefuelling).toMatchObject({
    opened: start,
    closes: start + 5 * day,
    nextOpening: start + 20 * day,
    status: "open",
  });
  const funds = game.snapshot().fundingMillionDollars;
  game.advance(5 * day - 1);
  expect(game.snapshot().orbitalRefuelling?.status).toBe("open");
  game.advance(1);
  expect(game.snapshot().orbitalRefuelling?.status).toBe("closed");
  expect(game.refuelTanker().ok).toBe(false);
  game.advance(35 * day);
  expect(game.snapshot().orbitalRefuelling).toMatchObject({
    status: "open",
    opened: start + 40 * day,
  });
  expect(game.snapshot().fundingMillionDollars).toBe(funds);
  expect(game.refuelTanker().ok).toBe(true);
  expect(game.refuelTanker().ok).toBe(false);
  expect(game.snapshot().fundingMillionDollars).toBe(funds + 300);
  game.advance(20 * day);
  expect(game.refuelTanker().ok).toBe(true);
});

it.each([1000, 1599, 1600])(
  "keeps lift for a full load with %i kg, including the minute before take-off",
  (kilograms) => {
    const game = unlocked(kilograms);
    expect(
      game.loadExports([{ resourceId: "metals", kilograms: 400 }]).ok,
    ).toBe(true);
    expect(game.snapshot().orbitalRefuelling).toMatchObject({
      reservedKilograms: 600,
      freeKilograms: kilograms - 600,
      shortfallKilograms: 1600 - kilograms,
    });
    const before = game.save();
    expect(game.refuelTanker().ok).toBe(kilograms === 1600);
    if (kilograms < 1600) expect(game.save()).toBe(before);
    expect(game.sendLander().ok).toBe(true);
    expect(game.snapshot().orbitalRefuelling?.reservedKilograms).toBe(600);
    expect(game.refuelTanker().ok).toBe(false);
    game.advance(1);
    expect(game.snapshot().exports.aboard).toEqual([
      { resourceId: "metals", kilograms: 400 },
    ]);
    expect(game.snapshot().orbitalRefuelling?.reservedKilograms).toBe(0);
    if (kilograms === 1600)
      expect(game.snapshot().orbitalRefuelling?.freeKilograms).toBe(0);
  },
);

it("protects sales and lift together, then sells free stock while the Lander is away", () => {
  const game = unlocked(2000);
  expect(
    game.loadExports([{ resourceId: "propellant", kilograms: 400 }]).ok,
  ).toBe(true);
  expect(game.snapshot().orbitalRefuelling?.reservedKilograms).toBe(1000);
  expect(game.sendLander().ok).toBe(true);
  game.advance(1);
  const flying = load(game.save());
  const before = flying.snapshot();
  expect(flying.refuelTanker().ok).toBe(true);
  expect(flying.snapshot()).toMatchObject({
    exports: before.exports,
    launchManifest: {
      items: before.launchManifest.items,
      costMillionDollars: before.launchManifest.costMillionDollars,
    },
    lander: before.lander,
    fundingMillionDollars: before.fundingMillionDollars + 300,
  });
  expect(load(flying.save()).refuelTanker().ok).toBe(false);
});

it("funds an otherwise unaffordable Launch immediately, once, without touching Earth sales", () => {
  const game = load(
    saveWith(unlocked(2000), (state) => {
      state.fundingMillionDollars = 0;
    }),
  );
  expect(game.loadExports([]).ok).toBe(true);
  const order = [{ itemId: "propellant-tank-shell", count: 1 }];
  const idle = load(game.save());
  expect(idle.setLaunchManifest(order)).toMatchObject({
    ok: false,
    reason: "over-funding",
  });
  expect(game.refuelTanker()).toMatchObject({
    ok: true,
    event: {
      kind: "tanker-refuelled",
      kilograms: 1000,
      earnedMillionDollars: 300,
    },
  });
  expect(game.snapshot()).toMatchObject({
    fundingMillionDollars: 300,
    exports: idle.snapshot().exports,
    orbitalRefuelling: { status: "fulfilled", freeKilograms: 1000 },
  });
  const restored = load(game.save());
  expect(restored.refuelTanker().ok).toBe(false);
  expect(restored.setLaunchManifest(order).ok).toBe(true);
  expect(restored.sendLander().ok).toBe(true);
});

it("keeps a fulfilled offer in the version 66 sample", () => {
  const game = loadSample("version-66.moonbase");
  expect(game.snapshot().orbitalRefuelling).toMatchObject({
    status: "fulfilled",
    freeKilograms: 47,
  });
  expect(game.refuelTanker().ok).toBe(false);
});

it("starts a first offer on migration and refuses impossible settlements", () => {
  const game = loadSample("version-48.moonbase");
  expect(game.snapshot().orbitalRefuelling).toMatchObject({
    status: "open",
    opened: game.snapshot().clock.elapsedMinutes,
  });
  const save = JSON.parse(game.save()) as {
    state: { orbitalRefuelling: { lastFulfilled: number } };
  };
  save.state.orbitalRefuelling.lastFulfilled =
    game.snapshot().clock.elapsedMinutes + 1;
  expect(loadCampaign(JSON.stringify(save)).ok).toBe(false);
});
