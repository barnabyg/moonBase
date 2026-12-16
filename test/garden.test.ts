import type { CampaignState } from "../src/simulation/campaign";
import { expect, it, beforeAll } from "vitest";
import { loadCampaign } from "../src/simulation";
import { cropSave } from "./try-scenarios/campaign";
import { gardenSave } from "./try-scenarios/garden";
let ready: string;
beforeAll(() => {
  ready = gardenSave(cropSave());
});
function load(save = ready) {
  const game = loadCampaign(save);
  if (!game.ok) throw Error(game.message);
  return game.campaign;
}
it("expands a growing hall, keeping one botanist workplace across reload", () => {
  const game = load();
  const plan = game.snapshot().undertakings.find((p) => p.kind === "garden");
  expect(plan?.kilowatts).toBe(3.5);
  const id = plan?.siteId ?? "";
  for (let n = 0; n < 4; n++)
    expect(game.installStage(id)).toEqual({ ok: true });
  const snap = load(game.save()).snapshot();
  expect(
    snap.undertakings.find((p) => p.kind === "garden")?.stages[3],
  ).toMatchObject({ kilograms: 240, localKilograms: 180 });
  expect(
    snap.crew.jobs.filter((j) => j.specialism === "botanist"),
  ).toHaveLength(1);
});

function commissioned() {
  const game = load();
  const id =
    game.snapshot().structures.find((s) => s.structureTypeId === "growing-hall")
      ?.id ?? "";
  for (let i = 0; i < 3; i++)
    expect(game.installStage(id)).toEqual({ ok: true });
  game.chooseCrop(id, "staple", "confirm");
  game.setCrewJob("botanist", 1, 1);
  return { game, id };
}
it("loses sown nutrients, delays the forecast and counts each retained harvest once", () => {
  const { game, id } = commissioned();
  const hall = () => game.snapshot().structures.find((s) => s.id === id);
  game.advance(120);
  const first = hall()?.harvest;
  expect(first?.kilograms).toBe(192);
  expect(game.snapshot().food.nutrients).toBe(4);
  game.switchPlant(id, "off");
  game.advance(60);
  expect(hall()?.growingMinutes).toBe(0);
  expect(hall()?.harvest?.needs).toMatch(/Switch on/);
  game.switchPlant(id, "on");
  game.advance(60);
  expect(hall()?.harvest?.atMinute).toBeGreaterThan(
    first?.atMinute ?? Infinity,
  );
  expect(game.snapshot().food.nutrients).toBe(2);
  const now = game.snapshot().clock.elapsedMinutes;
  const due = hall()?.harvest?.atMinute ?? 0;
  game.advance(due - now);
  const resumed = load(game.save());
  expect(
    resumed.snapshot().undertakings.find((p) => p.kind === "garden")?.results,
  ).toBe(1);
  resumed.advance(10 * 1440);
  const snap = load(resumed.save()).snapshot();
  expect(snap.undertakings.find((p) => p.kind === "garden")?.results).toBe(2);
  expect(snap.food.harvestedKilograms).toBe(384);
});
it("refuses commissioning without life support and loses the crop when the Crew vault fails", () => {
  const { game, id } = commissioned();
  game.advance(120);
  const doc = JSON.parse(game.save()) as { state: CampaignState };
  const home = doc.state.structures.find((s) => s.vault);
  if (!home) throw Error("No vault");
  home.conditionPercent = 0;
  home.powered = false;
  const interrupted = load(JSON.stringify(doc));
  interrupted.advance(1);
  expect(
    interrupted.snapshot().structures.find((s) => s.id === id)?.growingMinutes,
  ).toBe(0);
  expect(
    interrupted.snapshot().undertakings.find((p) => p.kind === "garden")
      ?.problem,
  ).toMatch(/oxygen/);
  doc.state.undertakings?.[0]?.stages.pop();
  const blocked = load(JSON.stringify(doc));
  expect(blocked.installStage(id)).toMatchObject({
    ok: false,
    message: expect.stringContaining("oxygen") as string,
  });
});
