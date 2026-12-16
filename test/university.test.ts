import { loadSample } from "./sample-saves";
import { expect, it } from "vitest";
import { loadCampaign } from "../src/simulation";
import { staffedLabSave, universitySave } from "./try-scenarios/campaign";
function load(save: string) {
  const r = loadCampaign(save);
  if (!r.ok) throw Error(r.message);
  return r.campaign;
}
it("a scientist teaches a colleague who then runs a project", () => {
  const game = load(staffedLabSave());
  const lab = game.snapshot().crew.labs[0];
  if (!lab) throw Error("Missing lab");
  const id = lab.id;
  const start = () =>
    game.startCourse("scientist", "scientist-0", "engineer-0");
  expect(start().ok).toBe(false);
  expect(game.startProject("sample-analysis", id).ok).toBe(true);
  game.setCrewJob("scientist", 1, 1);
  game.advance(1440);
  expect(start()).toEqual({ ok: true });
  expect(game.startProject("thermal-study", id).ok).toBe(false);
  game.advance(60);
  expect(game.snapshot().crew.university.course?.minutes).toBe(60);
  game.pauseCourse();
  const next = load(game.save());
  expect(next.startCourse("scientist", "scientist-0", "engineer-0")).toEqual({
    ok: true,
  });
  next.advance(180);
  expect(next.startCourse("scientist", "scientist-0", "engineer-0").ok).toBe(
    false,
  );
  expect(next.startProject("thermal-study", id).ok).toBe(true);
  expect(next.reserveCrew("engineer-0", id)).toEqual({ ok: true });
  expect(load(next.save()).snapshot().crew.university.active).toEqual([
    "scientist",
  ]);
});

it("counts only distinct working graduates and releases them at shift end", () => {
  const game = load(universitySave());
  for (const [role, id] of [
    ["botanist", 1],
    ["engineer", 2],
    ["medic", 3],
  ] as const) {
    expect(game.startCourse(role, role + "-0", `scientist-${id}`)).toEqual({
      ok: true,
    });
    game.advance(240);
  }
  expect(game.snapshot().crew.university.active).toEqual([]);
  expect(game.snapshot().milestones.reachedIds).toEqual(
    expect.arrayContaining(["lunar-university", "trained-here"]),
  );
  for (const [i, place] of [
    "dining-hall-0",
    "recreation-room-0",
    "exercise-room-0",
  ].entries())
    expect(game.reserveCrew(`scientist-${i + 1}`, place)).toEqual({
      ok: true,
    });
  const saved = load(game.save());

  expect([...saved.snapshot().crew.university.active].sort()).toEqual([
    "botanist",
    "engineer",
    "medic",
  ]);
  const next = load(game.save());
  next.reserveCrew("scientist-1", undefined);
  next.advance(719);
  expect(next.reserveCrew("scientist-1", "dining-hall-0").ok).toBe(true);
  next.advance(1);
  expect(next.snapshot().milestones.reachedIds).not.toContain(
    "home-grown-workforce",
  );
  next.advance(1);
  expect(next.snapshot().milestones.reachedIds).toContain(
    "home-grown-workforce",
  );
  saved.advance(240);
  expect(saved.snapshot().milestones.reachedIds).toContain(
    "home-grown-workforce",
  );
  expect(saved.snapshot().crew.university.active).toEqual([]);
});

it("retains the active pair on reload and refuses conflicting assignment or invalid progress", () => {
  const game = load(universitySave());
  expect(game.startCourse("geologist", "geologist-0", "botanist-0").ok).toBe(
    true,
  );
  game.advance(70);
  const saved = load(game.save());
  expect(saved.reserveCrew("botanist-0", "dining-hall-0").ok).toBe(false);
  const doc = JSON.parse(saved.save()) as {
    state: import("../src/simulation/campaign").CampaignState;
  };
  const person = doc.state.crew?.residents.find((p) => p.id === "botanist-0");
  const course = doc.state.crew?.university?.course;
  if (!person || !course) throw Error("Missing course");
  person.reservation = "dining-hall-0";
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
  delete person.reservation;
  person.studies = [{ role: "geologist", minutes: 240 }];
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
  delete person.studies;
  course.mentorId = "medic-0";
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
  saved.advance(170);
  expect(
    saved.snapshot().crew.residents.find((p) => p.id === "botanist-0")
      ?.qualifications,
  ).toEqual(["geologist"]);
});

it("resumes the version 64 class and keeps earlier residents untrained", () => {
  expect(
    loadSample("version-62.moonbase").snapshot().crew.university,
  ).toMatchObject({ started: false, graduated: false, active: [] });
  const saved = loadSample("version-64.moonbase");
  expect(saved.snapshot().crew.university.course?.minutes).toBe(100);
  saved.advance(140);
  expect(saved.snapshot().crew.university.graduated).toBe(true);
  expect(
    saved.snapshot().crew.residents.find((p) => p.id === "scientist-0")
      ?.qualifications,
  ).toEqual(["botanist"]);
});

it("removes both participants from automatic jobs and keeps their attendance through a forced rest", () => {
  const game = load(universitySave());
  game.setCrewJob("botanist", 1, 1);
  game.setCrewJob("medic", 1, 1);
  game.advance(360);
  expect(game.startCourse("botanist", "botanist-0", "medic-0")).toEqual({
    ok: true,
  });
  const jobs = game.snapshot().crew.jobs.flatMap((j) => j.workers);
  expect(jobs).not.toContain("botanist-0");
  expect(jobs).not.toContain("medic-0");
  game.advance(240);
  const course = game.snapshot().crew.university.course;
  expect(course?.minutes).toBe(120);
  expect(course?.problem).toContain("resting");
  const next = load(game.save());
  next.advance(960);
  expect(next.snapshot().crew.university.graduated).toBe(true);
});
