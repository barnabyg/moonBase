import { expect, it, beforeAll } from "vitest";
import { loadCampaign } from "../src/simulation";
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
