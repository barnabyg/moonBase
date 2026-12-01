import { describe, expect, it } from "vitest";
import { catalogue } from "../src/catalogue";
import { loadSample } from "./sample-saves";

const waterIceMinutes =
  (catalogue.expeditions.types.find(({ id }) => id === "water-ice")
    ?.awayEarthDays ?? Number.NaN) *
  24 *
  60;

describe("a save from before a worn Rover was away longer", () => {
  // Its water ice Expedition is away, and was set to its type's time, as every
  // Expedition was then.
  it("keeps the time it set its Expedition away for", () => {
    const campaign = loadSample("version-18.moonbase");
    const { expedition } = campaign.snapshot();
    expect(expedition?.stage).toBe("away");
    expect(expedition?.awayMinutes).toBe(waterIceMinutes);
  });
});

describe("the sample save of format version 52", () => {
  // A water ice Expedition a day away, sent with the Rover at 40%, so that
  // it is away longer than a Rover at full performance would be.
  it("loads with the time away its worn Rover set, which doesn't change as the Rover wears on", () => {
    const campaign = loadSample("version-52.moonbase");
    const before = campaign.snapshot().expedition;
    expect(before?.stage).toBe("away");
    expect(before?.awayMinutes).toBe(5436);
    expect(before?.awayMinutes).toBeGreaterThan(waterIceMinutes);

    campaign.advance(24 * 60);
    const after = campaign.snapshot();
    expect(after.rovers[0]?.conditionPercent).toBeLessThan(37);
    expect(after.expedition?.awayMinutes).toBe(5436);
    expect(after.expedition?.returnsAtMinute).toBe(before?.returnsAtMinute);
  });
});
