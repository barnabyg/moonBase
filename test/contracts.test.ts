import { communityBase } from "./community-trials";
import { expect, it, beforeAll } from "vitest";
import { loadCampaign } from "../src/simulation";
import { loadSample } from "./sample-saves";
import { load } from "./arrival-trials";
import { parallelResearchSave } from "./try-scenarios/parallel-research";

let ready: string;
beforeAll(() => {
  ready = parallelResearchSave();
});

it("accepts a fresh Regolith brief, delivers and pays once across reloads", () => {
  const game = load(ready);
  const [a, b] = game.snapshot().crew.labs;
  if (!a || !b) throw Error("Need two labs");
  game.setCrewJob("scientist", 1, 1);
  const { fundingMillionDollars: opening } = game.snapshot();
  expect(game.startProject("dust-profile", a.id)).toEqual({ ok: true });
  game.advance(100);
  const resumed = load(game.save());
  expect(resumed.startProject("dust-profile", b.id).ok).toBe(true);
  resumed.advance(379);
  expect(resumed.snapshot().fundingMillionDollars).toBe(opening);
  resumed.advance(1);
  const paid = load(resumed.save());
  paid.advance(1);
  expect(paid.snapshot().fundingMillionDollars).toBe(opening + 4);
  expect(paid.snapshot().crew.contractsPaid).toBe(1);
});

it("credits the last minute and expires a brief one minute short even across a save", () => {
  const game = load(ready);
  const lab = game.snapshot().crew.labs[0];
  if (!lab) throw Error("Need a lab");
  game.startProject("dust-profile", lab.id);
  game.advance(2400);
  const start = game.save();
  for (const delay of [0, 1]) {
    const run = load(start);
    run.advance(delay);
    run.setCrewJob("scientist", 1, 1);
    run.advance(479 - delay);
    const before = load(run.save());
    const { fundingMillionDollars: opening } = before.snapshot();
    expect(before.snapshot().crew.projects[0]?.workedMinutes).toBe(479 - delay);
    before.advance(1);
    const atDeadline = load(before.save());
    atDeadline.advance(1);
    expect(atDeadline.snapshot().fundingMillionDollars).toBe(
      opening + (delay ? 0 : 4),
    );
    expect(atDeadline.snapshot().crew.projects[0]?.labId).toBeUndefined();
    expect(atDeadline.startProject("dust-profile", lab.id).ok).toBe(true);
    expect(atDeadline.snapshot().crew.projects[0]?.workedMinutes).toBe(0);
  }
});

it("previews the scientists displaced by a larger brief without accepting it", () => {
  const game = load(ready);
  const [a, b] = game.snapshot().crew.labs;
  if (!a || !b) throw Error("Need two labs");
  game.setCrewJob("scientist", 2, 1);
  game.startProject("sample-analysis", b.id);
  const original = game.save();
  const labs = game.previewContract("grain-survey", a.id);
  expect(labs.map((l) => l.workers)).toEqual([2, 0]);
  expect(labs[0]?.finishInMinutes).toBeLessThanOrEqual(2880);
  expect(game.save()).toBe(original);
  expect(game.startProject("grain-survey", b.id).ok).toBe(false);
  expect(game.startProject("grain-survey", a.id).ok).toBe(true);
  expect(game.snapshot().crew.labs).toEqual(labs);
});

it("loads earlier campaigns without awards and validates the saved deadline", () => {
  expect(loadSample("version-58.moonbase").snapshot().crew.contractsPaid).toBe(
    0,
  );
  const game = loadSample("version-60.moonbase");
  const doc = JSON.parse(game.save()) as {
    state: { crew: { projects: [{ deadlineMinute: number }] } };
  };
  doc.state.crew.projects[0].deadlineMinute--;
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
  game.advance(1);
  expect(load(game.save()).snapshot().crew.contractsPaid).toBe(1);
});

it("rotates three shifts through one scientist seat and delivers on the previewed minute", () => {
  const game = communityBase(6, 18);
  const lab = "staffed-lab-0";
  expect(game.setCrewJob("scientist", 1, 1).ok).toBe(true);
  const original = game.save();
  const preview = game.previewContract("grain-survey", lab);
  expect(preview[0]?.finishInMinutes).toBe(1440);
  expect(game.save()).toBe(original);
  expect(game.startProject("grain-survey", lab).ok).toBe(true);
  game.advance(1439);
  expect(game.snapshot().crew.contractsPaid).toBe(0);
  expect(game.snapshot().crew.labs[0]?.finishInMinutes).toBe(1);
  game.advance(1);
  expect(game.snapshot().crew.contractsPaid).toBe(1);
});
