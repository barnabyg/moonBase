import { it, expect } from "vitest";
import { loadSample } from "./sample-saves";
import { load } from "./arrival-trials";

it("keeps the paid treatment and old Batch on a newly upgraded plant across reloads", () => {
  const game = loadSample("version-58.moonbase");
  const before = game.snapshot();
  expect(before.crew.care.patients[0]).toMatchObject({
    cause: "dehydration",
    paid: true,
    minutes: 180,
  });
  expect(before.food.recovery.wasteKg).toBeCloseTo(0.28333);
  expect(before.crew.sustainability.population.minutes).toBe(170);
  const replay = load(game.save());
  game.advance(27);
  expect(game.snapshot().crew.waterRecovery.returnedKilograms).toBeCloseTo(2.8);
  expect(game.snapshot().crew.waterRecovery.recoveryPerDay).toBeCloseTo(86.4);
  expect(game.snapshot().crew.care.supplies).toBe(before.crew.care.supplies);
  replay.advance(27);
  expect(replay.save()).toBe(game.save());
});
