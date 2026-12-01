import { describe, expect, it } from "vitest";
import { catalogue } from "../src/catalogue";
import { loadSample } from "./sample-saves";

describe("a save from before Deposits", () => {
  it("loads with none found, its observing site where it was, and its Prospecting finds them from then on", () => {
    const campaign = loadSample("version-51.moonbase");

    expect(campaign.snapshot().deposits).toEqual([]);
    expect(campaign.snapshot().observingSites).toMatchObject([
      {
        kindId: "dark",
        position: { x: 285.01819098194863, y: -227.2073916126383 },
      },
    ]);
  });

  it("loads with its extraction plant working as it did", () => {
    // A base in Daylight with an extraction plant, from before Deposits.
    const campaign = loadSample("version-35.moonbase");
    const plants = campaign
      .snapshot()
      .structures.filter(
        ({ structureTypeId }) => structureTypeId === "extraction-plant",
      );

    expect(plants.length).toBeGreaterThan(0);
    for (const { plant } of plants) expect(plant?.makesMore).toBeUndefined();
  });
});

describe("the sample save of format version 53", () => {
  // A base that prospected for metals, found the metals Deposit and built a
  // solar array and an extraction plant on it, the plant running for metals and
  // silicon in Daylight.
  it("loads with its metals Deposit where it was found, and the plant at its centre making more metals", () => {
    const campaign = loadSample("version-53.moonbase");
    const [deposit, ...others] = campaign.snapshot().deposits;
    expect(others).toEqual([]);
    expect(deposit).toMatchObject({
      kindId: "metals",
      position: { x: 85.65509151237522, y: 96.5435485757707 },
    });
    const plant = campaign
      .snapshot()
      .structures.find(
        ({ structureTypeId }) => structureTypeId === "extraction-plant",
      );
    expect(plant?.position).toEqual(deposit?.position);
    expect(plant?.plant).toMatchObject({
      running: true,
      batch: { recipeId: "metals-and-silicon" },
      makesMore: [
        {
          resource: { kind: "bulk-resource", resourceId: "metals" },
          times: 1 + catalogue.expeditions.deposits.makesMoreBy,
        },
      ],
    });
  });
});
