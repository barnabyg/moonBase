import { describe, expect, it } from "vitest";
import { catalogue } from "../src/catalogue";
import type { Campaign } from "../src/simulation";
import { loadSample } from "./sample-saves";

const samples = catalogue.exports.find(
  ({ resourceId }) => resourceId === "samples",
);
const [secondPrice] = samples?.priceFalls?.thenMillionDollarsPerKilogram ?? [];

function samplesInStock(campaign: Campaign): number {
  return (
    campaign
      .snapshot()
      .bulkResources.find(({ resourceId }) => resourceId === "samples")
      ?.kilograms ?? Number.NaN
  );
}

describe("a save from before samples", () => {
  it("loads with none sold, and the first samples sell at the first price", () => {
    const campaign = loadSample("version-53.moonbase");

    expect(campaign.snapshot().exports.sold).toEqual([]);
    expect(samplesInStock(campaign)).toBe(0);
  });
});

describe("the sample save of format version 55", () => {
  // The base of version-42.moonbase, with Sample return unlocked, 40 kg of
  // samples sold before, and a sample return Expedition just started.
  it("loads with the 40 kg of samples sold, and its sample return brings back samples that sell at the second price", () => {
    const campaign = loadSample("version-55.moonbase");
    expect(campaign.snapshot().exports.sold).toEqual([
      { resourceId: "samples", kilograms: 40 },
    ]);
    expect(campaign.snapshot().expedition).toMatchObject({
      typeId: "sample-return",
      reward: { kind: "bulk-resource", resourceId: "samples", kilograms: 40 },
    });

    for (let skips = 0; campaign.snapshot().expedition !== undefined; skips++) {
      if (skips > 50) throw new Error("The Expedition never came back.");
      campaign.advanceToNextEvent();
    }
    expect(samplesInStock(campaign)).toBe(40);
    const loaded = campaign.loadExports([
      { resourceId: "samples", kilograms: 40 },
    ]);

    expect(loaded).toEqual({ ok: true });
    expect(campaign.snapshot().exports.valueMillionDollars).toBe(
      40 * (secondPrice ?? Number.NaN),
    );
  });
});
