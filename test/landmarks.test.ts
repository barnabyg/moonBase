import { describe, expect, it } from "vitest";
import { catalogue, type LandmarkExpedition } from "../src/catalogue";
import {
  loadCampaign,
  type Campaign,
  type GameEvent,
  type Snapshot,
} from "../src/simulation";
import { formatEvent } from "../src/ui/notifications-text";
import { freshSaveWith } from "./try-scenarios";

// Landmarks (ADR-0015, #352): named places beyond the map, each surveyed once.

const SURVEYS = "survey-expeditions";
const OLD_LANDING_SITE = "old-landing-site";
const SKYLIGHT = "lava-tube-skylight";
const CRATER_RIM = "far-crater-rim";

function landmark(id: string): LandmarkExpedition {
  const found = catalogue.expeditions.types.find((type) => type.id === id);
  if (found?.kind !== "landmark")
    throw new Error(`expected a Landmark "${id}"`);
  return found;
}

/** A Campaign an hour in with these Designs unlocked. */
function baseWith(designs: readonly string[]): Campaign {
  const loaded = loadCampaign(
    freshSaveWith((state) => {
      state.unlockedDesignIds.push(...designs);
    }),
  );
  if (!loaded.ok) throw new Error(loaded.message);
  return loaded.campaign;
}

function spareComponents(snapshot: Snapshot): number {
  return (
    snapshot.stockpile.components.find(
      ({ componentId }) =>
        componentId === catalogue.maintenance.spareComponentId,
    )?.count ?? 0
  );
}

interface Return {
  /** The events of the game-minute the Expedition ended in. */
  readonly events: readonly GameEvent[];
  /** The state just before that game-minute, and just after it. */
  readonly before: Snapshot;
  readonly after: Snapshot;
}

/**
 * Plays the Campaign until the Expedition under way is over, the last
 * game-minute alone, so that what it brought can be told from anything else
 * the base does meanwhile.
 */
function untilBack(campaign: Campaign): Return {
  for (let hours = 0; campaign.snapshot().expedition?.stage !== "unloading";) {
    if (++hours > 40 * 24) throw new Error("The Expedition never came back.");
    campaign.advance(60);
  }
  for (let minutes = 0; ; minutes++) {
    if (minutes > 24 * 60) throw new Error("It was never unloaded.");
    const before = campaign.snapshot();
    const events = campaign.advance(1);
    const after = campaign.snapshot();
    if (after.expedition === undefined) return { events, before, after };
  }
}

describe("the Landmarks", () => {
  it("are three, each needing Survey Expeditions, one coming with each stretch of the Campaign", () => {
    const landmarks = catalogue.expeditions.types.filter(
      ({ kind }) => kind === "landmark",
    );

    expect(
      landmarks.map(({ id, designId, alsoNeedsDesignIds }) => [
        id,
        [designId, ...(alsoNeedsDesignIds ?? [])],
      ]),
    ).toEqual([
      [OLD_LANDING_SITE, [SURVEYS]],
      [SKYLIGHT, ["buried-habitat", SURVEYS]],
      [CRATER_RIM, ["cold-trap-mining", SURVEYS]],
    ]);
  });

  it("leaves the Survey as it was: 25 Science in 10 Earth Days, sent as often as the player likes", () => {
    expect(
      catalogue.expeditions.types.find(({ id }) => id === "survey"),
    ).toMatchObject({ kind: "science", science: 25, awayEarthDays: 10 });
  });

  it("pays each well above what the same Earth Days of Research Tasks would, and all three under 3% of the Tech Tree", () => {
    const LATE_RESEARCH_SCIENCE_PER_EARTH_DAY = 6;
    const science = [SKYLIGHT, CRATER_RIM].map((id) => {
      const { reward, awayEarthDays } = landmark(id);
      if (reward.kind !== "science") throw new Error("expected Science");
      expect(reward.science / awayEarthDays).toBeGreaterThan(
        2 * LATE_RESEARCH_SCIENCE_PER_EARTH_DAY,
      );
      return reward.science;
    });
    const techTree = catalogue.designs.reduce(
      (sum, { scienceCost }) => sum + scienceCost,
      0,
    );

    expect(science.reduce((sum, each) => sum + each, 0)).toBeLessThan(
      0.03 * techTree,
    );
  });
});

describe("sending a Robot to a Landmark", () => {
  it("is offered with Survey Expeditions for the old landing site, and refused without it", () => {
    expect(baseWith([]).startExpedition(OLD_LANDING_SITE)).toEqual({
      ok: false,
      reason: "design-locked",
      message:
        "Old landing site needs the Survey Expeditions Design unlocked first.",
    });
    expect(baseWith([SURVEYS]).startExpedition(OLD_LANDING_SITE)).toEqual({
      ok: true,
    });
  });

  it.each([
    [SKYLIGHT, "buried-habitat", "Buried Habitat"],
    [CRATER_RIM, "cold-trap-mining", "Cold-trap mining"],
  ])(
    "needs both Survey Expeditions and its own Design for the %s",
    (id, designId, designLabel) => {
      expect(baseWith([SURVEYS]).startExpedition(id)).toMatchObject({
        ok: false,
        reason: "design-locked",
        message: expect.stringContaining(`the ${designLabel} Design`) as string,
      });
      expect(baseWith([designId]).startExpedition(id)).toMatchObject({
        ok: false,
        reason: "design-locked",
        message: expect.stringContaining(
          "the Survey Expeditions Design",
        ) as string,
      });
      expect(baseWith([SURVEYS, designId]).startExpedition(id)).toEqual({
        ok: true,
      });
    },
  );

  it("brings the old landing site's spare Components back into the base's stock, and leaves it surveyed", () => {
    const campaign = baseWith([SURVEYS]);
    const { reward, awayEarthDays } = landmark(OLD_LANDING_SITE);
    if (reward.kind !== "components") throw new Error("expected Components");
    expect(reward).toEqual({
      kind: "components",
      componentId: "spare-component",
      count: 15,
    });
    campaign.startExpedition(OLD_LANDING_SITE);
    expect(campaign.snapshot().expedition).toMatchObject({
      typeId: OLD_LANDING_SITE,
      awayMinutes: awayEarthDays * 24 * 60,
      reward,
    });

    const { events, before, after } = untilBack(campaign);

    expect(spareComponents(after)).toBe(spareComponents(before) + 15);
    expect(after.science).toBe(before.science);
    expect(after.surveyedLandmarkIds).toEqual([OLD_LANDING_SITE]);
    const surveyed = events.find(({ kind }) => kind === "landmark-surveyed");
    expect(surveyed).toMatchObject({ typeId: OLD_LANDING_SITE, reward });
    expect(surveyed === undefined ? "" : formatEvent(surveyed)).toBe(
      "Expedition back from the old landing site with 15 spare Components, now in the base's stock. The Landmark is surveyed",
    );
  });

  it.each([
    [SKYLIGHT, "buried-habitat", 150],
    [CRATER_RIM, "cold-trap-mining", 400],
  ])(
    "pays the %s its Science once, finding no observing site",
    (id, designId, science) => {
      // With a telescope's Design unlocked, so that a Survey would find a site.
      const campaign = baseWith([SURVEYS, designId, "infrared-astronomy"]);
      expect(landmark(id).reward).toEqual({ kind: "science", science });
      campaign.startExpedition(id);

      const { events, before, after } = untilBack(campaign);

      expect(after.science).toBe(before.science + science);
      expect(after.surveyedLandmarkIds).toEqual([id]);
      expect(after.observingSites).toEqual([]);
      expect(after.deposits).toEqual([]);
      const surveyed = events.find(({ kind }) => kind === "landmark-surveyed");
      expect(surveyed === undefined ? "" : formatEvent(surveyed)).toBe(
        `Expedition back from the ${landmark(id).label.toLowerCase()}, earning ${science} Science. The Landmark is surveyed`,
      );
    },
  );

  it("refuses a Landmark already surveyed, saying so, and still sends the others", () => {
    const campaign = baseWith([SURVEYS]);
    campaign.startExpedition(OLD_LANDING_SITE);
    untilBack(campaign);

    expect(campaign.startExpedition(OLD_LANDING_SITE)).toEqual({
      ok: false,
      reason: "surveyed",
      message:
        "The old landing site has already been surveyed, and a Landmark is surveyed only once.",
    });
    expect(campaign.snapshot().expedition).toBeUndefined();
    expect(campaign.startExpedition("survey")).toEqual({ ok: true });
  });

  it("refuses a Landmark whose Expedition is under way, saying so", () => {
    const campaign = baseWith([SURVEYS, "buried-habitat"]);
    campaign.startExpedition(OLD_LANDING_SITE);

    expect(campaign.startExpedition(OLD_LANDING_SITE)).toEqual({
      ok: false,
      reason: "under-way",
      message: "An Expedition to the old landing site is already under way.",
    });
    expect(campaign.startExpedition(SKYLIGHT)).toEqual({
      ok: false,
      reason: "no-free-rover",
      message: "No Rover is free: the Rover is on an Expedition.",
    });
  });

  it("is refused for a Rover too worn to come back, as any type is", () => {
    const loaded = loadCampaign(
      freshSaveWith((state) => {
        state.unlockedDesignIds.push(SURVEYS, "cold-trap-mining");
        const save = state as unknown as {
          rovers: { conditionPercent: number }[];
        };
        for (const rover of save.rovers) rover.conditionPercent = 40;
      }),
    );
    if (!loaded.ok) throw new Error(loaded.message);

    // 20 Earth Days is more than 40% of Condition can take.
    expect(loaded.campaign.startExpedition(CRATER_RIM)).toMatchObject({
      ok: false,
      reason: "rover-too-worn",
      message: expect.stringContaining(
        "an Expedition to the far crater rim would take more than that",
      ) as string,
    });
    expect(
      loaded.campaign
        .snapshot()
        .expeditionForecasts.find(({ typeId }) => typeId === CRATER_RIM),
    ).toEqual({ typeId: CRATER_RIM, roverId: "rover-1", comesBack: false });
  });
});

describe("a save with Landmarks", () => {
  it("keeps those surveyed and the one under way", () => {
    const campaign = baseWith([SURVEYS, "buried-habitat"]);
    campaign.startExpedition(OLD_LANDING_SITE);
    untilBack(campaign);
    campaign.startExpedition(SKYLIGHT);
    campaign.advance(24 * 60);

    const loaded = loadCampaign(campaign.save());

    if (!loaded.ok) throw new Error(loaded.message);
    expect(loaded.campaign.snapshot().surveyedLandmarkIds).toEqual([
      OLD_LANDING_SITE,
    ]);
    expect(loaded.campaign.snapshot().expedition).toMatchObject({
      typeId: SKYLIGHT,
      stage: "away",
    });
    expect(loaded.campaign.startExpedition(OLD_LANDING_SITE)).toMatchObject({
      ok: false,
    });
  });

  it.each([
    [
      "names a Landmark twice",
      { surveyedLandmarkIds: [OLD_LANDING_SITE, OLD_LANDING_SITE] },
    ],
    [
      "names something that isn't a Landmark",
      { surveyedLandmarkIds: ["survey"] },
    ],
  ])("is refused as damaged when it %s", (_what, edit) => {
    const save = JSON.parse(baseWith([SURVEYS]).save()) as {
      state: Record<string, unknown>;
    };
    Object.assign(save.state, edit);

    expect(loadCampaign(JSON.stringify(save))).toMatchObject({
      ok: false,
      reason: "damaged",
    });
  });

  it("is refused as damaged when its Expedition under way goes to a Landmark already surveyed", () => {
    const campaign = baseWith([SURVEYS]);
    campaign.startExpedition(OLD_LANDING_SITE);
    const save = JSON.parse(campaign.save()) as {
      state: { surveyedLandmarkIds: string[] };
    };
    save.state.surveyedLandmarkIds = [OLD_LANDING_SITE];

    expect(loadCampaign(JSON.stringify(save))).toMatchObject({
      ok: false,
      reason: "damaged",
    });
  });
});
