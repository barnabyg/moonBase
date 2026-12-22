import { describe, expect, it } from "vitest";
import { catalogue, type Export } from "../src/catalogue";
import {
  loadCampaign,
  saleValue,
  type Campaign,
  type GameEvent,
} from "../src/simulation";
import {
  describePriceFalls,
  formatExportPrice,
} from "../src/ui/launch-manifest-text";
import { scenarioOf } from "./scenario";
import { loadSample } from "./sample-saves";
import { freshSaveWith } from "./try-scenarios";

// Sample return (#354): an Expedition that brings back samples, an Export no
// Plant makes or uses, whose price falls with the kilograms sold so far.

const DESIGN = "sample-return";

const type = catalogue.expeditions.types.find(({ id }) => id === DESIGN);
const samples = catalogue.exports.find(
  ({ resourceId }) => resourceId === "samples",
);

function samplesExport(): Export {
  if (samples === undefined) throw new Error("expected samples as an Export");
  return samples;
}

/** Each step's price a kilogram, the first first, as the catalogue has them. */
const prices = [
  samples?.priceMillionDollarsPerKilogram ?? Number.NaN,
  ...(samples?.priceFalls?.thenMillionDollarsPerKilogram ?? []),
];
const step = samples?.priceFalls?.everyKilograms ?? Number.NaN;
/** A step's price, counting from the last if negative. */
const price = (index: number): number => prices.at(index) ?? Number.NaN;

interface Edited {
  unlockedDesignIds: string[];
  fundingMillionDollars: number;
  bulkResources: { resourceId: string; kilograms: number }[];
  exportsSold: { resourceId: string; kilograms: number }[];
}

/**
 * The base of the version-42 sample save, with the Mission Director in a
 * Habitat and the Lander free to fly, holding the samples given in stock,
 * having sold those given before, and with the Funding given.
 */
function baseWith({
  inStock,
  soldBefore,
  funding = 700,
}: {
  inStock: number;
  soldBefore: number;
  funding?: number;
}): Campaign {
  const document = JSON.parse(loadSample("version-42.moonbase").save()) as {
    state: Edited;
  };
  const { state } = document;
  state.unlockedDesignIds.push("survey-expeditions", DESIGN);
  state.fundingMillionDollars = funding;
  for (const stock of state.bulkResources) {
    if (stock.resourceId === "samples") stock.kilograms = inStock;
    if (stock.resourceId === "circuit-boards")
      stock.kilograms = catalogue.lander.returnMassKilograms;
  }
  state.exportsSold =
    soldBefore > 0 ? [{ resourceId: "samples", kilograms: soldBefore }] : [];
  const loaded = loadCampaign(JSON.stringify(document));
  if (!loaded.ok) throw new Error(loaded.message);
  return loaded.campaign;
}

function succeed(result: { ok: boolean; message?: string }): void {
  if (!result.ok) throw new Error(result.message);
}

function skipUntil(
  campaign: Campaign,
  kind: GameEvent["kind"],
): Extract<GameEvent, { kind: typeof kind }> {
  for (let skips = 0; skips < 50; skips++) {
    const found = campaign
      .advanceToNextEvent()
      .find((event) => event.kind === kind);
    if (found !== undefined) return found;
  }
  throw new Error(`No ${kind} event came.`);
}

describe("sample return", () => {
  it("comes with its own Design, past Survey Expeditions, and a Research Task that needs it and pays it back", () => {
    const design = catalogue.designs.find(({ id }) => id === DESIGN);
    const tasks = catalogue.researchTasks.filter(
      ({ requiresDesignId }) => requiresDesignId === DESIGN,
    );

    expect(type).toMatchObject({
      designId: DESIGN,
      kind: "bulk-resource",
      resourceId: "samples",
    });
    expect(design).toMatchObject({
      category: "mobility",
      starting: false,
      prerequisiteDesignIds: ["survey-expeditions"],
    });
    expect(tasks.reduce((total, task) => total + task.science, 0)).toBe(
      design?.scienceCost,
    );
  });

  it("is refused until its Design is unlocked, then brings back its samples as the Robot returns", () => {
    const locked = loadCampaign(freshSaveWith(() => undefined));
    if (!locked.ok) throw new Error(locked.message);
    expect(locked.campaign.startExpedition(DESIGN)).toMatchObject({
      ok: false,
      reason: "design-locked",
    });

    const loaded = loadCampaign(
      freshSaveWith((state) => {
        state.unlockedDesignIds.push("survey-expeditions", DESIGN);
      }),
    );
    if (!loaded.ok) throw new Error(loaded.message);
    const game = scenarioOf(loaded.campaign);
    expect(game.campaign.startExpedition(DESIGN)).toEqual({ ok: true });
    for (let hours = 0; game.state.expedition?.stage !== "away"; hours++) {
      if (hours > 48) throw new Error("It never left the map.");
      game.advance({ hours: 1 });
    }
    const { returnsAtMinute } = game.state.expedition;
    expect(
      (returnsAtMinute ?? 0) - game.state.clock.elapsedMinutes,
    ).toBeCloseTo((type?.awayEarthDays ?? Number.NaN) * 24 * 60, -2);

    // A function, as the loop above has narrowed what TypeScript thinks it is.
    const underWay = (): boolean => game.state.expedition !== undefined;
    for (let hours = 0; underWay(); hours++) {
      if (hours > 20 * 24) throw new Error("It never came back.");
      game.advance({ hours: 1 });
    }

    expect(
      game.state.bulkResources.find(
        ({ resourceId }) => resourceId === "samples",
      )?.kilograms,
    ).toBe(type?.kind === "bulk-resource" ? type.kilograms : Number.NaN);
  });
});

describe("the price of samples", () => {
  it.each([0, 20, 100, 160])(
    "earns more on a full Lander with 40 kg of samples replacing boards after %i kg sold",
    (soldBefore) => {
      function fly(sampleKg: number) {
        const campaign = baseWith({ inStock: 40, soldBefore });
        const load = [
          {
            resourceId: "circuit-boards",
            kilograms: catalogue.lander.returnMassKilograms - sampleKg,
          },
        ];
        if (sampleKg) load.push({ resourceId: "samples", kilograms: sampleKg });
        succeed(campaign.loadExports(load));
        const { exports, launchManifest, fundingMillionDollars } =
          campaign.snapshot();
        const value = exports.valueMillionDollars;
        expect(launchManifest.funds?.exportsMillionDollars).toBe(value);
        succeed(campaign.sendLander());
        expect(skipUntil(campaign, "lander-reached-earth")).toMatchObject({
          earnedMillionDollars: value,
        });
        expect(campaign.snapshot().fundingMillionDollars).toBe(
          fundingMillionDollars + value,
        );
        return value;
      }
      expect(fly(40)).toBeGreaterThan(fly(0));
    },
  );

  it("falls a step for each step's kilograms sold, and stays at the last", () => {
    const sold = samplesExport();

    for (const [index, each] of prices.entries()) {
      expect(saleValue(sold, step, index * step)).toBeCloseTo(each * step);
    }
    expect(saleValue(sold, step, 10 * step)).toBeCloseTo(price(-1) * step);
    expect(prices).toEqual([...prices].sort((a, b) => b - a));
  });

  it("sells kilograms that cross a step part at each price", () => {
    const sold = samplesExport();

    expect(saleValue(sold, step, step / 2)).toBeCloseTo(
      (price(0) + price(1)) * (step / 2),
    );
    // From none sold, across every step to the last.
    expect(saleValue(sold, prices.length * step, 0)).toBeCloseTo(
      prices.reduce((total, each) => total + each * step, 0),
    );
  });

  it("is paid as the Lander reaches Earth, as the Exports tab said, and the kilograms sold are kept", () => {
    const campaign = baseWith({ inStock: step, soldBefore: step / 2 });
    succeed(campaign.loadExports([{ resourceId: "samples", kilograms: step }]));
    const said = campaign.snapshot().exports.valueMillionDollars;
    expect(said).toBeCloseTo((price(0) + price(1)) * (step / 2));
    const funding = campaign.snapshot().fundingMillionDollars;
    succeed(campaign.sendLander());

    skipUntil(campaign, "lander-took-off");
    // Aboard, they count at the price they will fetch.
    expect(campaign.snapshot().exports.valueAboardMillionDollars).toBe(said);
    const reached = skipUntil(campaign, "lander-reached-earth");

    expect(reached).toMatchObject({ earnedMillionDollars: said });
    expect(campaign.snapshot().fundingMillionDollars).toBe(funding + said);
    expect(campaign.snapshot().exports.sold).toEqual([
      { resourceId: "samples", kilograms: step * 1.5 },
    ]);
    const saved = loadCampaign(campaign.save());
    if (!saved.ok) throw new Error(saved.message);
    expect(saved.campaign.snapshot().exports.sold).toEqual([
      { resourceId: "samples", kilograms: step * 1.5 },
    ]);
  });

  it("counts the samples to load after any aboard", () => {
    const document = JSON.parse(
      baseWith({ inStock: step, soldBefore: 0 }).save(),
    ) as {
      state: {
        lander: { exports: { resourceId: string; kilograms: number }[] };
      };
    };
    document.state.lander.exports = [
      { resourceId: "samples", kilograms: step },
    ];
    const loaded = loadCampaign(JSON.stringify(document));
    if (!loaded.ok) throw new Error(loaded.message);
    const { campaign } = loaded;
    succeed(campaign.loadExports([{ resourceId: "samples", kilograms: step }]));

    const { exports } = campaign.snapshot();
    expect(exports.valueAboardMillionDollars).toBeCloseTo(price(0) * step);
    expect(exports.valueMillionDollars).toBeCloseTo(price(1) * step);
  });

  it("lets the manifest cost what the Funding and the samples to load come to at the falling price, and no more", () => {
    const soldBefore = 2 * step;
    const toLoad = [{ resourceId: "samples", kilograms: step }];
    const value = price(2) * step;
    const manifest = [{ itemId: "water", count: 5 }];
    const probe = baseWith({ inStock: step, soldBefore });
    succeed(probe.setLaunchManifest(manifest));
    const cost = probe.snapshot().launchManifest.costMillionDollars;
    // Short by less than the samples would sell for at the first price, but
    // by more than they sell for now.
    const short = baseWith({
      inStock: step,
      soldBefore,
      funding: cost - value - 5,
    });
    succeed(short.loadExports(toLoad));
    const enough = baseWith({
      inStock: step,
      soldBefore,
      funding: cost - value + 5,
    });
    succeed(enough.loadExports(toLoad));

    expect(short.snapshot().launchManifest.funds?.exportsMillionDollars).toBe(
      value,
    );
    expect(short.setLaunchManifest(manifest)).toMatchObject({ ok: false });
    expect(enough.setLaunchManifest(manifest)).toEqual({ ok: true });
  });
});

describe("the Exports tab's samples", () => {
  it("says what the next kilogram sells for, after those sold, aboard and to load", () => {
    const campaign = baseWith({ inStock: step, soldBefore: step / 2 });
    const sold = samplesExport();
    expect(formatExportPrice(sold, campaign.snapshot().exports)).toBe(
      `$${price(0)}M a kg next`,
    );

    succeed(campaign.loadExports([{ resourceId: "samples", kilograms: step }]));

    expect(formatExportPrice(sold, campaign.snapshot().exports)).toBe(
      `$${price(1)}M a kg next`,
    );
  });

  it("says how the price falls", () => {
    expect(describePriceFalls(samplesExport())).toBe(
      "Samples sell for less as more are sold: $4.25M a kg for the first 40 kg, $4M for the next 40 kg, $3.75M for the next 40 kg and $3.5M from 120 kg on.",
    );
  });
});
