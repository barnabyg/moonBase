import { expect, it, beforeAll } from "vitest";
import { load } from "./arrival-trials";
import { parallelResearchSave } from "./try-scenarios/parallel-research";

let ready: string;
beforeAll(() => {
  ready = parallelResearchSave();
});
it("splits two scientists across laboratories without sharing samples, hours or queue progress", () => {
  const game = load(ready);
  const [a, b] = game.snapshot().crew.labs;
  if (!a || !b) throw Error("Need two labs");
  expect(game.startProject("sample-analysis", a.id).ok).toBe(true);
  expect(game.startProject("thermal-study", a.id).ok).toBe(false);
  expect(game.startProject("thermal-study", b.id).ok).toBe(true);
  game.setCrewJob("scientist", 2, 1);
  expect(game.snapshot().crew.labs.map((l) => l.finishInMinutes)).toEqual([
    240,
    undefined,
  ]);
  game.setCrewJob(a.id, 1, 1);
  expect(game.snapshot().crew.labs.map((l) => l.finishInMinutes)).toEqual([
    480, 480,
  ]);
  game.advance(60);
  const again = load(game.save());
  expect(again.snapshot().crew.projects.map((p) => p.workedMinutes)).toEqual([
    60, 60,
  ]);
  expect(again.snapshot().crew.parallelResearch).toBe(true);
  again.setCrewJob(a.id, 0, 1);
  again.advance(30);
  expect(again.snapshot().crew.projects.map((p) => p.workedMinutes)).toEqual([
    60, 120,
  ]);
  expect(again.snapshot().researchTask?.minutesLeft).toBe(270);
  expect(again.snapshot().researchQueue).toEqual(["ice-volatiles-assay"]);
  again.setCrewJob(a.id, 1, 1);
  const start = again.snapshot();
  const payment = again.advance(360);
  expect(payment.filter((e) => e.kind === "project-completed")).toHaveLength(1);
  expect(again.snapshot().fundingMillionDollars).toBe(
    start.fundingMillionDollars + 1,
  );
  const loaded = load(again.save());
  const science = loaded.snapshot().science;
  loaded.advance(60);
  expect(loaded.snapshot().science).toBe(science + 10);
  expect(loaded.snapshot().fundingMillionDollars).toBe(
    start.fundingMillionDollars + 1,
  );
});
it("remembers work across a reload within an hour, but moving one paid sample or crossing the hour does not qualify", () => {
  const game = load(ready);
  const [a, b] = game.snapshot().crew.labs;
  if (!a || !b) throw Error("Need two labs");
  const kg = () =>
    game.snapshot().bulkResources.find((b) => b.resourceId === "regolith")
      ?.kilograms;
  const initial = kg() ?? 0;
  game.setCrewJob("scientist", 1, 1);
  game.startProject("sample-analysis", a.id);
  game.advance(1);
  game.startProject("sample-analysis", b.id);
  game.advance(1);
  expect(kg()).toBe(initial - 1);
  expect(game.snapshot().crew.parallelResearch).toBe(false);
  expect(game.snapshot().crew.projects[0]?.workedMinutes).toBe(2);
  const resumed = load(game.save());
  resumed.startProject("thermal-study", a.id);
  resumed.advance(1);
  expect(resumed.snapshot().crew.parallelResearch).toBe(true);
  game.advance(60 - game.snapshot().clock.minute);
  game.startProject("thermal-study", a.id);
  game.advance(1);
  expect(game.snapshot().crew.parallelResearch).toBe(false);
});
