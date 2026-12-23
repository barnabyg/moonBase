import { expect, it } from "vitest";
import { loadCampaign, type Campaign } from "../src/simulation";
import { loadSample } from "./sample-saves";
import { outpostSave } from "./try-scenarios/base";
import { saveWith, stockOf } from "./try-scenarios/save-editing";
import { changed } from "./worn";

const station = "remote-research-station";
const day = 1440;
function load(save = outpostSave()) {
  const result = loadCampaign(save);
  if (!result.ok) throw Error(result.message);
  return result.campaign;
}
function offer(game: Campaign) {
  const found = game.snapshot().outposts.find((s) => s.typeId === station);
  if (!found) throw Error("Missing station forecast");
  return found;
}
function finish(game: Campaign) {
  for (let i = 0; i < 300; i++) {
    const events = game.advanceToNextEvent();
    const receipt = events.find((e) => e.kind === "outpost-delivered");
    if (receipt) return receipt;
  }
  throw Error("Missing Outpost delivery");
}
function refused(game: Campaign) {
  const before = game.save();
  expect(game.startExpedition(station).ok).toBe(false);
  expect(game.save()).toBe(before);
}
it("retains a surveyed skylight from format 67 and requires both Designs", () => {
  const doc = JSON.parse(outpostSave()) as {
    version: number;
    state: { outposts?: unknown };
  };
  doc.version = 67;
  delete doc.state.outposts;
  const old = load(JSON.stringify(doc));
  expect(offer(old)).toMatchObject({ delivered: 0, missing: [] });
  expect(old.startExpedition("lava-tube-skylight").ok).toBe(false);
  expect(old.startExpedition(station).ok).toBe(true);
  for (const id of [
    "parts-machining",
    "propellant-production",
    "lava-tube-skylight",
  ]) {
    const fixture = JSON.parse(outpostSave()) as {
      state: { unlockedDesignIds: string[]; surveyedLandmarkIds: string[] };
    };
    fixture.state.unlockedDesignIds = fixture.state.unlockedDesignIds.filter(
      (d) => d !== id,
    );
    fixture.state.surveyedLandmarkIds =
      fixture.state.surveyedLandmarkIds.filter((d) => d !== id);
    const game = load(JSON.stringify(fixture));
    expect(offer(game).missing).toHaveLength(1);
    refused(game);
  }
});

it("charges once per trip, advances on unloading and awards only the third delivery", () => {
  let game = load();
  const idle = load();
  for (const [index, stage] of [
    "Foundation",
    "Installation",
    "Commissioning",
  ].entries()) {
    const remaining = 2 - index;
    expect(offer(game)).toMatchObject({
      stage,
      delivered: index,
      metals: { remaining: 1200 * remaining },
      propellant: { remaining: 400 * remaining },
    });
    expect(game.startExpedition(station)).toEqual({ ok: true });
    game.advance(day);
    game = load(game.save());
    expect(game.snapshot().expedition).toMatchObject({
      stage: "away",
      awayMinutes: 6 * day,
    });
    expect(offer(game)).toMatchObject({
      delivered: index,
      inTransit: true,
      metals: { free: 1200 * remaining },
      propellant: { free: 400 * remaining },
    });
    refused(game);
    expect(game.snapshot().science).toBe(idle.snapshot().science);
    const receipt = finish(game);
    expect(receipt).toMatchObject({ stage, science: remaining ? 0 : 180 });
    idle.advance(
      game.snapshot().clock.elapsedMinutes -
        idle.snapshot().clock.elapsedMinutes,
    );
    expect(game.snapshot().science - idle.snapshot().science).toBe(
      remaining ? 0 : 180,
    );
    expect(game.snapshot()).toMatchObject({
      surveyedLandmarkIds: ["lava-tube-skylight"],
      deposits: [],
      observingSites: [],
    });
    expect(offer(game).commissionedAtMinute).toBe(
      remaining ? undefined : receipt.atMinute,
    );
  }
  refused(load(game.save()));
});

it.each([
  [1199, 400],
  [1200, 399],
])(
  "rejects %i kg of metals and %i kg propellant without spending",
  (metal, fuel) => {
    const game = load(
      saveWith(load(), (state) => {
        stockOf(state, "metals", metal);
        stockOf(state, "propellant", fuel);
      }),
    );
    expect(offer(game)).toMatchObject({
      metals: { short: 1200 - metal },
      propellant: { short: 400 - fuel },
    });
    refused(game);
  },
);

it("reserves cargo and propellant for lift through collection and loading", () => {
  const pad = loadSample("version-24.moonbase");
  pad.advance(day);
  const game = load(
    saveWith(pad, (state) => {
      state.surveyedLandmarkIds.push("lava-tube-skylight");
      state.unlockedDesignIds.push(
        "survey-expeditions",
        "buried-habitat",
        "parts-machining",
        "propellant-production",
      );
      stockOf(state, "metals", 1470);
      stockOf(state, "propellant", 1100);
    }),
  );
  expect(
    game.loadExports([
      { resourceId: "metals", kilograms: 270 },
      { resourceId: "propellant", kilograms: 100 },
    ]).ok,
  ).toBe(true);
  for (let i = 0; i < day; i += 15) {
    expect(offer(game)).toMatchObject({
      metals: { free: 1200 },
      propellant: { free: 400 },
    });
    if (game.snapshot().exports.aboard.length === 3) break;
    game.advance(15);
  }
  const manifest = game.snapshot().exports;
  expect(manifest.aboard).toHaveLength(3);
  expect(game.startExpedition(station).ok).toBe(true);
  expect(game.snapshot().exports.aboard).toEqual(manifest.aboard);
  expect(game.snapshot().orbitalRefuelling?.freeKilograms).toBe(0);
});

function fleet() {
  return changed(load(), (state) => {
    const [first] = state.rovers;
    if (!first) throw Error("Missing Rover");
    state.rovers.push({ ...first, id: "rover-2" });
    const [robot] = state.robots;
    if (robot) state.robots.push({ ...robot, id: "robot-2" });
  });
}
it("rejects duplicate commitments with two Rovers, including on reload", () => {
  const game = fleet();
  expect(game.startExpedition(station).ok).toBe(true);
  refused(game);
  expect(game.startExpedition().ok).toBe(true);
  const doc = JSON.parse(game.save()) as {
    state: { expeditions: { typeId: string }[] };
  };
  for (const e of doc.state.expeditions) e.typeId = station;
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
});
it("refuses without a Robot or with a Rover too worn to return", () => {
  const game = changed(fleet(), (state) => {
    state.robots.splice(1);
  });
  expect(game.startExpedition().ok).toBe(true);
  expect(game.startExpedition(station)).toMatchObject({
    reason: "no-free-robot",
  });
  refused(game);
  const worn = changed(load(), (state) => {
    for (const r of state.rovers) r.conditionPercent = 2;
  });
  expect(
    worn.snapshot().expeditionForecasts.find((f) => f.typeId === station)
      ?.comesBack,
  ).toBe(false);
  refused(worn);
});
it("loads the version 68 sample with Deployment en route", () => {
  const game = loadSample("version-68.moonbase");
  expect(offer(game)).toMatchObject({ delivered: 2, inTransit: true });
  expect(finish(game).science).toBe(180);
});
