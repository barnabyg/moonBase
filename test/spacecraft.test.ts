import { changed } from "./worn";
import { expect, it } from "vitest";
import { loadCampaign } from "../src/simulation";
import { spacecraftSave } from "./try-scenarios/campaign";

function load(save: string) {
  const loaded = loadCampaign(save);
  if (!loaded.ok) throw Error(loaded.message);
  return loaded.campaign;
}

it("rejects unbuilt assemblies in stock and on the Lander", () => {
  const game = load(spacecraftSave());
  const site =
    game.snapshot().structures.find((s) => s.structureTypeId === "array-works")
      ?.id ?? "";
  expect(game.installStage(site).ok).toBe(true);
  const doc = JSON.parse(game.save()) as {
    state: import("../src/simulation/campaign").CampaignState;
  };
  const line = doc.state.bulkResources.find(
    (b) => b.resourceId === "assemblies",
  );
  if (!line) throw Error("no line");
  line.kilograms = 60;
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
  line.kilograms = 0;
  doc.state.lander.exports.push({ resourceId: "assemblies", kilograms: 60 });
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
});
function fabricated() {
  const game = load(spacecraftSave());
  const site =
    game.snapshot().structures.find((s) => s.structureTypeId === "array-works")
      ?.id ?? "";
  for (let stage = 0; stage < 3; stage++)
    expect(game.installStage(site)).toEqual({ ok: true });
  expect(
    game.snapshot().undertakings.find((p) => p.kind === "works")?.stages[1],
  ).toMatchObject({ localKilograms: 60, kilograms: 80 });
  expect(game.reserveCrew("engineer-0", "works")).toEqual({ ok: true });
  const mass = () =>
    game.snapshot().bulkResources.find((b) => b.resourceId === "assemblies")
      ?.kilograms;
  expect(mass()).toBe(0);
  game.advance(600);
  expect(mass()).toBe(0);
  game.advance(1440);
  expect(mass()).toBe(60);
  expect(
    game
      .snapshot()
      .stockpile.components.find((p) => p.componentId === "solar-panel")?.count,
  ).toBe(0);
  const extend = load(game.save());
  expect(extend.setCrewJob("engineer", 0, 1)).toEqual({ ok: true });
  extend.advance(1440);
  expect(extend.installStage(site)).toEqual({ ok: true });
  expect(
    load(extend.save())
      .snapshot()
      .undertakings.find((p) => p.kind === "works")?.stages[3],
  ).toMatchObject({ localKilograms: 60, kilograms: 80 });
  return game;
}

it("credits separate Earth arrivals once, across delayed departures and mid-flight saves", () => {
  let game = fabricated();
  const results = () =>
    game.snapshot().undertakings.find((p) => p.kind === "works")?.results;
  for (let i = 0; i < 2; i++) {
    expect(
      game.loadExports([{ resourceId: "assemblies", kilograms: 60 }]),
    ).toEqual({ ok: true });
    game.advance(720);
    expect(results()).toBe(i);
    expect(game.sendLander()).toEqual({ ok: true });
    game.advance(3 * 1440 - 1);
    game = load(game.save());
    expect(results()).toBe(i);
    game.advance(1);
    expect(results()).toBe(i + 1);
    game = load(game.save());
    if (i === 0) game.advance(7 * 1440);
  }
});

it("loads whole spacecraft assemblies and shares lift with other Exports", () => {
  const game = changed(fabricated(), (state) => {
    for (const stock of state.bulkResources) {
      if (stock.resourceId === "wafers") stock.kilograms = 100;
      if (stock.resourceId === "propellant") stock.kilograms = 20;
    }
  });
  const assembly = { resourceId: "assemblies", kilograms: 60 };
  expect(game.loadExports([{ ...assembly, kilograms: 30 }])).toMatchObject({
    ok: false,
    reason: "invalid-amount",
  });
  expect(
    game.loadExports([assembly, { resourceId: "wafers", kilograms: 51 }]),
  ).toMatchObject({ ok: false, reason: "over-return-mass" });
  expect(
    game.loadExports([assembly, { resourceId: "wafers", kilograms: 50 }]).ok,
  ).toBe(true);
  expect(game.snapshot().exports.propellantToBurnKilograms).toBe(20);
  expect(game.loadExports([assembly]).ok).toBe(true);
  expect(game.snapshot().crew.returnPreview).toMatchObject({
    displaced: [assembly],
    lostMillionDollars: 120,
  });
});
