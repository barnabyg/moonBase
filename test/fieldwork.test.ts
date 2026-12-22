import { expect, it, beforeAll } from "vitest";
import { loadCampaign } from "../src/simulation";
import { fieldworkSave } from "./try-scenarios/campaign";
let ready: string;
beforeAll(() => {
  ready = fieldworkSave();
});
function load(save = ready) {
  const res = loadCampaign(save);
  if (!res.ok) throw Error(res.message);
  return res.campaign;
}
it("recall retraces elapsed outbound time, carries storm dose home and forfeits the load", () => {
  const doc = JSON.parse(ready) as {
    state: import("../src/simulation/campaign").CampaignState;
  };
  const now = doc.state.elapsedMinutes;
  doc.state.solarParticleEvent = {
    warnsAtMinute: now,
    startsAtMinute: now + 1,
    endsAtMinute: now + 1500,
  };
  const game = load(JSON.stringify(doc));
  const dose = () =>
    game.snapshot().crew.residents.find((p) => p.id === person)
      ?.doseMillisieverts ?? 0;
  const start = dose();
  const food = game.snapshot().food.kilograms;
  expect(game.startFieldwork(type, person)).toEqual({ ok: true });
  expect(food - game.snapshot().food.kilograms).toBeCloseTo(6.4);
  const events = game.advance(1440);
  expect(
    events.some(
      (e) =>
        e.kind === "crew-warning" && e.message.includes("Recall geologist"),
    ),
  ).toBe(true);
  const trip = game.snapshot().expedition;
  if (!trip?.returnsAtMinute) throw Error("Missing return time");
  const out = now + 1440 - (trip.returnsAtMinute - trip.awayMinutes);
  expect(game.recallFieldwork(trip.roverId)).toEqual({ ok: true });
  expect(game.snapshot().expedition?.returnsAtMinute).toBe(now + 1440 + out);
  expect(dose() - start).toBeGreaterThan(10);
  const resumed = load(game.save());
  resumed.advance(out + 1000);
  const snap = resumed.snapshot();
  expect(snap.expedition).toBeUndefined();
  expect(snap.crew.fieldEvidence).toBe(0);
  expect(
    snap.crew.residents.find((p) => p.id === person)?.doseMillisieverts,
  ).toBeGreaterThan(dose());
});
const type = "prospecting-metals";
const person = "geologist-0";
it("refuses unsurveyed routes, the wrong specialist, empty stores and a busy Rover without taking supplies", () => {
  const doc = JSON.parse(ready) as {
    state: import("../src/simulation/campaign").CampaignState;
  };
  const game = load();
  expect(game.startFieldwork(type, "scientist-0").ok).toBe(false);
  expect(game.startExpedition().ok).toBe(true);
  const before = game.save();
  expect(game.startFieldwork(type, person).ok).toBe(false);
  expect(game.save()).toBe(before);
  if (!doc.state.food) throw Error("No food");
  doc.state.food.kilograms = 0;
  const hungry = load(JSON.stringify(doc));
  expect(hungry.startFieldwork(type, person).ok).toBe(false);
  expect(hungry.snapshot().expedition).toBeUndefined();
  doc.state.food.kilograms = 20;
  doc.state.deposits = [];
  expect(load(JSON.stringify(doc)).startFieldwork(type, person).ok).toBe(false);
});
it("reserves the geologist and Rover until unloading, even after all Deposits are found", () => {
  const game = load();
  expect(game.startFieldwork(type, person)).toEqual({ ok: true });
  expect(game.startExpedition().ok).toBe(false);
  expect(game.setCrewReturn(person, true).ok).toBe(false);
  game.advance(1440);
  const damaged = JSON.parse(game.save()) as {
    state: { expeditions: unknown[] };
  };
  damaged.state.expeditions = [];
  expect(loadCampaign(JSON.stringify(damaged)).ok).toBe(false);
  const resumed = load(game.save());
  expect(
    resumed.snapshot().crew.residents.find((p) => p.id === person)
      ?.availability,
  ).toBe("on Expedition");
  const lab = resumed.snapshot().crew.labs[0]?.id ?? "";
  expect(resumed.snapshot().crew.fieldEvidence).toBe(0);
  const early = resumed.startProject("field-geology", lab);
  expect(early.ok).toBe(false);
  if (!early.ok) expect(early.message).toContain("Expeditions");
  expect(resumed.snapshot().expedition?.reward).toEqual({
    kind: "bulk-resource",
    resourceId: "metals",
    kilograms: 30,
  });
  resumed.advance(1440 * 7);
  expect(resumed.snapshot().crew.fieldEvidence).toBe(1);
  expect(resumed.startProject("field-geology", lab)).toEqual({ ok: true });
  expect(load(resumed.save()).snapshot().crew.fieldEvidence).toBe(0);
  expect(resumed.startFieldwork(type, person)).toEqual({ ok: true });
});

it("previews the 60-hour return from an ordinary work stop", () => {
  const game = load();
  expect(game.startFieldwork(type, person).ok).toBe(true);
  game.advance(3 * 1440);
  const trip = game.snapshot().expedition;
  if (!trip) throw Error();
  const eta = game.snapshot().clock.elapsedMinutes + 3600;
  expect(trip.recallMapMinute).toBe(eta);
  expect(game.recallFieldwork(trip.roverId).ok).toBe(true);
  expect(game.snapshot().expedition?.returnsAtMinute).toBe(eta);
});

it("warns and retraces the drive after medical removal en route", () => {
  const doc = JSON.parse(ready) as {
    state: import("../src/simulation/campaign").CampaignState;
  };
  const p = doc.state.crew?.residents.find((p) => p.id === person);
  if (!p) throw Error();
  p.doseMillisieverts = 539.5;
  const game = load(JSON.stringify(doc));
  expect(game.startFieldwork(type, person).ok).toBe(true);
  const events = game.advance(481);
  expect(
    events.some(
      (e) =>
        e.kind === "crew-danger" && e.message.includes("removed from duty"),
    ),
  ).toBe(true);
  expect(game.snapshot().expedition?.recalled).toBe(true);
  const resumed = load(game.save());
  resumed.advance(1440);
  expect(resumed.snapshot().expedition).toBeUndefined();
  expect(resumed.snapshot().crew.fieldEvidence).toBe(0);
});

it("keeps the return request clock running on full field rations", () => {
  const doc = JSON.parse(ready) as {
    state: import("../src/simulation/campaign").CampaignState;
  };
  const p = doc.state.crew?.residents.find((p) => p.id === person);
  if (!p) throw Error();
  p.arrivedAtMinute = 0;
  p.wellbeing = { units: 20 * 288, lowMinutes: 42479 };
  const game = load(JSON.stringify(doc));
  game.setHalfRations(true);
  expect(game.startFieldwork(type, person).ok).toBe(true);
  expect(
    game
      .advance(1)
      .some(
        (e) =>
          e.kind === "crew-danger" && e.message.includes("Return requested"),
      ),
  ).toBe(true);
  expect(
    load(game.save())
      .snapshot()
      .crew.residents.find((p) => p.id === person)?.wellbeing,
  ).toMatchObject({ requestedReturn: true, target: 90, restrictedMinutes: 0 });
});

it("analyses returned samples until dispatch leaves the home assignment uncovered", () => {
  const doc = JSON.parse(ready) as {
    state: import("../src/simulation/campaign").CampaignState;
  };
  if (!doc.state.crew) throw Error();
  doc.state.crew.fieldEvidence = 1;
  const game = load(JSON.stringify(doc));
  const lab = game.snapshot().crew.labs[0];
  if (!lab) throw Error();
  expect(game.startProject("field-geology", lab.id).ok).toBe(true);
  expect(game.setCrewJob("scientist", 1, 1).ok).toBe(true);
  expect(game.reserveCrew(person, "field-geology").ok).toBe(true);
  game.advance(1);
  const resumed = load(game.save());
  expect(resumed.snapshot().crew.projects[0]?.workedMinutes).toBe(2);
  expect(
    resumed.snapshot().crew.residents.find((p) => p.id === person)?.fieldCover,
  ).toContain("uncovered");
  expect(resumed.startFieldwork(type, person).ok).toBe(true);
  resumed.advance(1);
  expect(load(resumed.save()).snapshot().crew.projects[0]?.workedMinutes).toBe(
    3,
  );
});

it("charges base food again after unloading in both forecasts", () => {
  const doc = JSON.parse(ready) as {
    state: import("../src/simulation/campaign").CampaignState;
  };
  if (!doc.state.food) throw Error();
  doc.state.food.kilograms = 26.4;
  const game = load(JSON.stringify(doc));
  expect(game.startFieldwork(type, person).ok).toBe(true);
  game.advance(1440);
  const original = game.save();
  const forecast = game.snapshot().crew.forecast?.current.threat;
  const ordinary = [...game.resilience()].find(
    (r) => r?.scenario === "ordinary",
  );
  expect(game.save()).toBe(original);
  const now = game.snapshot().clock.elapsedMinutes;
  const home = game
    .advance(7 * 1440)
    .find((e) => e.kind === "expedition-returned");
  if (!home) throw Error();
  const remaining = home.atMinute - now;
  const shortage = Math.floor(
    remaining + ((17.6 - (2.4 * remaining) / 1440) * 1440) / 3.2,
  );
  expect(forecast?.kind).toBe("food");
  expect(Math.abs((forecast?.minutes ?? 0) - shortage)).toBeLessThanOrEqual(1);
  expect(
    Math.abs((ordinary?.shortage?.minutes ?? 0) - shortage),
  ).toBeLessThanOrEqual(1);
}, 180000);
