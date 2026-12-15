import { loadCampaign } from "../src/simulation";
import { expect, it } from "vitest";
import { loadSample } from "./sample-saves";
import { load } from "./arrival-trials";
import type { CampaignState } from "../src/simulation/campaign";

it("starts pay prospectively for an earlier team, billing each full Lunation once across reloads", () => {
  const game = loadSample("version-59.moonbase");
  expect(game.snapshot().crew.payroll).toMatchObject({
    minutesUntilPay: 42480,
    nextMillionDollars: 4,
  });
  game.advance(1);
  expect(game.snapshot().fundingMillionDollars).toBe(4758);
  const doc = JSON.parse(game.save()) as { state: CampaignState };
  const payroll = doc.state.crew?.payroll;
  if (!payroll) throw Error("Missing payroll");
  payroll.startedAtMinute = doc.state.elapsedMinutes - 42479;
  const due = load(JSON.stringify(doc));
  expect(due.snapshot().crew.payroll).toMatchObject({
    minutesUntilPay: 1,
    nextMillionDollars: 1,
  });
  due.advance(1);
  expect(due.snapshot().fundingMillionDollars).toBe(4757);
  const next = load(due.save());
  next.advance(1);
  expect(next.snapshot().fundingMillionDollars).toBe(4757);
  expect(next.snapshot().crew.payroll.minutesUntilPay).toBe(39357);
});

function payday() {
  const doc = JSON.parse(loadSample("version-59.moonbase").save()) as {
    state: CampaignState;
  };
  const { state } = doc;
  if (!state.crew) throw Error("Missing crew");
  state.crew.payroll = { startedAtMinute: state.elapsedMinutes - 42479 };
  state.crew.halfRations = false;
  for (const p of state.crew.residents) {
    p.arrivedAtMinute = 0;
    delete p.wellbeing;
  }
  state.fundingMillionDollars = 155;
  return load(JSON.stringify(doc));
}

it("protects food orders and suspends hiring until arrears clear without cutting life support", () => {
  const game = payday();
  expect(game.setLaunchManifest([{ itemId: "food", count: 1 }]).ok).toBe(true);
  game.advance(1);
  const snap = game.snapshot();
  expect(snap.fundingMillionDollars).toBe(154);
  expect(snap.crew.payroll).toMatchObject({
    arrearsMillionDollars: 3,
    graceMinutes: 4320,
  });
  const replay = load(game.save());
  for (const result of [
    replay.suggestCrew("structure-2"),
    replay.bookCrew("medic-0", "structure-2"),
  ]) {
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("arrears");
  }
  replay.advance(4319);
  expect(replay.snapshot().crew.residents[0]?.wellbeing.target).toBe(90);
  replay.advance(1);
  expect(replay.snapshot().crew.residents[0]?.wellbeing.target).toBe(20);
  expect(replay.snapshot().crew.residents).toHaveLength(4);
  replay.setLaunchManifest([]);
  replay.advance(1);
  expect(replay.snapshot().fundingMillionDollars).toBe(151);
  expect(replay.snapshot().crew.payroll.arrearsMillionDollars).toBe(0);
  expect(replay.snapshot().crew.residents[0]?.wellbeing.target).toBe(90);
});

it("forecasts current Export income and reopens hiring on the minute of sale", () => {
  const game = loadSample("version-61.moonbase");
  expect(game.snapshot().crew.payroll).toMatchObject({
    committed: 154,
    arrearsMillionDollars: 3,
    coveredLunations: 0,
    projectedLunations: 149,
  });
  game.advance(239);
  expect(game.snapshot().fundingMillionDollars).toBe(154);
  const resumed = load(game.save());
  resumed.advance(1);
  expect(resumed.snapshot().fundingMillionDollars).toBe(751);
  expect(resumed.snapshot().crew.payroll).toMatchObject({
    arrearsMillionDollars: 0,
    coveredLunations: 149,
    projectedLunations: 149,
  });
  expect(resumed.bookCrew("medic-0", "structure-2", true).ok).toBe(true);
});

it("stops pay at take-off and never charges beyond available Funding", () => {
  const doc = JSON.parse(payday().save()) as { state: CampaignState };
  doc.state.fundingMillionDollars = 1;
  const game = load(JSON.stringify(doc));
  expect(game.setCrewReturn("scientist-0", true).ok).toBe(true);
  expect(game.snapshot().crew.payroll).toMatchObject({
    perLunation: 4,
    projectedRate: 3,
  });
  expect(game.sendLander().ok).toBe(true);
  game.advance(1);
  expect(game.snapshot().fundingMillionDollars).toBe(0);
  expect(game.snapshot().crew.payroll).toMatchObject({
    perLunation: 3,
    arrearsMillionDollars: 2,
  });
});

it("uses the sponsor payment immediately after delivery", () => {
  const doc = JSON.parse(loadSample("version-60.moonbase").save()) as {
    state: CampaignState;
  };
  const s = doc.state;
  if (!s.crew) throw Error("Missing crew");
  for (const p of s.crew.residents) p.arrivedAtMinute = 0;
  s.crew.payroll = {
    startedAtMinute: 0,
    arrears: { since: 42480, millionDollars: 3 },
  };
  s.fundingMillionDollars = 0;
  const game = load(JSON.stringify(doc));
  game.advance(1);
  expect(game.snapshot().fundingMillionDollars).toBe(1);
  expect(game.snapshot().crew.payroll.arrearsMillionDollars).toBe(0);
});

it("rejects future or premature missed pay dates and negative debts", () => {
  const doc = JSON.parse(loadSample("version-61.moonbase").save()) as {
    state: CampaignState;
  };
  const p = doc.state.crew?.payroll;
  if (!p?.arrears) throw Error("Expected unpaid wages");
  for (const since of [
    p.startedAtMinute + 42479,
    doc.state.elapsedMinutes + 1,
  ]) {
    p.arrears.since = since;
    expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
  }
  p.arrears.since = doc.state.elapsedMinutes;
  p.arrears.millionDollars = -1;
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
});
