import { it, expect } from "vitest";
import { loadCampaign } from "../src/simulation";
import type { CampaignState } from "../src/simulation/campaign";
import { findCelebration } from "../src/ui/celebration-text";
import { presenceSave, universitySave } from "./try-scenarios/campaign";
import { load } from "./arrival-trials";
import { loadSample } from "./sample-saves";
it("starts both clocks at 120, restarts on rationing and never backdates old histories", () => {
  expect(
    loadSample("version-64.moonbase").snapshot().crew.presence.minutes,
  ).toBe(0);
  const game = load(universitySave());
  game.advance(5);
  const next = load(game.save());
  expect(next.snapshot().crew.presence).toMatchObject({
    minutes: 5,
    populationMinutes: 5,
    start: 0,
  });
  next.setHalfRations(true);
  next.advance(1);
  expect(next.snapshot().crew.presence).toMatchObject({
    minutes: 0,
    populationMinutes: 0,
    start: 6,
  });
  next.setHalfRations(false);
  next.advance(1);
  expect(load(next.save()).snapshot().crew.presence).toMatchObject({
    minutes: 1,
    populationMinutes: 1,
    start: 6,
  });
});

it("earns both overlapping awards in the same minute and never revokes or repeats them", () => {
  const save = presenceSave();
  expect(Buffer.byteLength(save)).toBeLessThan(16 * 1024 * 1024);
  const g = load(save);
  expect(g.snapshot().crew.presence).toMatchObject({
    minutes: 127439,
    best: 3,
    independent: false,
  });
  const events = g.advance(1);
  expect(
    events
      .filter((e) => e.kind === "milestone-reached")
      .map((e) => e.milestoneId),
  ).toEqual(["three-independent", "permanent-presence"]);
  const after = g.snapshot();
  expect(after.milestones.currentId).toBeUndefined();
  expect(findCelebration(events, after.milestones.reachedIds)?.title).toBe(
    "A permanent presence",
  );
  const next = load(g.save());
  next.setHalfRations(true);
  expect(
    findCelebration(next.advance(1), next.snapshot().milestones.reachedIds),
  ).toBeUndefined();
  expect(next.snapshot().crew.presence.minutes).toBe(0);
  expect(next.snapshot().milestones.currentId).toBeUndefined();
});

import { limiting } from "../src/ui/presence";
it("requires output only for the final goal", () => {
  const w = { ...load(presenceSave()).snapshot().crew.presence, outputs: [] };
  expect(limiting(w, "three-independent")).not.toContain("result");
  expect(limiting(w, "permanent-presence")).toContain("result");
});
function nearFinish() {
  return JSON.parse(presenceSave()) as { state: CampaignState };
}
it("does not combine results across missing intervals or accept an unknown undertaking", () => {
  const doc = nearFinish();
  const h = doc.state.crew?.presence;
  if (!h) throw Error("No history");
  h.results = h.results.filter((r) => r.minute <= 42480 || r.minute > 84960);
  const game = load(JSON.stringify(doc));
  game.advance(1);
  expect(game.snapshot().crew.presence.best).toBe(2);
  expect(game.snapshot().milestones.currentId).toBe("permanent-presence");
  h.results.unshift({ minute: 1, siteId: "missing" });
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
});
it("a Component landing at the deadline resets independence but preserves the population clock", () => {
  const doc = nearFinish(),
    s = doc.state;
  s.lander.trip = {
    leg: "travelling-to-moon",
    legStartedAtMinute: s.elapsedMinutes - 4319,
    legEndsAtMinute: s.elapsedMinutes + 1,
  };
  s.launchManifest = [{ itemId: "solar-panel", count: 1 }];
  s.launchFeePaidMillionDollars = 150;
  const game = load(JSON.stringify(doc));
  game.advance(1);
  expect(game.snapshot().crew.presence).toMatchObject({
    populationMinutes: 42480,
    minutes: 0,
    lastImport: 127440,
    best: 0,
  });
  expect(game.snapshot().milestones.currentId).toBe("three-independent");
});
it.each([
  [13, 881],
  [13, 1],
  [7, 258],
])("rejects inconsistent spare history %i %i", (column, value) => {
  const doc = JSON.parse(presenceSave()) as {
    state: { crew: { presence: { balances: number[][] } } };
  };
  const row = doc.state.crew.presence.balances[0];
  if (!row) throw Error("missing history");
  row[column] = value;
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
});
