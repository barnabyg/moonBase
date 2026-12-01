import { describe, expect, it } from "vitest";
import { catalogue } from "../src/catalogue";
import {
  createCampaign,
  readClock,
  type ExpeditionSnapshot,
  type ExpeditionStage,
  type GroundPosition,
} from "../src/simulation";
import {
  describeExpeditionLeg,
  describeExpeditionProgress,
  EXPEDITION_LEGS,
  expeditionPercent,
  readExpeditionProgress,
  type ExpeditionSurroundings,
} from "../src/ui/expedition-track-text";
import { toGameMinutes } from "./scenario";

const now = toGameMinutes({ earthDays: 12, hours: 7 });
const awayMinutes = toGameMinutes({ earthDays: 3 });
/** It leaves the map to the east, 500 m from where it stops on its way back. */
const exitPoint: GroundPosition = { x: 511.5, y: 20 };
const returnSpot: GroundPosition = { x: 11.5, y: 20 };
const metresAMinute = catalogue.rover.drivingSpeedMetresPerHour / 60;

function expedition(
  stage: ExpeditionStage,
  returnsAtMinute?: number,
): ExpeditionSnapshot {
  return {
    robotId: "robot-1",
    roverId: "rover-1",
    stage,
    exitPoint: stage === "boarding" ? undefined : exitPoint,
    returnSpot: stage === "boarding" ? undefined : returnSpot,
    returnsAtMinute,
    awayMinutes,
    typeId: "water-ice",
    label: "Water ice",
    reward: { kind: "bulk-resource", resourceId: "water-ice", kilograms: 200 },
  };
}

function around(
  rover: GroundPosition,
  performance = 1,
): ExpeditionSurroundings {
  return {
    clock: readClock(now),
    rovers: [
      {
        id: "rover-1",
        position: rover,
        activity: { kind: "on-expedition" },
        conditionPercent: 100,
        performance,
        pluggedIn: false,
        powered: false,
      },
    ],
  };
}

/** What the track says of an Expedition: its text, and the note under each leg. */
function told(under: ExpeditionSnapshot, surroundings: ExpeditionSurroundings) {
  const progress = readExpeditionProgress(under, surroundings);
  return {
    progress,
    percent: expeditionPercent(progress),
    text: describeExpeditionProgress(under, progress),
    notes: EXPEDITION_LEGS.map((leg) =>
      describeExpeditionLeg(leg, under, progress),
    ),
  };
}

describe("an Expedition's progress track", () => {
  it("has yet to set off while the Robot finishes its Work Order and boards the Rover", () => {
    const { progress, percent, text, notes } = told(
      expedition("boarding"),
      around({ x: 0, y: 13 }),
    );

    expect(progress).toEqual({
      leg: "out",
      along: { out: 0, away: 0, back: 0 },
      minutesLeft: undefined,
    });
    expect(percent).toBe(0);
    expect(text).toBe("Leg 1 of 3, out to the map edge: yet to set off");
    // How long it will be away shows before it leaves.
    expect(notes).toEqual(["yet to set off", "3d", ""]);
  });

  it("places the Rover along the way out by how far it has left to drive, with about how long that takes", () => {
    // 300 m of the 500 m still to go: an hour and a quarter at 240 m an hour.
    const { progress, percent, text, notes } = told(
      expedition("driving-out"),
      around({ x: 211.5, y: 20 }),
    );

    expect(progress.leg).toBe("out");
    expect(progress.along.out).toBeCloseTo(0.4);
    expect(progress.along.away).toBe(0);
    expect(progress.minutesLeft).toBeCloseTo(300 / metresAMinute);
    expect(percent).toBe(13);
    expect(text).toBe("Leg 1 of 3, out to the map edge: about 2 hours left");
    expect(notes).toEqual(["about 2h left", "3d", ""]);
  });

  it("gives a worn Rover longer to drive, as it drives slower", () => {
    const worn = told(
      expedition("driving-out"),
      around({ x: 211.5, y: 20 }, 0.5),
    );

    expect(worn.progress.minutesLeft).toBeCloseTo(600 / metresAMinute);
    expect(worn.text).toBe(
      "Leg 1 of 3, out to the map edge: about 3 hours left",
    );
  });

  it("counts a drive's last hour in tens of minutes, and never down to none", () => {
    const text = (metresLeft: number) =>
      told(expedition("driving-out"), around({ x: 511.5 - metresLeft, y: 20 }));

    expect(text(200).notes[0]).toBe("about 50 min left");
    expect(text(200).text).toMatch(/about 50 minutes left$/);
    expect(text(42).notes[0]).toBe("about 20 min left");
    expect(text(0.5).notes[0]).toBe("about 10 min left");
    // An hour, once it rounds up to one.
    expect(text(236).notes[0]).toBe("about 1h left");
    expect(text(236).text).toMatch(/about 1 hour left$/);
  });

  it("starts the way out from none, for a Rover that sets off from further back than the stockpile", () => {
    const { progress } = told(
      expedition("driving-out"),
      around({ x: -40, y: 20 }),
    );

    expect(progress.along.out).toBe(0);
  });

  it("fills the leg away by the time left until it is back on the map, of all the time it is away", () => {
    const left = toGameMinutes({ earthDays: 2, hours: 5 });
    const { progress, percent, text, notes } = told(
      expedition("away", now + left),
      around(exitPoint),
    );

    expect(progress.leg).toBe("away");
    expect(progress.along).toEqual({
      out: 1,
      away: 1 - left / awayMinutes,
      back: 0,
    });
    expect(progress.minutesLeft).toBe(left);
    expect(percent).toBe(42);
    expect(text).toBe(
      "Leg 2 of 3, away: 2 Earth Days 5 hours left of 3 Earth Days",
    );
    expect(notes).toEqual(["done", "2d 5h left", ""]);
  });

  it("goes by the Expedition's own time back, should that be longer than its type's time away", () => {
    // Back in four Earth Days, though its type is away for three.
    const { progress, text } = told(
      expedition("away", now + toGameMinutes({ earthDays: 4 })),
      around(exitPoint),
    );

    expect(progress.along.away).toBe(0);
    expect(progress.minutesLeft).toBe(toGameMinutes({ earthDays: 4 }));
    expect(text).toMatch(/^Leg 2 of 3, away: 4 Earth Days left/);
  });

  it("places the Rover along the way back, then says it is unloading", () => {
    const back = told(
      expedition("driving-back", now - 90),
      around({ x: 131.5, y: 20 }),
    );
    expect(back.progress.leg).toBe("back");
    expect(back.progress.along.out).toBe(1);
    expect(back.progress.along.away).toBe(1);
    expect(back.progress.along.back).toBeCloseTo(0.76);
    expect(back.percent).toBe(92);
    expect(back.text).toBe(
      "Leg 3 of 3, back to the stockpile: about 30 minutes left",
    );
    expect(back.notes).toEqual(["done", "done", "about 30 min left"]);

    const unloading = told(
      expedition("unloading", now - 200),
      around(returnSpot),
    );
    expect(unloading.progress.along).toEqual({ out: 1, away: 1, back: 1 });
    expect(unloading.percent).toBe(100);
    expect(unloading.text).toBe("Leg 3 of 3, back to the stockpile: unloading");
    expect(unloading.notes).toEqual(["done", "done", "unloading"]);
  });

  it("only ever moves forward through a real Expedition, from none of the way to all of it", () => {
    const campaign = createCampaign({ seed: 7 });
    const started = campaign.startExpedition();
    if (!started.ok) throw new Error(started.message);
    const percents: number[] = [];
    const legs = new Set<string>();
    for (let minute = 0; minute < toGameMinutes({ earthDays: 8 }); minute++) {
      campaign.advance(1);
      const snapshot = campaign.snapshot();
      if (snapshot.expedition === undefined) break;
      const progress = readExpeditionProgress(snapshot.expedition, snapshot);
      percents.push(expeditionPercent(progress));
      legs.add(progress.leg);
      for (const leg of EXPEDITION_LEGS) {
        expect(progress.along[leg]).toBeGreaterThanOrEqual(0);
        expect(progress.along[leg]).toBeLessThanOrEqual(1);
      }
      // Away, it counts down to the Expedition's own time back.
      if (snapshot.expedition.stage === "away") {
        expect(progress.minutesLeft).toBe(
          (snapshot.expedition.returnsAtMinute ?? Number.NaN) -
            snapshot.clock.elapsedMinutes,
        );
      }
    }

    expect([...legs]).toEqual(["out", "away", "back"]);
    expect(percents[0]).toBe(0);
    expect(percents.at(-1)).toBe(100);
    expect(percents).toEqual([...percents].sort((one, other) => one - other));
  });
});
