import { describe, expect, it } from "vitest";
import { catalogue } from "../src/catalogue";
import {
  coveredGround,
  createRoverTracks,
  MOST_TRACK_SEGMENTS,
  TRACK_FADE_MINUTES,
  trackPieces,
  trackStrength,
  type TrackedSnapshot,
  type TrackSegment,
} from "../src/render/rover-tracks";
import {
  createCampaign,
  loadCampaign,
  lunationMinutes,
  readClock,
  type Campaign,
  type ExpeditionSnapshot,
  type ExpeditionStage,
  type GroundPosition,
  type Snapshot,
} from "../src/simulation";
import { toGameMinutes } from "./scenario";

const halfDepth = catalogue.map.depthMetres / 2;
const halfWidth = catalogue.map.widthMetres / 2;
const awayMinutes = toGameMinutes({ earthDays: 3 });
/** Where the Rover of the made-up Expeditions leaves the map, to the north, and stops on its way back. */
const exitPoint: GroundPosition = { x: 0, y: halfDepth + 11.5 };
const returnSpot: GroundPosition = { x: -6, y: 4 };

/** What a tracker is shown of a made-up Campaign: the time, the Rover and its Expedition. */
function seen(
  minute: number,
  rover: GroundPosition,
  expedition?: {
    stage: ExpeditionStage;
    returnsAtMinute?: number;
    exitPoint?: GroundPosition;
  },
): TrackedSnapshot {
  const under: ExpeditionSnapshot | undefined =
    expedition === undefined
      ? undefined
      : {
          robotId: "robot-1",
          roverId: "rover-1",
          stage: expedition.stage,
          exitPoint:
            expedition.stage === "boarding"
              ? undefined
              : (expedition.exitPoint ?? exitPoint),
          returnSpot: expedition.stage === "boarding" ? undefined : returnSpot,
          returnsAtMinute: expedition.returnsAtMinute,
          awayMinutes,
          typeId: "water-ice",
          label: "Water ice",
          reward: {
            kind: "bulk-resource",
            resourceId: "water-ice",
            kilograms: 200,
          },
        };
  return {
    clock: readClock(minute),
    map: catalogue.map,
    rovers: [
      {
        id: "rover-1",
        position: rover,
        activity: { kind: "idle" },
        conditionPercent: 100,
        performance: 1,
        pluggedIn: false,
        powered: false,
      },
    ],
    expeditions: under === undefined ? [] : [under],
  };
}

function lengthOf(segments: readonly Pick<TrackSegment, "from" | "to">[]) {
  return segments.reduce(
    (total, { from, to }) => total + Math.hypot(to.x - from.x, to.y - from.y),
    0,
  );
}

/**
 * Shows a tracker a made-up Expedition from the minute given: the Rover
 * stands at (0, 13), drives north off the map 4 m a game-minute, is away,
 * and drives back to where it stops beside the stockpile. Returns the
 * game-minute it left the map and the one it was back.
 */
function expedition(
  tracks: ReturnType<typeof createRoverTracks>,
  startMinute: number,
): { leftAtMinute: number; backAtMinute: number } {
  let minute = startMinute;
  tracks.record(seen(minute, { x: 0, y: 13 }, { stage: "boarding" }));
  for (let y = 17; y < exitPoint.y; y += 4) {
    tracks.record(seen(++minute, { x: 0, y }, { stage: "driving-out" }));
  }
  const leftAtMinute = ++minute;
  const returnsAtMinute = leftAtMinute + awayMinutes;
  tracks.record(seen(minute, exitPoint, { stage: "away", returnsAtMinute }));
  minute = returnsAtMinute;
  const steps = 130;
  for (let step = 1; step <= steps; step++) {
    const share = step / steps;
    tracks.record(
      seen(
        ++minute,
        {
          x: exitPoint.x + (returnSpot.x - exitPoint.x) * share,
          y: exitPoint.y + (returnSpot.y - exitPoint.y) * share,
        },
        { stage: "driving-back", returnsAtMinute },
      ),
    );
  }
  tracks.record(seen(++minute, returnSpot, { stage: "unloading" }));
  tracks.record(seen(++minute, returnSpot));
  return { leftAtMinute, backAtMinute: minute };
}

describe("the Rover's tracks", () => {
  it("fade by a Lunation's length, as the data catalogue gives it", () => {
    expect(TRACK_FADE_MINUTES).toBe(
      lunationMinutes(catalogue.lunation).lunation,
    );
    expect(trackStrength(1000, 1000)).toBe(1);
    expect(trackStrength(1000, 1000 + TRACK_FADE_MINUTES / 4)).toBeCloseTo(
      0.75,
    );
    expect(trackStrength(1000, 1000 + TRACK_FADE_MINUTES / 2)).toBeCloseTo(0.5);
    expect(trackStrength(1000, 1000 + TRACK_FADE_MINUTES)).toBe(0);
    expect(trackStrength(1000, 1000 + TRACK_FADE_MINUTES * 3)).toBe(0);
  });

  it("run from where the Rover set off to the map edge while it is away", () => {
    const tracks = createRoverTracks();
    tracks.record(seen(0, { x: 0, y: 13 }));
    expect(tracks.segments()).toHaveLength(0);
    tracks.record(seen(10, { x: 0, y: 13 }, { stage: "boarding" }));
    expect(tracks.segments()).toHaveLength(0);

    // Behind it as it drives, a game-minute at a time.
    tracks.record(seen(11, { x: 0, y: 17 }, { stage: "driving-out" }));
    tracks.record(seen(12, { x: 0, y: 21 }, { stage: "driving-out" }));
    expect(tracks.segments()).toEqual([
      { from: { x: 0, y: 13 }, to: { x: 0, y: 21 }, laidAtMinute: 11 },
    ]);

    // Then, however long since it was last seen, on to where it left the map.
    tracks.record(
      seen(140, exitPoint, {
        stage: "away",
        returnsAtMinute: 135 + awayMinutes,
      }),
    );
    const segments = tracks.segments();
    expect(segments[0]?.from).toEqual({ x: 0, y: 13 });
    // To the edge, and no further.
    expect(segments.at(-1)?.to).toEqual({ x: 0, y: halfDepth });
    expect(lengthOf(segments)).toBeCloseTo(halfDepth - 13);
    // Stamped with when it left the map, not when that was seen.
    expect(segments.at(-1)?.laidAtMinute).toBe(135);
  });

  it("run back from the map edge to beside the stockpile once it returns", () => {
    const tracks = createRoverTracks();
    expedition(tracks, 100);

    const segments = tracks.segments();
    const out = halfDepth - 13;
    // The way back, less the part of it beyond the edge.
    const back =
      (Math.hypot(returnSpot.x - exitPoint.x, returnSpot.y - exitPoint.y) *
        (halfDepth - returnSpot.y)) /
      (exitPoint.y - returnSpot.y);
    expect(lengthOf(segments)).toBeCloseTo(out + back, 5);
    expect(segments.at(-1)?.to.x).toBeCloseTo(returnSpot.x, 5);
    expect(segments.at(-1)?.to.y).toBeCloseTo(returnSpot.y, 5);
    for (const { from, to } of segments) {
      for (const point of [from, to]) {
        expect(Math.abs(point.x)).toBeLessThanOrEqual(halfWidth);
        expect(Math.abs(point.y)).toBeLessThanOrEqual(halfDepth);
      }
    }
  });

  it("are the same however far apart the Rover is seen", () => {
    const every = createRoverTracks();
    expedition(every, 100);

    // Only before it sets off, once while it is away and once it is all over.
    const seldom = createRoverTracks();
    seldom.record(seen(100, { x: 0, y: 13 }, { stage: "boarding" }));
    seldom.record(
      seen(4000, exitPoint, { stage: "away", returnsAtMinute: 4500 }),
    );
    seldom.record(seen(5000, { x: 30, y: 30 }));

    expect(lengthOf(seldom.segments())).toBeCloseTo(
      lengthOf(every.segments()),
      5,
    );
    expect(seldom.segments().at(-1)?.to).toEqual(returnSpot);
  });

  it("fade over a Lunation of game time, the newest the clearest, and then are gone", () => {
    const tracks = createRoverTracks();
    const { leftAtMinute, backAtMinute } = expedition(tracks, 100);
    const strengths = (minute: number) =>
      trackPieces(tracks.segments(), minute, []).map(
        ({ strength }) => strength,
      );

    // Just back: the tracks back are the clearest, those out three Earth
    // Days fainter.
    const justBack = strengths(backAtMinute);
    expect(Math.max(...justBack)).toBeGreaterThan(0.99);
    expect(Math.min(...justBack)).toBeCloseTo(
      1 - (backAtMinute - 100) / TRACK_FADE_MINUTES,
      2,
    );
    expect(justBack).toEqual([...justBack].sort((one, other) => one - other));

    // Half a Lunation on, all of them are about half as clear.
    const half = backAtMinute + TRACK_FADE_MINUTES / 2;
    tracks.record(seen(half, returnSpot));
    for (const strength of strengths(half)) {
      expect(strength).toBeLessThanOrEqual(0.5);
      expect(strength).toBeGreaterThan(0.35);
    }

    // A Lunation after it left, the tracks out are gone and those back are not.
    const outGone = leftAtMinute + TRACK_FADE_MINUTES;
    const before = tracks.segments().length;
    tracks.record(seen(outGone, returnSpot));
    expect(tracks.segments().length).toBeLessThan(before);
    expect(tracks.segments().length).toBeGreaterThan(0);
    for (const { laidAtMinute } of tracks.segments()) {
      expect(laidAtMinute).toBeGreaterThan(leftAtMinute);
    }

    // A Lunation after it was back, none are left.
    tracks.record(seen(backAtMinute + TRACK_FADE_MINUTES, returnSpot));
    expect(tracks.segments()).toHaveLength(0);
  });

  it("fade no further while the game is paused, however many frames pass", () => {
    const tracks = createRoverTracks();
    const { backAtMinute } = expedition(tracks, 100);
    const later = backAtMinute + 5000;
    tracks.record(seen(later, returnSpot));
    const { revision } = tracks;
    const shown = trackPieces(tracks.segments(), later, []);

    for (let frame = 0; frame < 500; frame++) {
      tracks.record(seen(later, returnSpot));
    }

    expect(tracks.revision).toBe(revision);
    expect(trackPieces(tracks.segments(), later, [])).toEqual(shown);
  });

  it("are hidden where a Structure stands, is planned or is being dismantled over them", () => {
    const tracks = createRoverTracks();
    const { backAtMinute } = expedition(tracks, 100);
    const type = catalogue.structureTypes.find(
      ({ footprintRadiusMetres }) => footprintRadiusMetres >= 3,
    );
    if (type === undefined) throw new Error("expected a Structure that size");
    const radius = type.footprintRadiusMetres;
    const footing = (y: number) => ({
      position: { x: 0, y },
      structureTypeId: type.id,
    });
    // One on the way out, one planned across the join of two stretches, and
    // one being dismantled well clear of any tracks.
    const covered = coveredGround({
      structures: [footing(100)],
      constructions: [footing(213)],
      dismantlings: [
        { position: { x: 300, y: -300 }, structureTypeId: type.id },
      ],
    } as unknown as Parameters<typeof coveredGround>[0]);
    expect(covered.map(({ radiusMetres }) => radiusMetres)).toEqual([
      radius,
      radius,
      radius,
    ]);

    const open = trackPieces(tracks.segments(), backAtMinute, []);
    const pieces = trackPieces(tracks.segments(), backAtMinute, covered);

    // The way out runs through the middle of both; the way back passes them by.
    expect(lengthOf(pieces)).toBeCloseTo(lengthOf(open) - 4 * radius, 5);
    expect(pieces.length).toBeGreaterThan(open.length);
    for (const { from, to } of pieces) {
      for (const share of [0, 0.5, 1]) {
        const point = {
          x: from.x + (to.x - from.x) * share,
          y: from.y + (to.y - from.y) * share,
        };
        for (const { position, radiusMetres } of covered) {
          expect(
            Math.hypot(point.x - position.x, point.y - position.y),
          ).toBeGreaterThanOrEqual(radiusMetres - 1e-6);
        }
      }
    }
  });

  it("stay few however long the Rover drives, so the map draws no slower", () => {
    const tracks = createRoverTracks();
    // A straight Expedition: a stretch for every 50 m or so, not every step.
    expedition(tracks, 100);
    expect(tracks.segments().length).toBeLessThan(30);

    // Turning at every step, far more often than a Rover does: the oldest go.
    let minute = 10_000;
    tracks.record(seen(minute, { x: 0, y: 0 }, { stage: "boarding" }));
    for (let step = 1; step <= 3 * MOST_TRACK_SEGMENTS; step++) {
      tracks.record(
        seen(
          ++minute,
          { x: (step % 2) * 3, y: (step * 2) % 400 },
          { stage: "driving-out" },
        ),
      );
    }
    expect(tracks.segments()).toHaveLength(MOST_TRACK_SEGMENTS);
    expect(tracks.segments().at(-1)?.laidAtMinute).toBe(minute);
  });

  it("are forgotten for a Campaign loaded in place of the last", () => {
    const tracks = createRoverTracks();
    expedition(tracks, 100);
    const { revision } = tracks;

    tracks.clear();

    expect(tracks.segments()).toHaveLength(0);
    expect(tracks.revision).not.toBe(revision);
  });
});

describe("the Rover's tracks in a Campaign", () => {
  const start = (campaign: Campaign): void => {
    const result = campaign.startExpedition();
    if (!result.ok) throw new Error(result.message);
  };
  /** Plays a game-minute at a time until the Expedition reaches a stage, or is over. */
  const until = (
    campaign: Campaign,
    stage: ExpeditionStage | undefined,
    each: (snapshot: Snapshot) => void = () => undefined,
  ): Snapshot => {
    for (let minute = 0; minute < toGameMinutes({ earthDays: 8 }); minute++) {
      campaign.advance(1);
      const snapshot = campaign.snapshot();
      each(snapshot);
      if (snapshot.expedition?.stage === stage) return snapshot;
    }
    throw new Error(`The Expedition never reached "${stage ?? "its end"}".`);
  };

  it("follow a real Expedition out to the map edge and back to the stockpile, without changing how it plays", () => {
    const campaign = createCampaign({ seed: 7 });
    const untracked = createCampaign({ seed: 7 });
    const tracks = createRoverTracks();
    const stoodAt = campaign.snapshot().rovers[0]?.position;
    start(campaign);
    start(untracked);

    const away = until(campaign, "away", (snapshot) => {
      tracks.record(snapshot);
    });
    const exit = away.expedition?.exitPoint;
    if (exit === undefined || stoodAt === undefined) {
      throw new Error("expected an Expedition away, and a Rover");
    }
    const out = tracks.segments();
    expect(out[0]?.from).toEqual(stoodAt);
    const edge = out.at(-1)?.to ?? stoodAt;
    expect(
      Math.max(Math.abs(edge.x) / halfWidth, Math.abs(edge.y) / halfDepth),
    ).toBeCloseTo(1, 6);
    // Straight out, bar a turn or two round what stands in the way.
    expect(out.length).toBeLessThan(30);
    const outLength = lengthOf(out);

    const over = until(campaign, undefined, (snapshot) => {
      tracks.record(snapshot);
    });
    const all = tracks.segments();
    expect(lengthOf(all)).toBeGreaterThan(outLength * 1.9);
    expect(all.length).toBeLessThan(60);
    const rover = over.rovers[0]?.position ?? stoodAt;
    const end = all.at(-1)?.to ?? stoodAt;
    // To where the Rover stopped to unload, within the shortest stretch laid.
    expect(Math.hypot(end.x - rover.x, end.y - rover.y)).toBeLessThan(1);

    // The same seed and choices play the same, tracked or not.
    untracked.advance(over.clock.elapsedMinutes);
    expect(untracked.save()).toBe(campaign.save());
  });

  it("are drawn out again for a Campaign loaded with its Expedition away, from what the save holds", () => {
    const campaign = createCampaign({ seed: 7 });
    start(campaign);
    until(campaign, "away");
    campaign.advance(toGameMinutes({ earthDays: 1 }));
    const loaded = loadCampaign(campaign.save());
    if (!loaded.ok) throw new Error("expected the save to load");
    const snapshot = loaded.campaign.snapshot();
    const [under] = snapshot.expeditions;
    if (under?.exitPoint === undefined || under.returnSpot === undefined) {
      throw new Error("expected an Expedition away");
    }

    const tracks = createRoverTracks();
    tracks.record(snapshot);

    const segments = tracks.segments();
    expect(segments.length).toBeGreaterThan(0);
    // Straight in from where it left the map, from level with the stockpile.
    const from = segments[0]?.from ?? under.exitPoint;
    const to = segments.at(-1)?.to ?? under.exitPoint;
    expect(
      Math.max(Math.abs(to.x) / halfWidth, Math.abs(to.y) / halfDepth),
    ).toBeCloseTo(1, 6);
    expect(
      Math.hypot(from.x - under.returnSpot.x, from.y - under.returnSpot.y),
    ).toBeLessThan(40);
    expect(lengthOf(segments)).toBeGreaterThan(400);
    // As old as they are: laid when it left, an Earth Day before the load.
    for (const { laidAtMinute } of segments) {
      expect(laidAtMinute).toBe(
        (under.returnsAtMinute ?? Number.NaN) - under.awayMinutes,
      );
    }
    expect(
      trackStrength(
        segments[0]?.laidAtMinute ?? Number.NaN,
        snapshot.clock.elapsedMinutes,
      ),
    ).toBeCloseTo(1 - toGameMinutes({ earthDays: 1 }) / TRACK_FADE_MINUTES, 3);
  });
});
