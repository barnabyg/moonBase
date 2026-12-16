import { loadSample } from "./sample-saves";
import { crewResidentSave, crewLaunchSave } from "./try-scenarios/campaign";
import type { CampaignState } from "../src/simulation/campaign";
import { expect, it, beforeAll } from "vitest";
import { loadCampaign } from "../src/simulation";
import { observatorySave } from "./try-scenarios/observatory";
it("credits a local foundation before booking Crew", () => {
  const doc = JSON.parse(observatorySave(crewLaunchSave())) as {
    state: CampaignState;
  };
  doc.state.production?.push({
    componentId: "array-mast",
    made: 4,
    installed: 0,
    discarded: 0,
  });
  const game = load(JSON.stringify(doc));
  expect(game.installStage("survey")).toEqual({ ok: true });
  game.advance(1);
  expect(game.snapshot().milestones.reachedIds).toContain("local-stage");
});
let prepared: string;
beforeAll(() => {
  prepared = observatorySave(crewResidentSave());
});
function load(save = prepared) {
  const result = loadCampaign(save);
  if (!result.ok) throw Error(result.message);
  return result.campaign;
}
it("reserves local stock once across reloads and repeat installations", () => {
  const game = load();
  const site = game.snapshot().radioArrays[0]?.structureId ?? "";
  expect(game.installStage(site)).toEqual({ ok: true });
  const resumed = load(game.save());
  expect(resumed.snapshot().undertakings[0]?.stages).toMatchObject([
    { kilograms: 320, localKilograms: 0 },
  ]);
  expect(resumed.installStage(site).ok).toBe(true);
  expect(resumed.installStage(site).ok).toBe(true);
  expect(resumed.installStage(site).ok).toBe(true);
  expect(resumed.installStage(site).ok).toBe(false);
  expect(
    load(resumed.save()).snapshot().undertakings[0]?.stages[3],
  ).toMatchObject({ kilograms: 240, localKilograms: 180 });
});

it("requires staffed, powered quiet survey time and resumes repeat work after interference", () => {
  const game = load();
  for (let i = 0; i < 3; i++) expect(game.installStage("survey").ok).toBe(true);
  game.advance(60);
  expect(game.snapshot().undertakings[0]?.minutes).toBe(0);
  expect(game.reserveCrew("scientist-0", "observatory")).toEqual({ ok: true });
  game.advance(120);
  const doc = JSON.parse(game.save()) as { state: CampaignState };
  const source = doc.state.structures.find(
    (s) => s.structureTypeId === "solar-array",
  );
  if (!source) throw Error("No solar array");
  doc.state.structures.push({
    ...source,
    id: "noise",
    structureTypeId: "extraction-plant",
    position: { x: 95, y: 25 },
    recipeId: "oxygen",
  });
  const noisy = load(JSON.stringify(doc));
  noisy.advance(60);
  expect(noisy.snapshot().undertakings[0]).toMatchObject({
    minutes: 0,
    results: 0,
    problem: expect.stringContaining("Switch off") as string,
  });
  noisy.switchPlant("noise", "off");
  noisy.advance(180);
  const resumed = load(noisy.save());
  resumed.advance(1440);
  expect(resumed.snapshot().undertakings[0]?.results).toBeGreaterThanOrEqual(2);
});

it("starts earlier bases with no stage credit and checks installed mass on reload", () => {
  expect(
    loadSample("version-62.moonbase")
      .snapshot()
      .undertakings.every((p) => !p.stages.length),
  ).toBe(true);
  const game = load();
  game.installStage("survey");
  const doc = JSON.parse(game.save()) as { state: CampaignState };
  const stage = doc.state.undertakings?.[0]?.stages[0];
  if (!stage) throw Error("No foundation");
  stage.localKilograms = 320;
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
});
it("loses an incomplete round on power loss", () => {
  const game = load();
  for (let i = 0; i < 3; i++) game.installStage("survey");
  game.reserveCrew("scientist-0", "observatory");
  game.advance(90);
  expect(game.snapshot().undertakings[0]?.minutes).toBeGreaterThan(0);
  const doc = JSON.parse(game.save()) as { state: CampaignState };
  doc.state.cables = doc.state.cables.filter(
    (c) => c.toStructureId !== "survey",
  );
  const dark = load(JSON.stringify(doc));
  dark.advance(250);
  expect(dark.snapshot().undertakings[0]).toMatchObject({
    minutes: 0,
    results: 0,
  });
});

it("resumes the version 63 survey without losing work or granting qualifications", () => {
  const game = loadSample("version-63.moonbase");
  const start = game.snapshot();
  expect(start.undertakings[0]).toMatchObject({ minutes: 90, results: 0 });
  expect(start.crew.university.graduated).toBe(false);
  game.advance(150);
  expect(game.snapshot().undertakings[0]).toMatchObject({
    minutes: 0,
    results: 1,
  });
});
