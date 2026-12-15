import type { CampaignState } from "../src/simulation/campaign";
import { loadSample } from "./sample-saves";
import { loadCampaign } from "../src/simulation";

import { expect, it } from "vitest";
import { communityBase } from "./community-trials";
import { check } from "./living-trials";
import { load } from "./arrival-trials";
import { milestoneStep } from "../src/ui/milestone-guidance";

it("counts simultaneous service and rounds up clinical beds, excluding exercise instructors", () => {
  const game = communityBase(6);
  expect(game.snapshot().milestones.currentId).toBe("place-to-gather");
  expect(milestoneStep(game.snapshot())?.target).toEqual({
    kind: "jobs",
    id: "botanist",
  });
  check(game.setCrewJob("botanist", 1, 1));
  check(game.setCrewJob("medic", 5, 1));
  check(game.reserveCrew("medic-0", "exercise-room-0"));
  game.advance(1);
  expect(game.snapshot().crew.care).toMatchObject({
    staffedBeds: 8,
    requiredBeds: 9,
    covered: false,
  });
  expect(game.snapshot().milestones.reachedIds).not.toContain(
    "care-for-every-habitat",
  );
  expect(milestoneStep(game.snapshot())?.target).toEqual({
    kind: "jobs",
    id: "engineer",
  });
  check(game.setCrewJob("engineer", 1, 1));
  check(game.setCrewJob("medic", 6, 1));
  game.advance(1);
  const snap = load(game.save()).snapshot();
  expect(snap.milestones.currentId).toBe("two-programmes");
  expect(snap.milestones.reachedIds).toContain("care-for-every-habitat");
});

it("keeps overlapping supply and wellbeing clocks to the minute across saves and interruptions", () => {
  expect(
    loadSample("version-58.moonbase").snapshot().crew.community.windows.minutes,
  ).toBe(0);
  const doc = JSON.parse(communityBase(17).save()) as { state: CampaignState };
  const people = doc.state.crew?.residents;
  if (!people) throw Error("Missing Crew");
  for (const [i, person] of people.slice(0, 11).entries())
    person.wellbeing = { units: 70 * 288 - (i ? 3 : 2), lowMinutes: 0 };
  const game = load(JSON.stringify(doc));
  game.advance(1);
  expect(game.snapshot().crew.community.windows).toMatchObject({
    minutes: 1,
    healthy: 0,
    good: 89,
    required: 90,
  });
  game.advance(1);
  const resumed = load(game.save());
  expect(resumed.snapshot().crew.community.windows).toMatchObject({
    minutes: 2,
    healthy: 1,
    good: 90,
  });
  check(resumed.setHalfRations(true));
  resumed.advance(1);
  expect(resumed.snapshot().crew.community.windows).toMatchObject({
    minutes: 0,
    healthy: 0,
    interruption: "Half rations",
  });
  check(resumed.setHalfRations(false));
  resumed.advance(1);
  expect(load(resumed.save()).snapshot().crew.community.windows).toMatchObject({
    minutes: 1,
    healthy: 1,
    interruption: "Half rations",
  });
  const damaged = JSON.parse(resumed.save()) as { state: CampaignState };
  if (!damaged.state.crew?.community) throw Error("Missing clocks");
  damaged.state.crew.community.healthy = 2;
  expect(loadCampaign(JSON.stringify(damaged)).ok).toBe(false);
});

it("separates working in parallel, contract payment and spending returned field evidence", () => {
  const game = communityBase(6, 96);
  check(game.setCrewJob("scientist", 4, 1));
  check(game.startProject("dust-profile", "staffed-lab-0"));
  check(game.startProject("sample-analysis", "staffed-lab-1"));
  check(game.startFieldwork("prospecting-metals", "geologist-0"));
  game.advance(1);
  expect(game.snapshot().milestones.reachedIds).toContain("two-programmes");
  expect(game.snapshot().milestones.reachedIds).not.toContain(
    "research-for-earth",
  );
  game.advance(479);
  expect(game.snapshot().milestones.reachedIds).toContain("research-for-earth");
  game.advance(7 * 1440);
  const base = load(game.save());
  expect(base.snapshot().crew.fieldEvidence).toBe(1);
  expect(base.snapshot().milestones.reachedIds).not.toContain(
    "field-team-home",
  );
  check(base.startProject("field-geology", "staffed-lab-1"));
  base.advance(1);
  expect(base.snapshot().milestones.reachedIds).toContain("field-team-home");
  expect(base.snapshot().crew.fieldEvidence).toBe(0);
});

it("points to the relevant control for each next action, including a recorded in-progress Lunation", () => {
  const game = communityBase(6);
  const doc = JSON.parse(game.save()) as { state: CampaignState };
  const goals = [
    "place-to-gather",
    "two-programmes",
    "research-for-earth",
    "field-team-home",
    "made-on-the-moon",
    "care-for-every-habitat",
    "hundred-residents",
    "community-in-good-health",
  ];
  for (const [i, target] of [
    "jobs",
    "project",
    "contracts",
    "fieldwork",
    "structure",
    "jobs",
    "jobs",
    "jobs",
  ].entries()) {
    const snap = load(JSON.stringify(doc)).snapshot();
    expect(milestoneStep(snap)?.target.kind).toBe(target);
    doc.state.reachedMilestoneIds.push(goals[i] ?? "");
  }
  const sample = loadSample("version-62.moonbase");
  expect(sample.snapshot().milestones.measures[0]).toMatchObject({
    kind: "arrival-time",
    minutes: 14400,
    required: 100,
  });
  expect(sample.snapshot().crew.community.windows.healthy).toBe(14400);
  const extended = JSON.parse(sample.save()) as { state: CampaignState };
  if (!extended.state.crew?.community) throw Error("No saved Community window");
  extended.state.crew.community.minutes++;
  expect(loadCampaign(JSON.stringify(extended)).ok).toBe(false);
});

it("guides the final minute of 7.7 independently of the 7.8 shortfall", () => {
  const s = loadSample("version-62.moonbase").snapshot();
  const windows = {
    ...s.crew.community.windows,
    minutes: 42479,
    healthy: 0,
    good: 89,
  };
  const crew = { ...s.crew, community: { ...s.crew.community, windows } };
  const next = (currentId: string) =>
    milestoneStep({ ...s, crew, milestones: { ...s.milestones, currentId } })
      ?.text;
  expect(next("hundred-residents")).toContain("1 minute more");
  expect(next("community-in-good-health")).toContain("Need 1 more");
});
