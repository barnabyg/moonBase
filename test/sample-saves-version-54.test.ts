import { describe, expect, it } from "vitest";
import { loadSample } from "./sample-saves";

function untilBack(campaign: ReturnType<typeof loadSample>): void {
  for (let hours = 0; campaign.snapshot().expedition !== undefined; hours++) {
    if (hours > 20 * 24) throw new Error("The Expedition never came back.");
    campaign.advance(60);
  }
}

describe("a save from before Landmarks", () => {
  // A Survey under way, from format version 46.
  it("loads with none surveyed, and its Survey comes back as it would have", () => {
    const campaign = loadSample("version-46.moonbase");
    expect(campaign.snapshot().surveyedLandmarkIds).toEqual([]);
    expect(campaign.snapshot().expedition?.typeId).toBe("survey");
    const before = campaign.snapshot().science;

    untilBack(campaign);

    expect(campaign.snapshot().science).toBeGreaterThanOrEqual(before + 25);
    expect(campaign.snapshot().surveyedLandmarkIds).toEqual([]);
  });
});

describe("the sample save of format version 54", () => {
  // A base that surveyed the old landing site and has an Expedition away to
  // the lava tube skylight.
  it("loads with the old landing site surveyed and the skylight's Expedition away, which pays its Science once back", () => {
    const campaign = loadSample("version-54.moonbase");
    expect(campaign.snapshot().surveyedLandmarkIds).toEqual([
      "old-landing-site",
    ]);
    expect(campaign.snapshot().expedition).toMatchObject({
      typeId: "lava-tube-skylight",
      stage: "away",
      returnsAtMinute: 29597,
      reward: { kind: "science", science: 150 },
    });
    expect(campaign.startExpedition("old-landing-site")).toMatchObject({
      ok: false,
      reason: "surveyed",
    });
    expect(campaign.startExpedition("lava-tube-skylight")).toMatchObject({
      ok: false,
      reason: "under-way",
    });
    const before = campaign.snapshot().science;

    untilBack(campaign);

    expect(campaign.snapshot().science).toBeGreaterThanOrEqual(before + 150);
    expect(campaign.snapshot().surveyedLandmarkIds).toEqual([
      "old-landing-site",
      "lava-tube-skylight",
    ]);
    expect(campaign.startExpedition("old-landing-site")).toMatchObject({
      ok: false,
      reason: "surveyed",
    });
  });
});
