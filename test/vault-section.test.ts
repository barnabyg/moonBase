import { expect, it } from "vitest";
import { loadCampaign } from "../src/simulation";
import {
  buriedHabitatSites,
  industrySave,
  workshopBaseSave,
} from "./try-scenarios/base";
import { saveWith, stockOf } from "./try-scenarios/save-editing";

function load(save: string) {
  const result = loadCampaign(save);
  if (!result.ok) throw new Error(result.message);
  return result.campaign;
}

function workshop(game: ReturnType<typeof load>) {
  const site = game
    .snapshot()
    .structures.find((s) => s.structureTypeId === "workshop");
  if (!site) throw new Error("No Workshop");
  return site.id;
}

it("keeps the Lander's share of both stocks while making a vault section and refuelling", () => {
  const game = load(
    saveWith(load(industrySave()), (state) => {
      stockOf(state, "metals", 850);
    }),
  );
  const flight = [{ resourceId: "metals", kilograms: 200 }];
  expect(game.loadExports(flight).ok).toBe(true);
  const before = game.snapshot().fundingMillionDollars;
  expect(game.setPlantRecipe(workshop(game), "vault-section", 1).ok).toBe(true);
  expect(game.refuelTanker().ok).toBe(true);
  game.advance(12 * 60);
  const resumed = load(game.save());
  expect(resumed.refuelTanker().ok).toBe(false);
  const snap = resumed.snapshot();
  expect(snap.fundingMillionDollars).toBe(before + 300);
  expect(snap.exports.toLoad).toEqual(flight);
  expect(snap.exports.propellantToBurnKilograms).toBe(200);
  for (const resourceId of ["metals", "propellant"])
    expect(
      snap.bulkResources.find((r) => r.resourceId === resourceId)?.kilograms,
    ).toBeCloseTo(200);
  resumed.advance(resumed.snapshot().lunation.minutesRemaining);
  const night = resumed.snapshot();
  expect(night.lunation.part).toBe("night");
  expect(night.stockpile.components).toContainEqual({
    componentId: "vault-section",
    count: 7,
  });
  resumed.advance(night.lunation.minutesRemaining + 6 * 60);
  expect(resumed.snapshot().stockpile.components).toContainEqual({
    componentId: "vault-section",
    count: 8,
  });

  const plan = resumed.planConstruction({
    structureTypeId: "buried-habitat",
    position: buriedHabitatSites.buriedHabitat,
  });
  if (!plan.ok) throw new Error(plan.message);
  const local = [{ componentId: "vault-section", count: 1 }];
  expect(resumed.snapshot().constructions[0]?.localComponents).toEqual(local);
  resumed.advance(15 * 1440);
  const built = load(resumed.save())
    .snapshot()
    .structures.find((s) => s.id === plan.constructionId);
  expect(built?.localComponents).toEqual(local);
});

it("protects a metals Export set after ordering and starts when the last kg is released", () => {
  const game = load(
    saveWith(load(industrySave()), (state) => {
      stockOf(state, "metals", 849);
    }),
  );
  const id = workshop(game);
  expect(game.setPlantRecipe(id, "vault-section", 1).ok).toBe(true);
  expect(game.loadExports([{ resourceId: "metals", kilograms: 200 }]).ok).toBe(
    true,
  );
  const metals = () =>
    game.snapshot().bulkResources.find((r) => r.resourceId === "metals")
      ?.kilograms;
  game.advance(12 * 60);
  expect(metals()).toBe(849);
  expect(game.loadExports([{ resourceId: "metals", kilograms: 199 }]).ok).toBe(
    true,
  );
  game.advance(60);
  expect(metals()).toBeCloseTo(199);
});

it("gates each order by its own Import Design", () => {
  for (const [locked, refused, allowed] of [
    ["buried-habitat", "vault-section", "propellant-tank-shell"],
    ["propellant-production", "propellant-tank-shell", "vault-section"],
  ] as const) {
    const game = load(
      saveWith(load(workshopBaseSave()), (state) => {
        state.unlockedDesignIds.push(
          locked === "buried-habitat"
            ? "propellant-production"
            : "buried-habitat",
        );
        stockOf(state, "metals", 3000);
      }),
    );
    const id = workshop(game);
    expect(game.setPlantRecipe(id, refused, 1).ok).toBe(false);
    expect(game.setPlantRecipe(id, allowed, 1).ok).toBe(true);
  }
});

it("changes a queued order without replacing the shell in production", () => {
  const game = load(industrySave());
  const id = workshop(game);
  expect(game.setPlantRecipe(id, "propellant-tank-shell", 2).ok).toBe(true);
  game.advance(12 * 60);
  expect(game.setPlantRecipe(id, "spare-components").ok).toBe(true);
  expect(game.setPlantRecipe(id, "vault-section", 1).ok).toBe(true);
  const resumed = load(game.save());
  resumed.advance(resumed.snapshot().lunation.minutesRemaining);
  resumed.advance(resumed.snapshot().lunation.minutesRemaining + 3 * 1440);
  const snap = resumed.snapshot();
  expect(snap.stockpile.components).toContainEqual({
    componentId: "propellant-tank-shell",
    count: 1,
  });
  expect(resumed.snapshot().stockpile.components).toContainEqual({
    componentId: "vault-section",
    count: 8,
  });
  expect(
    snap.bulkResources.find((r) => r.resourceId === "metals")?.kilograms,
  ).toBeCloseTo(1750);
  expect(snap.structures.find((s) => s.id === id)?.switchedOff).toBe(true);
  resumed.switchPlant(id, "on");
  resumed.advance(60);
  expect(
    resumed.snapshot().structures.find((s) => s.id === id)?.plant?.batch
      ?.recipeId,
  ).toBe("spare-components");
});
