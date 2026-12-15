import { stockOf } from "./try-scenarios/save-editing";
import { listAttention } from "../src/ui/attention-text";
import { loadSample } from "./sample-saves";
import { worn } from "./worn";
import { expect, it, beforeAll } from "vitest";
import { loadCampaign } from "../src/simulation";
import { arrayWorksSave } from "./try-scenarios/campaign";
import type { CampaignState } from "../src/simulation/campaign";

function load(save: string) {
  const loaded = loadCampaign(save);
  if (!loaded.ok) throw Error(loaded.message);
  return loaded.campaign;
}
let ready: string;
beforeAll(() => {
  ready = arrayWorksSave();
});
it("requires a completed casting furnace batch for the materials study", () => {
  const game = load(ready);
  const lab = game.snapshot().crew.labs[0]?.id ?? "";
  const early = game.startProject("materials-study", lab);
  expect(early.ok).toBe(false);
  if (!early.ok) expect(early.message).toContain("furnace");
  game.advance(60 * 60);
  expect(load(game.save()).startProject("materials-study", lab)).toEqual({
    ok: true,
  });
});

function studied() {
  const game = load(ready);
  const lab = game.snapshot().crew.labs[0]?.id ?? "";
  const works =
    game.snapshot().structures.find((s) => s.structureTypeId === "array-works")
      ?.id ?? "";
  expect(game.setPlantRecipe(works, "thin-film-panels").ok).toBe(false);
  game.advance(60 * 60);
  game.switchPlant(works, "off");
  expect(game.startProject("materials-study", lab).ok).toBe(true);
  game.setCrewJob("scientist", 1, 1);
  game.advance(1440 * 2);
  return { game, works };
}
const panels = (game: ReturnType<typeof load>) =>
  game
    .snapshot()
    .stockpile.components.find((s) => s.componentId === "thin-film-solar-panel")
    ?.count;
it("requires the Design and every minute of engineering work, paying inputs once", () => {
  const { game, works } = studied();
  const doc = JSON.parse(game.save()) as { state: CampaignState };
  doc.state.unlockedDesignIds = doc.state.unlockedDesignIds.filter(
    (id) => id !== "thin-film-solar-cells",
  );
  expect(
    load(JSON.stringify(doc)).setPlantRecipe(works, "thin-film-panels").ok,
  ).toBe(false);
  expect(game.setPlantRecipe(works, "thin-film-panels")).toEqual({ ok: true });
  game.switchPlant(works, "on");
  const metal = (g: typeof game) =>
    g.snapshot().bulkResources.find((r) => r.resourceId === "metals")
      ?.kilograms ?? 0;
  const before = metal(game);
  game.advance(480);
  const staffing = () =>
    listAttention(game.snapshot(), game.forecasts()).find(
      (l) => l.id === "plants-staffing",
    );
  expect(staffing()).toMatchObject({
    text: expect.stringContaining("engineer") as string,
    leadsTo: { kind: "map", subject: { kind: "structure", id: works } },
  });
  expect(metal(game)).toBe(before);
  expect(panels(game)).toBe(1);
  expect(game.reserveCrew("engineer-0", works)).toEqual({ ok: true });
  game.advance(60);
  expect(staffing()).toBeUndefined();
  expect(before - metal(game)).toBeCloseTo(24);
  game.setCrewJob("engineer", 0, 1);
  const resumed = load(game.save());
  resumed.advance(480);
  expect(panels(resumed)).toBe(1);
  resumed.setCrewJob("engineer", 1, 1);
  resumed.switchPlant(works, "off");
  resumed.advance(1440 * 2);
  expect(panels(resumed)).toBe(2);
  expect(before - metal(resumed)).toBeCloseTo(24);
});

function fabricated() {
  const { game, works } = studied();
  game.setPlantRecipe(works, "thin-film-panels");
  game.switchPlant(works, "on");
  game.reserveCrew("engineer-0", works);
  for (let i = 0; i < 144 && panels(game) === 1; i++) game.advance(30);
  game.switchPlant(works, "off");
  game.setCrewJob("engineer", 0, 1);
  return load(game.save());
}
function planArray(game: ReturnType<typeof load>, x = 15) {
  const result = game.planConstruction({
    structureTypeId: "solar-array",
    position: { x, y: 54 },
  });
  if (!result.ok) throw Error(result.message);
  return result.constructionId;
}
it("reserves locally manufactured parts once and carries them through commissioning and salvage", () => {
  const game = fabricated();
  const id = planArray(game);
  const other = planArray(game, 35);
  const snap = game.snapshot();
  expect(snap.constructions[0]?.localComponents).toContainEqual({
    componentId: "thin-film-solar-panel",
    count: 1,
  });
  expect(snap.constructions[1]?.localComponents).not.toContainEqual({
    componentId: "thin-film-solar-panel",
    count: 1,
  });
  game.cancelConstruction(other);
  game.advance(2880);
  expect(game.snapshot().constructions).toEqual([]);
  expect(game.snapshot().crew.advancedInstalled).toBe(1);
  expect(
    game.snapshot().structures.find((s) => s.id === id)?.localComponents,
  ).toContainEqual({ componentId: "thin-film-solar-panel", count: 1 });
  const damaged = worn(game, id, 60, 20);
  damaged.advance(2880);
  expect(
    damaged.snapshot().structures.find((s) => s.id === id)?.conditionPercent,
  ).toBeGreaterThan(60);
  expect(damaged.snapshot().crew.advancedInstalled).toBe(1);
  expect(game.dismantleStructure(id).ok).toBe(true);
  game.advance(2880);
  const resumed = load(game.save());
  expect(resumed.snapshot().structures.some((s) => s.id === id)).toBe(false);
  expect(resumed.snapshot().crew.advancedInstalled).toBe(1);
  expect(panels(resumed)).toBe(0);
});

it("returns a local panel in transit, never one already assembled, even after saving", () => {
  const game = fabricated();
  const id = planArray(game);
  const at = () => game.snapshot().constructions[0];
  for (let n = 0; n < 360 && !at()?.componentsTaken; n++) game.advance(10);
  expect(at()?.stage).toBe("component-delivery");
  const back = load(game.save());
  expect(back.cancelConstruction(id).ok).toBe(true);
  expect(panels(back)).toBe(2);
  expect(back.snapshot().crew.availableLocal).toContainEqual({
    componentId: "thin-film-solar-panel",
    count: 1,
  });
  for (
    let n = 0;
    n < 360 && (at()?.stage !== "assembly" || (at()?.stageProgress ?? 0) < 0.4);
    n++
  )
    game.advance(10);
  expect(at()?.stage).toBe("assembly");
  const used = load(game.save());
  expect(used.cancelConstruction(id).ok).toBe(true);
  expect(panels(used)).toBe(1);
  expect(used.snapshot().crew.availableLocal).toContainEqual({
    componentId: "thin-film-solar-panel",
    count: 0,
  });
  expect(used.snapshot().crew.advancedInstalled).toBe(0);
  const corrupt = JSON.parse(game.save()) as { state: CampaignState };
  const rec = corrupt.state.production?.find(
    (p) => p.componentId === "thin-film-solar-panel",
  );
  if (!rec) throw Error("Missing production");
  rec.made = 0;
  expect(loadCampaign(JSON.stringify(corrupt)).ok).toBe(false);
});

it("accepts old furnace evidence without assigning origins to old stock", () => {
  const old = loadSample("version-58.moonbase");
  expect(old.snapshot().crew.advancedInstalled).toBe(0);
  expect(old.snapshot().crew.availableLocal).toEqual([]);
  const doc = JSON.parse(old.save()) as { state: CampaignState };
  doc.state.spareComponentSufficiency.current.made = 1;
  expect(load(JSON.stringify(doc)).snapshot().crew.furnaceBatch).toBe(true);
});

it("uses the only feedstock on the staffed line in either commissioning order", () => {
  const { game, works } = studied();
  expect(game.setPlantRecipe(works, "thin-film-panels").ok).toBe(true);
  game.switchPlant(works, "on");
  const doc = JSON.parse(game.save()) as { state: CampaignState };
  const s = doc.state,
    line = s.structures.find((x) => x.id === works),
    cable = s.cables.find((c) => c.toStructureId === works);
  if (!line || !cable) throw Error();
  const other = { ...line, id: "second", position: { x: 60, y: 40 } };
  s.structures.push(other);
  s.cables.push({ ...cable, toStructureId: other.id, end: other.position });
  stockOf(s, "metals", 24);
  stockOf(s, "silicon", 12);
  for (const id of [works, other.id]) {
    const trial = load(JSON.stringify(doc));
    expect(trial.reserveCrew("engineer-0", id).ok).toBe(true);
    trial.advance(1);
    expect(
      trial.snapshot().structures.find((b) => b.id === id)?.plant?.batch
        ?.recipeId,
    ).toBe("thin-film-panels");
    expect(
      trial
        .snapshot()
        .structures.find(
          (b) => b.id !== id && b.structureTypeId === "array-works",
        )?.powered,
    ).toBe(false);
  }
});
