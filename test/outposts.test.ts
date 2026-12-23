import { expect, it } from "vitest";
import { loadCampaign, type Campaign } from "../src/simulation";
import { loadSample } from "./sample-saves";
import { outpostSave, resupplySave } from "./try-scenarios/base";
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

const period = 30 * day;

it("pays once on the last minute of included coverage and remains idle", () => {
  const game = loadSample("version-68.moonbase");
  const before = game.snapshot().science;
  const commission = finish(game);
  expect(game.snapshot().science - before).toBe(180);
  game.advance(period - 1);
  expect(game.snapshot().science - before).toBe(180);
  expect(game.advanceToNextEvent()).toContainEqual(
    expect.objectContaining({
      kind: "outpost-paid",
      atMinute: commission.atMinute + period,
      science: 90,
      funding: 0,
    }),
  );
  expect(offer(game)).toMatchObject({
    idle: true,
    reserve: false,
    nextPaymentMinute: undefined,
  });
  const idle = load(game.save());
  idle.advance(period);
  expect(idle.snapshot().science - before).toBe(270);
  expect(idle.snapshot().expeditions).toEqual([]);
});

it("keeps one inbound or stored period and pays both in order across a long advance", () => {
  const game = loadSample("version-69.moonbase");
  const start = offer(game).commissionedAtMinute;
  if (start === undefined) throw Error("Missing commissioning minute");
  const first = start + period;
  expect(offer(game)).toMatchObject({
    inTransit: true,
    reserve: false,
    nextPaymentMinute: first,
    suppliedUntilMinute: first,
    metals: { remaining: 0, free: 150 },
    propellant: { remaining: 0, free: 300 },
  });
  expect(game.snapshot().expedition).toMatchObject({
    resupply: true,
    awayMinutes: 4 * day,
  });
  refused(game);
  expect(finish(game)).toMatchObject({ stage: "Resupply", science: 0 });
  const buffered = load(game.save());
  expect(offer(buffered)).toMatchObject({
    reserve: true,
    inTransit: false,
    nextPaymentMinute: first,
    suppliedUntilMinute: first + period,
  });
  refused(buffered);
  const until = first + period - buffered.snapshot().clock.elapsedMinutes;
  const paid = buffered.advance(until).filter((e) => e.kind === "outpost-paid");
  expect(paid).toMatchObject([
    { atMinute: first, science: 90 },
    { atMinute: first + period, science: 90 },
  ]);
  game.advance(until - period);
  expect(offer(game)).toMatchObject({
    reserve: false,
    nextPaymentMinute: first + period,
  });
  game.advance(period);
  expect(buffered.save()).toBe(game.save());
  expect(offer(buffered).idle).toBe(true);
});

it("rechecks exact resupply stock and charges only the dispatched load", () => {
  const game = load(resupplySave());
  for (const [id, kg] of [
    ["metals", 149],
    ["propellant", 299],
  ] as const) {
    const short = load(
      saveWith(game, (state) => {
        stockOf(state, id, kg);
      }),
    );
    expect(offer(short)[id].short).toBe(1);
    refused(short);
  }
  expect(
    game.snapshot().expeditionForecasts.find((t) => t.typeId === station),
  ).toMatchObject({ comesBack: true, awayMinutes: 4 * day });
  expect(game.startExpedition(station)).toEqual({ ok: true });
  const inbound = load(game.save());
  expect(offer(inbound)).toMatchObject({
    metals: { free: 0 },
    propellant: { free: 0 },
    inTransit: true,
  });
  expect(inbound.advance(day)).toContainEqual(
    expect.objectContaining({ kind: "outpost-paid", science: 90 }),
  );
  expect(offer(inbound)).toMatchObject({ idle: true, inTransit: true });
  expect(inbound.snapshot().expedition?.awayMinutes).toBe(4 * day);
  const delivery = finish(inbound);
  expect(offer(inbound)).toMatchObject({
    idle: false,
    reserve: false,
    nextPaymentMinute: delivery.atMinute + period,
  });
  expect(
    inbound.advance(period).filter((e) => e.kind === "outpost-paid"),
  ).toMatchObject([{ atMinute: delivery.atMinute + period, science: 90 }]);
});

function schedule(game: Campaign) {
  return JSON.parse(game.save()) as {
    version: number;
    state: {
      elapsedMinutes: number;
      outposts: [
        {
          commissionedAtMinute: number;
          nextPaymentMinute?: number;
          reserve?: boolean;
        },
      ];
      expeditions: [{ resupply?: boolean }];
    };
  };
}

it("settles a period even when supplies unload in the same minute", () => {
  const game = load(resupplySave());
  expect(game.startExpedition(station).ok).toBe(true);
  const doc = schedule(game);
  const unloading = finish(game).atMinute;
  doc.state.outposts[0].commissionedAtMinute = unloading - period;
  doc.state.outposts[0].nextPaymentMinute = unloading;
  const exact = load(JSON.stringify(doc));
  exact.advance(unloading - doc.state.elapsedMinutes - 1);
  expect(exact.advanceToNextEvent()).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: "outpost-paid", science: 90 }),
      expect.objectContaining({ kind: "outpost-delivered", stage: "Resupply" }),
    ]),
  );
  expect(offer(load(exact.save()))).toMatchObject({
    nextPaymentMinute: unloading + period,
    reserve: false,
  });
});

it("migrates only unexpired included supplies from version 68", () => {
  const game = load(resupplySave());
  const doc = schedule(game);
  doc.version = 68;
  const site = doc.state.outposts[0];
  delete site.nextPaymentMinute;
  delete site.reserve;
  const now = doc.state.elapsedMinutes;
  for (const left of [-1, 0, 1]) {
    site.commissionedAtMinute = now + left - period;
    const migrated = load(JSON.stringify(doc));
    expect(offer(migrated).idle).toBe(left <= 0);
    expect(migrated.snapshot().science).toBe(game.snapshot().science);
    migrated.advance(1);
    expect(migrated.snapshot().science - game.snapshot().science).toBe(
      left > 0 ? 90 : 0,
    );
  }
});

it("rejects an inbound load alongside a reserve, a mismatched trip and a shifted first payment", () => {
  const doc = schedule(loadSample("version-69.moonbase"));
  const site = doc.state.outposts[0];
  site.reserve = true;
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
  site.reserve = false;
  doc.state.expeditions[0].resupply = false;
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
  doc.state.expeditions[0].resupply = true;
  site.nextPaymentMinute = doc.state.elapsedMinutes + 1;
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
});
