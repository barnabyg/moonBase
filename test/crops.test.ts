import { expect, it, beforeAll } from "vitest";
import { loadCampaign } from "../src/simulation";
import {
  crewLaunchSave,
  cropSave,
  staffedLabSave,
} from "./try-scenarios/campaign";
it("uses one imported pack to start two consecutive staple harvests on Crew meals", () => {
  const doc = JSON.parse(ready) as {
    state: { food: { nutrients: number; recovery?: unknown } };
  };
  // Earlier saves have no organic waste history.
  delete doc.state.food.recovery;
  doc.state.food.nutrients = 1;
  const game = load(JSON.stringify(doc));
  const id = greenhouse(game).id;
  game.fitCropKit(id);
  game.chooseCrop(id, "staple", "confirm");
  game.setCrewJob("botanist", 1, 1);
  game.advance(9 * 1440);
  expect(game.snapshot().food).toMatchObject({
    harvestedKilograms: 32,
    nutrients: 1,
    recovery: { packsMade: 1 },
  });
  const resumed = load(game.save());
  // A resting botanist waits two hours before sowing the second round.
  resumed.advance(9 * 1440 + 120);
  expect(resumed.snapshot().food.harvestedKilograms).toBe(64);
});
it("holds a full bin while packs are full and resumes an interrupted batch exactly once", () => {
  const doc = JSON.parse(ready) as {
    state: {
      food: {
        nutrients: number;
        recovery: {
          wasteKg: number;
          minutes: number;
          packsMade: number;
          overflowKg: number;
        };
      };
    };
  };
  doc.state.food.nutrients = 12;
  doc.state.food.recovery = {
    wasteKg: 20,
    minutes: 0,
    packsMade: 0,
    overflowKg: 0,
  };
  const game = load(JSON.stringify(doc));
  const id = greenhouse(game).id;
  game.fitCropKit(id);
  game.setHalfRations(true);
  game.advance(36);
  expect(game.snapshot().food.recovery).toMatchObject({
    wasteKg: 20,
    minutes: 0,
    packsMade: 0,
  });
  expect(game.snapshot().food.recovery.overflowKg).toBeCloseTo(0.01);
  game.setHalfRations(false);
  game.chooseCrop(id, "staple", "confirm");
  game.setCrewJob("botanist", 1, 1);
  game.advance(121);
  expect(game.snapshot().food.recovery.minutes).toBe(120);
  game.switchPlant(id, "off");
  game.advance(120);
  const resumed = load(game.save());
  expect(resumed.snapshot().food).toMatchObject({
    nutrients: 11,
    recovery: { minutes: 120, wasteKg: 20, packsMade: 0 },
  });
  resumed.chooseCrop(id, "science", "confirm");
  resumed.switchPlant(id, "on");
  resumed.advance(239);
  expect(resumed.snapshot().food.recovery.minutes).toBe(359);
  resumed.advance(1);
  expect(resumed.snapshot().food).toMatchObject({
    nutrients: 12,
    recovery: { wasteKg: 15, minutes: 0, packsMade: 1 },
  });
  expect(resumed.snapshot().food.recovery.overflowKg).toBeCloseTo(
    0.01 + 481 / 1800,
  );
});
let ready: string;
beforeAll(() => {
  ready = cropSave();
});
it("loses an interrupted crop, moves the projected date and recovers with another nutrient pack", () => {
  const game = load(ready);
  const s = () => greenhouse(game);
  const id = s().id;
  game.fitCropKit(id);
  game.chooseCrop(id, "staple", "confirm");
  game.setCrewJob("botanist", 1, 1);
  game.advance(180);
  const first = s().harvest;
  if (!first) throw Error("Missing forecast");
  expect(first.kilograms).toBe(32);
  expect(first.before).toBeCloseTo(
    game.snapshot().food.kilograms - (9 - 180 / 1440) * 3.2,
  );
  game.switchPlant(id, "off");
  const events = game.advance(120);
  expect(
    events.some(
      (event) =>
        event.kind === "crew-danger" &&
        event.message.includes("Lost 32 kg crop"),
    ),
  ).toBe(true);
  expect(s().growingMinutes).toBe(0);
  expect(s().harvest?.atMinute).toBeGreaterThan(first.atMinute);
  expect(game.snapshot().food.harvestedKilograms).toBe(0);
  game.switchPlant(id, "on");
  game.advance(1);
  expect(game.snapshot().food.nutrients).toBe(1);
  expect(s().growingMinutes).toBe(1);
  const date = s().harvest?.atMinute;
  game.setHalfRations(true);
  expect(s().harvest?.atMinute).toBeGreaterThan(date ?? Infinity);
});
function greenhouse(game: ReturnType<typeof load>) {
  const s = game
    .snapshot()
    .structures.find((s) => s.structureTypeId === "greenhouse");
  if (!s) throw Error("No Greenhouse");
  return s;
}
it("finishes Science before a queued fresh round and counts only food that fits", () => {
  const game = load(ready);
  const s = greenhouse(game);
  const science = game.snapshot().science;
  game.fitCropKit(s.id);
  game.chooseCrop(s.id, "fresh", "next");
  game.setCrewJob("botanist", 1, 1);
  game.advance(120 * 60 - s.growingMinutes);
  expect(game.snapshot().science).toBe(science + 20);
  expect(greenhouse(game).crop?.mode).toBe("fresh");
  game.advance(1);
  const doc = JSON.parse(game.save()) as {
    state: {
      structures: { id: string; growingMinutes: number }[];
      food: { kilograms: number };
    };
  };
  const hall = doc.state.structures.find((x) => x.id === s.id);
  if (!hall) throw Error("Missing greenhouse");
  hall.growingMinutes = 9 * 1440 - 1;
  doc.state.food.kilograms = 590;
  const saved = load(JSON.stringify(doc));
  expect(greenhouse(saved).harvest?.lost).toBeCloseTo(14);
  saved.advance(1);
  expect(saved.snapshot().food.kilograms).toBe(600);
  expect(saved.snapshot().food.harvestedKilograms).toBeCloseTo(10);
  expect(load(saved.save()).snapshot().food.recentVarieties).toEqual(["fresh"]);
});
function load(save: string) {
  const result = loadCampaign(save);
  if (!result.ok) throw Error(result.message);
  return result.campaign;
}
it("delivers kits and nutrient packs alongside food after commissioning", () => {
  const game = load(crewLaunchSave());
  expect(
    game.setLaunchManifest([
      { itemId: "crop-kit", count: 1 },
      { itemId: "nutrients", count: 2 },
      { itemId: "food", count: 1 },
    ]),
  ).toMatchObject({ ok: true });
  expect(game.sendLander().ok).toBe(true);
  game.advance(14400);
  expect(load(game.save()).snapshot().food).toMatchObject({
    kits: 1,
    nutrients: 2,
    kilograms: 32,
  });
});
it("requires a fitted kit and explicit consent before replacing Science with a staffed crop", () => {
  const game = load(ready);
  const id = greenhouse(game).id;
  expect(game.chooseCrop(id, "staple", "now").ok).toBe(false);
  expect(game.fitCropKit(id).ok).toBe(true);
  expect(game.fitCropKit(id).ok).toBe(false);
  expect(game.chooseCrop(id, "staple", "now").ok).toBe(false);
  expect(game.chooseCrop(id, "staple", "confirm").ok).toBe(true);
  game.advance(1);
  expect(game.snapshot().food.nutrients).toBe(3);
  expect(game.setCrewJob("botanist", 1, 1).ok).toBe(true);
  game.advance(480);
  const saved = load(game.save());
  expect(saved.snapshot().food.nutrients).toBe(2);
  const science = saved.snapshot().science;
  saved.advance(9 * 1440 - 480);
  expect(saved.snapshot().food.harvestedKilograms).toBe(32);
  expect(saved.snapshot().science).toEqual(science);
});

it("trades staple yield for ten days of dietary variety after keeping a fresh harvest", () => {
  function grow(mode: "staple" | "fresh") {
    const game = load(ready);
    const id = greenhouse(game).id;
    game.fitCropKit(id);
    game.chooseCrop(id, mode, "confirm");
    game.setCrewJob("botanist", 1, 1);
    game.advance(9 * 1440);
    game.chooseCrop(id, "science", "confirm");
    return game;
  }
  const staple = grow("staple").snapshot();
  const fresh = load(grow("fresh").save());
  const harvest = fresh.snapshot();
  expect(staple.food.kilograms - harvest.food.kilograms).toBeCloseTo(8);
  expect(staple.food.varietyUntil).toBeUndefined();
  expect(harvest.food.varietyUntil).toBe(harvest.clock.elapsedMinutes + 14400);
  const benefits = () => fresh.snapshot().crew.residents[0]?.wellbeing.factors;
  expect(benefits()).toContainEqual(
    expect.objectContaining({ label: "Dietary variety", points: 5 }),
  );
  fresh.advance(14399);
  expect(fresh.snapshot().food.varietyUntil).toBeDefined();
  fresh.advance(1);
  expect(fresh.snapshot().food.varietyUntil).toBeUndefined();
  expect(benefits()).not.toContainEqual(
    expect.objectContaining({ label: "Dietary variety" }),
  );
});

it("loses an interrupted trial and spends the next harvest's evidence once in the laboratory", () => {
  const game = load(staffedLabSave(ready, { x: 25, y: 38 }));
  const id = greenhouse(game).id;
  const lab = game.snapshot().crew.labs[0]?.id ?? "";
  game.fitCropKit(id);
  game.chooseCrop(id, "experimental", "confirm");
  game.setCrewJob("botanist", 1, 1);
  game.advance(60);
  expect(greenhouse(game).growingMinutes).toBe(60);
  game.switchPlant(id, "off");
  game.advance(1);
  expect(game.snapshot().food).toMatchObject({
    harvestedKilograms: 0,
    cropEvidence: 0,
  });
  const early = game.startProject("cultivation-trials", lab);
  expect(early.ok).toBe(false);
  if (!early.ok) expect(early.message).toContain("Experimental");
  game.switchPlant(id, "on");
  game.advance(3 * 1440);
  const resumed = load(game.save());
  resumed.advance(7 * 1440);
  expect(resumed.snapshot().food).toMatchObject({
    harvestedKilograms: 12,
    cropEvidence: 1,
  });
  // Earlier food histories name retained crops but have no dates or evidence count.
  const legacy = JSON.parse(resumed.save()) as {
    state: { food: { cropEvidence?: number; freshHarvestMinute?: number } };
  };
  delete legacy.state.food.cropEvidence;
  const study = load(JSON.stringify(legacy));
  expect(study.snapshot().food.cropEvidence).toBe(1);
  legacy.state.food.freshHarvestMinute =
    study.snapshot().clock.elapsedMinutes + 1;
  expect(loadCampaign(JSON.stringify(legacy)).ok).toBe(false);
  const science = study.snapshot().science;
  expect(study.startProject("cultivation-trials", lab).ok).toBe(true);
  study.setCrewJob("scientist", 1, 1);
  study.advance(2 * 1440);
  expect(study.snapshot().science).toBe(science + 15);
  expect(study.snapshot().food.cropEvidence).toBe(0);
  expect(load(study.save()).startProject("cultivation-trials", lab).ok).toBe(
    false,
  );
});
