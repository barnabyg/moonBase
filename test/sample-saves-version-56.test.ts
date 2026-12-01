import { describe, expect, it } from "vitest";
import type { Campaign, Snapshot } from "../src/simulation";
import { loadSample } from "./sample-saves";

function waterIce(state: Snapshot): number {
  return (
    state.bulkResources.find(({ resourceId }) => resourceId === "water-ice")
      ?.kilograms ?? Number.NaN
  );
}

/** Skips from event to event until no Expedition is under way. */
function untilAllBack(campaign: Campaign): void {
  for (let skips = 0; campaign.snapshot().expeditions.length > 0; skips++) {
    if (skips > 300) throw new Error("The Expeditions never came back.");
    campaign.advanceToNextEvent();
  }
}

describe("a save from before an Expedition for each Rover", () => {
  // The one Expedition the base could have under way becomes the only one in
  // the list, and carries on as it was.
  it("loads with its one Expedition under way as the only one, which comes back as it would have", () => {
    const campaign = loadSample("version-55.moonbase");

    expect(campaign.snapshot().expeditions).toHaveLength(1);
    expect(campaign.snapshot().expeditions[0]).toMatchObject({
      typeId: "sample-return",
    });
    untilAllBack(campaign);
    expect(campaign.snapshot().expeditions).toEqual([]);
  });
});

describe("the sample save of format version 56", () => {
  // A base an hour in with a second Robot and a second Rover, Survey
  // Expeditions unlocked, and two Expeditions away: one for water ice, the
  // nearer Rover with the nearer Robot, and a Survey with the other two.
  it("loads with both Expeditions away, each with a Rover and a Robot of its own, and both come back with what they went for", () => {
    const campaign = loadSample("version-56.moonbase");
    const before = campaign.snapshot();

    expect(before.rovers.map(({ id }) => id)).toEqual(["rover-1", "rover-2"]);
    expect(before.expeditions).toMatchObject([
      {
        typeId: "water-ice",
        roverId: "rover-1",
        robotId: "robot-2",
        stage: "away",
        returnsAtMinute: 4555,
      },
      {
        typeId: "survey",
        roverId: "rover-2",
        robotId: "robot-1",
        stage: "away",
        returnsAtMinute: 14870,
      },
    ]);
    expect(campaign.startExpedition()).toMatchObject({
      ok: false,
      reason: "no-free-rover",
    });

    untilAllBack(campaign);

    const after = campaign.snapshot();
    expect(waterIce(after)).toBeGreaterThanOrEqual(waterIce(before) + 200);
    expect(after.science).toBeGreaterThanOrEqual(before.science + 25);
  });
});
