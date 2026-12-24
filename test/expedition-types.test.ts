import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { catalogue, type ExpeditionType } from "../src/catalogue";
import { loadCampaign, saleValue } from "../src/simulation";
import { scenarioOf, type Scenario } from "./scenario";
import { freshSaveWith } from "./try-scenarios";

const SURVEYS = "survey-expeditions";

function typeOf(id: string): ExpeditionType {
  const found = catalogue.expeditions.types.find((type) => type.id === id);
  if (found === undefined) throw new Error(`expected an Expedition "${id}"`);
  return found;
}

/** A Campaign with these Designs unlocked. */
function baseWith(designs: readonly string[]): Scenario {
  const loaded = loadCampaign(
    freshSaveWith((state) => {
      state.unlockedDesignIds.push(...designs);
    }),
  );
  if (!loaded.ok) throw new Error(loaded.message);
  return scenarioOf(loaded.campaign);
}

function bulk(game: Scenario, resourceId: string): number {
  return (
    game.state.bulkResources.find((stock) => stock.resourceId === resourceId)
      ?.kilograms ?? 0
  );
}

function untilBack(game: Scenario): void {
  for (let hours = 0; game.state.expedition !== undefined; hours++) {
    if (hours > 40 * 24) throw new Error("The Expedition never came back.");
    game.advance({ hours: 1 });
  }
}

describe("the types of Expedition", () => {
  it("offers only water ice until a Design brings another", () => {
    const game = baseWith([]);

    expect(game.campaign.startExpedition("survey")).toMatchObject({
      ok: false,
      reason: "design-locked",
    });
    expect(game.state.expedition).toBeUndefined();
    expect(game.campaign.startExpedition("water-ice")).toEqual({ ok: true });
  });

  it("refuses a type there is no such thing as", () => {
    expect(baseWith([]).campaign.startExpedition("treasure")).toMatchObject({
      ok: false,
      reason: "unknown-type",
    });
  });

  it("goes for water ice when no type is asked for", () => {
    const game = baseWith([]);

    game.campaign.startExpedition();

    expect(game.state.expedition?.typeId).toBe("water-ice");
  });

  it("allows one under way for each Rover, whatever its type", () => {
    const game = baseWith([SURVEYS]);
    game.campaign.startExpedition("water-ice");

    expect(game.campaign.startExpedition("survey")).toMatchObject({
      ok: false,
      reason: "no-free-rover",
    });
  });

  it.each(["prospecting-metals", "prospecting-silicon"])(
    "refuses unstaffed %s even after discovery",
    (id) => {
      const game = baseWith([SURVEYS]);
      expect(game.campaign.startExpedition(id).ok).toBe(false);
      for (let i = 0; i < 2; i++) {
        expect(game.campaign.startExpedition("survey").ok).toBe(true);
        untilBack(game);
      }
      expect(game.campaign.startExpedition(id).ok).toBe(false);
    },
  );

  it("pays a survey in Science, and brings back nothing to store", () => {
    const game = baseWith([SURVEYS]);
    const ice = bulk(game, "water-ice");
    expect(game.campaign.startExpedition("survey")).toEqual({ ok: true });
    const before = game.state.science;

    untilBack(game);

    expect(game.state.science).toBeGreaterThanOrEqual(before + 25);
    expect(bulk(game, "water-ice")).toBe(ice);
  });

  it("is away for as long as its type says", () => {
    const game = baseWith([SURVEYS]);
    game.campaign.startExpedition("survey");
    for (let hours = 0; game.state.expedition?.stage !== "away"; hours++) {
      if (hours > 240) throw new Error("It never left the map.");
      game.advance({ hours: 1 });
    }

    const { returnsAtMinute } = game.state.expedition;

    expect(
      (returnsAtMinute ?? 0) - game.state.clock.elapsedMinutes,
    ).toBeCloseTo(typeOf("survey").awayEarthDays * 24 * 60, -2);
  });

  it("values each sample load above circuit boards and below precision optics at every tier", () => {
    const type = typeOf("sample-return");
    if (type.kind !== "bulk-resource") throw new Error("expected a resource");
    const sold = catalogue.exports.find(
      ({ resourceId }) => resourceId === type.resourceId,
    );
    if (!sold?.priceFalls) throw new Error("expected sample prices to fall");
    const { everyKilograms, thenMillionDollarsPerKilogram } = sold.priceFalls;
    const loadValue = (id: string) => {
      const product = catalogue.exports.find(
        ({ resourceId }) => resourceId === id,
      );
      if (!product) throw new Error("expected an Export");
      return saleValue(product, type.kilograms, 0);
    };
    for (let i = 0; i <= thenMillionDollarsPerKilogram.length; i++) {
      const value = saleValue(sold, type.kilograms, i * everyKilograms);
      expect(value).toBeGreaterThan(loadValue("circuit-boards"));
      expect(value).toBeLessThan(loadValue("precision-optics"));
    }
  });

  it("carries on as water ice from an older save with one under way", () => {
    const game = baseWith([]);
    game.campaign.startExpedition("water-ice");
    const save = JSON.parse(game.campaign.save()) as {
      version: number;
      state: {
        expedition?: { typeId?: string };
        expeditions?: { typeId?: string }[];
      };
    };
    // As format version 45 kept it: one Expedition, with no type.
    const [expedition] = save.state.expeditions ?? [];
    if (expedition === undefined) throw new Error("expected one under way");
    delete expedition.typeId;
    delete save.state.expeditions;
    save.state.expedition = expedition;
    save.version = 45;

    const loaded = loadCampaign(JSON.stringify(save));

    if (!loaded.ok) throw new Error(loaded.message);
    expect(loaded.campaign.snapshot().expedition?.typeId).toBe("water-ice");
  });
});

describe("the sample save of format version 46", () => {
  it("loads with a Survey under way, which pays its Science", () => {
    const loaded = loadCampaign(
      readFileSync("test/saves/version-46.moonbase", "utf8"),
    );
    if (!loaded.ok) throw new Error(loaded.message);
    const game = scenarioOf(loaded.campaign);
    expect(game.state.expedition).toMatchObject({
      typeId: "survey",
      reward: { kind: "science", science: 25 },
    });
    const before = game.state.science;

    untilBack(game);

    expect(game.state.science).toBeGreaterThanOrEqual(before + 25);
  });
});
