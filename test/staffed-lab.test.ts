import { expect, it, beforeAll } from "vitest";
import { loadCampaign } from "../src/simulation";
import { saveWith } from "./try-scenarios/save-editing";
import { staffedLabSave } from "./try-scenarios/campaign";
let ready: string;
beforeAll(() => {
  ready = staffedLabSave();
});
function load(text = ready) {
  const r = loadCampaign(text);
  if (!r.ok) throw Error(r.message);
  return r.campaign;
}
it("credits the discovery, Science and Design together on minute 480", () => {
  const game = load();
  const lab = game.snapshot().crew.labs[0];
  if (!lab) throw Error("Expected laboratory");
  game.startProject("sample-analysis", lab.id);
  game.setCrewJob("scientist", 1, 1);
  game.advance(479);
  const before = game.snapshot();
  expect(before.crew.projects[0]?.workedMinutes).toBe(479);
  expect(before.milestones.reachedIds).not.toContain("first-discovery");
  expect(game.unlockDesign("efficient-labs").ok).toBe(false);
  const resumed = load(game.save());
  resumed.advance(1);
  expect(resumed.snapshot().milestones.reachedIds).toContain("first-discovery");
  expect(resumed.snapshot().science).toBe(before.science + 10);
  expect(resumed.unlockDesign("efficient-labs").ok).toBe(true);
  expect(resumed.startProject("sample-analysis", lab.id).ok).toBe(false);
});
it("runs a staffed analysis with no Research Tasks left and pays once", () => {
  const game = load();
  const lab = game
    .snapshot()
    .crew.jobs.find((j) => j.specialism === "scientist");
  if (!lab) throw Error("Expected a laboratory");
  const science = game.snapshot().science;
  expect(game.startProject("sample-analysis", lab.id).ok).toBe(true);
  expect(game.setCrewJob("scientist", 1, 1).ok).toBe(true);
  game.advance(30);
  expect(game.snapshot().crew.projects[0]?.workedMinutes).toBe(30);
  const saved = load(game.save());
  const events = saved.advance(2880);
  expect(events.filter((e) => e.kind === "project-completed")).toHaveLength(1);
  expect(saved.snapshot().science).toBe(science + 10);
  expect(load(saved.save()).startProject("sample-analysis", lab.id).ok).toBe(
    false,
  );
});
it("keeps work, input and staff limits through a power cut and a change of shift", () => {
  const game = load();
  const lab = game
    .snapshot()
    .crew.jobs.find((j) => j.specialism === "scientist");
  if (!lab) throw Error("Expected a laboratory");
  const kg = (g: typeof game) =>
    g.snapshot().bulkResources.find((b) => b.resourceId === "regolith")
      ?.kilograms ?? 0;
  const before = kg(game);
  game.startProject("sample-analysis", lab.id);
  expect(kg(game)).toBe(before - 1);
  expect(game.setCrewJob(lab.id, 4, 1).ok).toBe(false);
  game.setCrewJob("scientist", 1, 1);
  game.advance(10);
  game.setCrewJob("scientist", 0, 1);
  game.advance(20);
  expect(game.snapshot().crew.projects[0]?.workedMinutes).toBe(10);
  game.setCrewJob("scientist", 1, 1);
  const save = JSON.parse(game.save()) as {
    state: { cables: { toStructureId: string }[] };
  };
  save.state.cables = save.state.cables.filter(
    (c) => c.toStructureId !== lab.id,
  );
  const cut = load(JSON.stringify(save));
  cut.advance(1);
  expect(cut.snapshot().crew.projects[0]?.workedMinutes).toBe(10);
  expect(cut.snapshot().crew.labs[0]?.problem).toContain("No power");
  for (let i = 0; i < 240 && cut.snapshot().crew.labs[0]?.problem; i++)
    cut.advance(10);
  expect(cut.snapshot().crew.labs[0]?.problem).toBeUndefined();
  expect(cut.snapshot().crew.projects[0]?.workedMinutes).toBeGreaterThan(10);
  expect(
    loadCampaign(
      cut.save().replace(/"workedMinutes": \d+/, '"workedMinutes": 99999999'),
    ).ok,
  ).toBe(false);
});

it("requires a measured mineral profile, Science and new Construction for the efficient lab", () => {
  const game = load();
  const plan = { structureTypeId: "efficient-lab", position: { x: 25, y: 38 } };
  const result = game.unlockDesign("efficient-labs");
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.message).toContain("Sample analysis");
  const lab = game.snapshot().crew.labs[0];
  if (!lab) throw Error("Expected a lab");
  game.startProject("sample-analysis", lab.id);
  game.setCrewJob("scientist", 1, 1);
  game.advance(2880);
  const short = load(
    saveWith(game, (s) => {
      s.science = 9;
    }),
  );
  expect(short.unlockDesign("efficient-labs")).toMatchObject({
    ok: false,
    reason: "not-enough-science",
  });
  const resumed = load(game.save());
  expect(resumed.planConstruction(plan).ok).toBe(false);
  expect(resumed.unlockDesign("efficient-labs").ok).toBe(true);
  expect(resumed.snapshot().science).toBe(0);
  expect(resumed.snapshot().crew.labs).toHaveLength(1);
  expect(resumed.planConstruction(plan)).toMatchObject({ ok: true });
  resumed.advance(4320);
  expect(resumed.snapshot().crew.labs).toHaveLength(2);
  expect(
    resumed
      .snapshot()
      .structures.some((s) => s.structureTypeId === "staffed-lab"),
  ).toBe(true);
});

it("repeats thermal measurements with fresh samples and pays once per round through Load", () => {
  let game = load();
  game.setCrewJob("scientist", 1, 1);
  const lab = game.snapshot().crew.labs[0];
  if (!lab) throw Error("Expected a laboratory");
  const kg = () =>
    game.snapshot().bulkResources.find((b) => b.resourceId === "regolith")
      ?.kilograms ?? 0;

  const empty = load(
    saveWith(game, (s) => {
      s.bulkResources = s.bulkResources.map((b) =>
        b.resourceId === "regolith" ? { ...b, kilograms: 1 } : b,
      );
    }),
  );
  expect(empty.startProject("thermal-study", lab.id).ok).toBe(false);
  expect(empty.snapshot().crew.projects).toHaveLength(0);
  const grant = game.snapshot().fundingMillionDollars;
  for (const round of [1, 2]) {
    const start = kg();
    expect(game.startProject("thermal-study", lab.id).ok).toBe(true);
    expect(game.startProject("thermal-study", lab.id).ok).toBe(false);
    expect(kg()).toBe(start - 2);
    game.advance(60);
    game = load(game.save());
    game.advance(2880);
    game = load(game.save());
    expect(game.snapshot().science).toBe(5 * round);
    expect(game.snapshot().fundingMillionDollars).toBe(grant + round);
  }
});
