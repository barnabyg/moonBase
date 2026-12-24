import { readFileSync } from "node:fs";
import { formatEvent } from "../src/ui/notifications-text";
import type { CampaignState } from "../src/simulation/campaign";
import { it, expect } from "vitest";
import { loadCampaign } from "../src/simulation";
import { surveyBaseSave } from "./deposits-base";
import { saveWith, stockOf, fillStocks } from "./try-scenarios/save-editing";

function load(save: string) {
  const x = loadCampaign(save);
  if (!x.ok) throw Error(x.message);
  return x.campaign;
}

// A controlled comparison. The matched legacy save has the same known site,
// Rover, weather, plant batches and orders but no processLoad field.
const cases = [
  {
    name: "before extraction",
    version: 0,
    metals: 0,
    silicon: 0,
    boards: 0,
    wafers: 0,
  },
  {
    name: "extracting and making wafers",
    version: 35,
    metals: 71.44,
    silicon: 0.62,
    boards: 0,
    wafers: 40.12,
  },
  {
    name: "full Return Mass",
    version: 23,
    metals: 117.3,
    silicon: 125,
    boards: 154.5,
    wafers: 0.21917,
  },
];
function prepare(v: number, resource: string) {
  const src =
    v === 0
      ? surveyBaseSave()
      : readFileSync(`test/saves/version-${v}.moonbase`, "utf8");
  const base = load(
    saveWith(load(src), (s) => {
      fillStocks(s);
      if (v === 23) {
        stockOf(s, "circuit-boards", 100);
        stockOf(s, "metals", 150);
        stockOf(s, "silicon", 125);
      }
    }),
  );
  if (v === 23)
    expect(
      base.loadExports([{ resourceId: "circuit-boards", kilograms: 100 }]),
    ).toMatchObject({ ok: true });

  // Recreate the previous save format just after ordering a return visit.
  expect(base.startExpedition("water-ice").ok).toBe(true);
  const save = JSON.parse(base.save()) as {
    version: number;
    state: CampaignState;
  };
  save.version = 70;
  save.state.unlockedDesignIds.push("prospecting-expeditions");
  save.state.deposits = [{ kindId: resource, position: { x: 175, y: 0 } }];
  const trip = save.state.expeditions[0];
  if (!trip) throw Error("Missing journey");
  trip.typeId = "prospecting-" + resource;
  trip.processLoad = true;
  const game = load(JSON.stringify(save));
  const plant = game
    .snapshot()
    .structures.find((s) => s.structureTypeId === "extraction-plant");
  if (plant)
    expect(game.setPlantRecipe(plant.id, "metals-and-silicon").ok).toBe(true);
  expect(game.snapshot().unlockedDesignIds).toContain("survey-expeditions");
  expect(game.snapshot().unlockedDesignIds).not.toContain(
    "prospecting-expeditions",
  );
  game.advance(1440);
  expect(game.snapshot().expedition?.stage).toBe("away");
  return game.save();
}
function unload(game: ReturnType<typeof load>) {
  for (let i = 0; i < 40 * 24; i++) {
    const event = game
      .advance(60)
      .find((e) => e.kind === "expedition-returned");
    if (event) return event;
  }
  throw Error("The Expedition never unloaded.");
}

it("finishes an old first trip, then finds the other Deposit on a Survey", () => {
  const save = JSON.parse(prepare(0, "silicon")) as {
    version: number;
    state: CampaignState;
  };
  save.version = 70;
  save.state.unlockedDesignIds = ["prospecting-expeditions"];
  save.state.deposits = [];
  for (const trip of save.state.expeditions) delete trip.processLoad;
  const game = load(JSON.stringify(save));
  expect(unload(game)).toMatchObject({
    depositKindId: "silicon",
    kilograms: 20,
  });
  expect(game.startExpedition("prospecting-silicon").ok).toBe(false);
  expect(game.startExpedition("survey").ok).toBe(true);
  game.advance(12 * 1440);
  expect(game.snapshot().deposits.map((d) => d.kindId)).toEqual([
    "silicon",
    "metals",
  ]);
});

it("rejects a processed load without the matching Deposit", () => {
  const save = JSON.parse(prepare(0, "silicon")) as { state: CampaignState };
  save.state.deposits = [];
  expect(loadCampaign(JSON.stringify(save)).ok).toBe(false);
});

for (const resource of ["metals", "silicon"]) {
  it.each(cases)(
    resource + " $name: complete old raw and processed loads after migration",
    ({ version, metals, silicon, boards, wafers }) => {
      const save = prepare(version, resource);
      const legacy = JSON.parse(save) as { state: CampaignState };
      for (const trip of legacy.state.expeditions) delete trip.processLoad;
      for (const processed of [false, true]) {
        const game = load(processed ? save : JSON.stringify(legacy));
        const before = game.snapshot();
        const mass = before.exports;
        expect(mass.returnMassKilograms - mass.departureKilograms).toBe(
          version === 23 ? 0 : 100,
        );
        const spares = (s: typeof before) =>
          s.stockpile.components.find(
            (x) => x.componentId === "spare-component",
          )?.count ?? 0;
        const quantity =
          (resource === "metals" ? 30 : 20) - (processed ? 10 : 0);
        expect(before.expedition?.reward).toMatchObject({
          kilograms: quantity,
        });
        const event = unload(game);
        const after = game.snapshot();
        expect(event.kilograms).toBe(quantity);
        if (processed)
          expect(formatEvent(event)).toContain(
            resource === "metals"
              ? "20 kg of metals and 2 spare Components"
              : "10 kg of silicon and 12 Science",
          );
        expect(spares(after) - spares(before)).toBe(
          processed && resource === "metals" ? 2 : 0,
        );
        expect(after.science - before.science).toBe(
          processed && resource === "silicon" ? 12 : 0,
        );
        for (const [id, stock] of Object.entries({
          metals,
          silicon,
          wafers,
          "circuit-boards": boards,
        })) {
          expect(
            after.bulkResources.find((x) => x.resourceId === id)?.kilograms,
          ).toBeCloseTo(stock + (id === resource ? quantity : 0), 4);
        }
        expect(game.snapshot().expedition).toBeUndefined();
      }
    },
  );
}
