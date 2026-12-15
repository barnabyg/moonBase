import { expect, it, beforeAll } from "vitest";
import { loadCampaign } from "../src/simulation";
import { crewLaunchSave, cropSave } from "./try-scenarios/campaign";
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
