import { expect, it } from "vitest";
import { loadCampaign } from "../src/simulation";
import { candidate } from "../src/simulation/crew";
import { loadSample } from "./sample-saves";
import { load } from "./arrival-trials";
import { crewJobsSave } from "./try-scenarios/campaign";

it("starts earlier teams in good wellbeing and recovers gradually after rationing", () => {
  const old = loadSample("version-58.moonbase");
  expect(old.snapshot().crew.residents[0]?.wellbeing).toMatchObject({
    score: 80,
    good: true,
    lowMinutes: 0,
  });
  const game = load(crewJobsSave());
  const before = game.snapshot().crew.residents[0]?.wellbeing.score;
  if (before === undefined) throw Error("Missing wellbeing");
  game.setHalfRations(true);
  game.advance(288);
  const p = game.snapshot().crew.residents[0];
  if (!p) throw Error("Missing resident");
  expect(p.wellbeing.score).toBeCloseTo(before - 1);
  expect(p.wellbeing.target).toBe(30);
  const replay = load(game.save());
  replay.setHalfRations(false);
  replay.advance(144);
  expect(replay.snapshot().crew.residents[0]?.wellbeing.score).toBeCloseTo(
    before - 0.5,
  );
});

it("requests a seat after one uninterrupted Lunation below 25 and remains until booked", () => {
  const game = loadSample("version-59.moonbase");
  expect(game.snapshot().crew.residents[0]?.workFactor).toBeCloseTo(0.5625);
  game.advance(1);
  expect(game.snapshot().crew.residents[0]?.wellbeing.requestedReturn).toBe(
    false,
  );
  const replay = load(game.save());
  const events = replay.advance(1);
  expect(
    events.some(
      (e) => e.kind === "crew-danger" && e.message.includes("Nia Okafor"),
    ),
  ).toBe(true);
  expect(replay.snapshot().crew.residents[0]?.wellbeing.requestedReturn).toBe(
    true,
  );
  expect(replay.snapshot().crew.returnIds).toEqual([]);
  expect(replay.snapshot().crew.residents).toHaveLength(4);
  replay.setHalfRations(false);
  replay.advance(1438);
  expect(replay.snapshot().crew.residents[0]?.wellbeing).toMatchObject({
    score: 25,
    lowMinutes: 0,
    requestedReturn: false,
  });
  expect(replay.snapshot().crew.residents[0]?.workFactor).toBeCloseTo(0.75);
  expect(replay.setCrewReturn("scientist-0", true).ok).toBe(true);
});

it("counts sustained workload separately from a full vault and restores the target after a day off", () => {
  const doc = JSON.parse(loadSample("version-59.moonbase").save()) as {
    state: import("../src/simulation/campaign").CampaignState;
  };
  const s = doc.state;
  const crew = s.crew;
  const vault = s.structures.find((home) => home.vault)?.vault;
  const engineer = crew?.residents[1];
  if (!crew || !vault || !engineer) throw Error("Missing Crew vault");
  engineer.wellbeing = { units: 70 * 288, lowMinutes: 0, fullShifts: 2 };
  engineer.work = {
    day: Math.floor(s.elapsedMinutes / 1440),
    minutes: 480,
    productiveMinutes: 960,
  };
  for (let i = 1; i <= 20; i++)
    crew.residents.push({
      ...candidate("engineer", i),
      berth: i + 4,
      vaultId: engineer.vaultId,
      arrivedAtMinute: 0,
    });
  crew.generations[1] = 21;
  vault.occupiedBerths = 24;
  crew.halfRations = false;
  const game = load(JSON.stringify(doc));
  expect(game.snapshot().crew.residents[1]?.wellbeing).toMatchObject({
    target: 75,
    good: true,
  });
  game.advance(1440 - (s.elapsedMinutes % 1440));
  expect(game.snapshot().crew.residents[1]?.wellbeing.target).toBe(65);
  expect(game.snapshot().crew.residents[2]?.wellbeing.target).toBe(75);
  game.advance(1440);
  expect(game.snapshot().crew.residents[1]?.wellbeing.target).toBe(75);
});

it("restores normal output at exactly 40 and refuses impossible scores or grace periods", () => {
  const doc = JSON.parse(loadSample("version-59.moonbase").save()) as {
    state: import("../src/simulation/campaign").CampaignState;
  };
  const p = doc.state.crew?.residents[0];
  if (!p || !doc.state.crew) throw Error("Missing resident");
  doc.state.crew.halfRations = false;
  p.wellbeing = { units: 40 * 288 - 1, lowMinutes: 0 };
  const game = load(JSON.stringify(doc));
  expect(game.snapshot().crew.residents[0]?.workFactor).toBe(0.75);
  game.advance(1);
  expect(game.snapshot().crew.residents[0]?.workFactor).toBe(1);
  p.wellbeing.units = 100 * 288 + 1;
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
  p.wellbeing = { units: 25 * 288, lowMinutes: 5 };
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
});
