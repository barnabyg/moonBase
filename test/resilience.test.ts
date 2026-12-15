import { expect, it } from "vitest";
import { loadCampaign } from "../src/simulation";
import type { CampaignState } from "../src/simulation/campaign";
import { cropSave } from "./try-scenarios/campaign";
import { purificationSave } from "./try-scenarios/purification";
import { oxygenSave } from "./try-scenarios/oxygen";

it("compares loss of oxygen recovery when the water recycler is absent", () => {
  const game = load(oxygenSave());
  game.setCrewJob("scientist", 1, 1);
  game.advance(60);
  expect(game.unlockDesign("oxygen-recovery").ok).toBe(true);
  const structureTypeId = "carbon-dioxide-processor";
  expect(
    game.planConstruction({ structureTypeId, position: { x: 25, y: 38 } }).ok,
  ).toBe(true);
  for (
    let i = 0;
    i < 720 && !game.snapshot().crew.oxygenRecovery.returnedKilograms;
    i++
  )
    game.advance(10);
  const rows = [...load(game.save()).resilience()].filter(
    (x) => x !== undefined,
  );
  expect(rows.some((x) => x.scenario === "water")).toBe(false);
  const failure = rows.find((x) => x.scenario === "oxygen");
  expect(failure?.lows.oxygen.value).toBeLessThan(
    rows[0]?.lows.oxygen.value ?? 0,
  );
}, 180000);

it("switches off the largest active recycler and keeps the other supplies visible", () => {
  const game = load(purificationSave());
  const rows = [...game.resilience()].filter((x) => x !== undefined);
  const failure = rows.find((x) => x.scenario === "water");
  expect(failure?.unit).toBe(
    game
      .snapshot()
      .structures.find((s) => s.structureTypeId === "water-recovery-plant")?.id,
  );
  expect(failure?.lows.water.value).toBeLessThan(
    rows[0]?.lows.water.value ?? 0,
  );
}, 120000);

function load(text: string) {
  const r = loadCampaign(text);
  if (!r.ok) throw Error(r.message);
  return r.campaign;
}

it("predicts a lost harvest without changing the live save and replays its first harm", () => {
  const doc = JSON.parse(cropSave()) as { state: CampaignState };
  if (!doc.state.food) throw Error("Need food");
  doc.state.food.kilograms = 32;
  const game = load(JSON.stringify(doc));
  const id =
    game.snapshot().structures.find((s) => s.structureTypeId === "greenhouse")
      ?.id ?? "";
  game.fitCropKit(id);
  game.chooseCrop(id, "staple", "confirm");
  game.setCrewJob("botanist", 1, 1);
  game.advance(1);
  const before = game.save();
  const results = [...game.resilience()].filter((x) => x !== undefined);
  expect(game.save()).toBe(before);
  expect(results[0]?.lows.food.value).toBeGreaterThan(0);
  const loss = results.find((x) => x.scenario === "harvest");
  expect(loss?.shortage).toMatchObject({ kind: "food", minutes: 14399 });
  expect(loss?.harm?.minutes).toBe(21599);
  const relief = results.find((x) => x.scenario === "harvest" && x.extra);
  expect(relief?.extra).toBe("food");
  expect(relief?.harm).toBeUndefined();
  const replay = load(before);
  replay.switchPlant(id, "off");
  const events = replay.advance(21599);
  expect(
    events.find(
      (e) => e.kind === "crew-danger" && e.message.includes("food shortfall"),
    )?.atMinute,
  ).toBe(game.snapshot().clock.elapsedMinutes + 14400);
  expect(replay.snapshot().crew.residents[0]?.treatment?.cause).toBe("hunger");
  const early = load(before);
  early.switchPlant(id, "off");
  expect(early.setLaunchManifest([{ itemId: "food", count: 1 }]).ok).toBe(true);
  expect(early.sendLander().ok).toBe(true);
  early.advance(21599);
  expect(early.snapshot().crew.residents[0]?.treatment).toBeUndefined();
  expect(early.snapshot().food.kilograms).toBeCloseTo(16);
}, 120000);

it("predicts the first power loss when wear breaks an occupied vault before supply", () => {
  const doc = JSON.parse(purificationSave()) as { state: CampaignState };
  const home = doc.state.structures.find((s) => s.vault?.occupiedBerths);
  if (!home) throw Error("Need vault");
  home.conditionPercent = 0.000001;
  home.powered = true;
  const game = load(JSON.stringify(doc));
  const [ordinary] = [...game.resilience()].filter((r) => r !== undefined);
  const events = game.advance(1);
  expect(
    events.some(
      (e) => e.kind === "structure-broken" && e.structureId === home.id,
    ),
  ).toBe(true);
  expect(events.some((e) => e.kind === "crew-danger")).toBe(true);
  expect(ordinary?.shortage).toMatchObject({ kind: "power", minutes: 0 });
});
