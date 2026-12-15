import { expect, it, beforeAll } from "vitest";
import { loadCampaign } from "../src/simulation";
import type { CampaignState } from "../src/simulation/campaign";
import { candidate } from "../src/simulation/crew";
import { crewJobsSave } from "./try-scenarios/campaign";
import { medicalSave } from "./try-scenarios/medical-care";
let ready: string;
beforeAll(() => {
  ready = medicalSave();
});

function load(save: string) {
  const result = loadCampaign(save);
  if (!result.ok) throw Error(result.message);
  return result.campaign;
}
it("keeps a resident off duty after sustained water deprivation, even after water returns", () => {
  const doc = JSON.parse(ready) as { state: CampaignState };
  const p = doc.state.crew?.residents[0];
  if (!p) throw Error("No Crew");
  p.treatment = undefined;
  p.exposure = { airUsed: 0, waterDebt: 1441, foodDebt: 0, waterShort: true };
  const game = load(JSON.stringify(doc));
  game.advance(1);
  expect(game.snapshot().crew.care.patients[0]).toMatchObject({
    id: p.id,
    cause: "dehydration",
    minutes: 1440,
  });
  expect(game.snapshot().crew.residents[0]?.workFactor).toBe(0);
  const resumed = load(game.save());
  resumed.advance(1);
  expect(resumed.snapshot().crew.care.patients[0]?.minutes).toBe(1439);
});

it("supplies a bed once and preserves dose and treatment through interrupted staffing", () => {
  const game = load(ready);
  expect(game.snapshot().crew.care).toMatchObject({
    staffedBeds: 0,
    supplies: 2,
  });
  const dose = game.snapshot().crew.residents[0]?.doseMillisieverts ?? 0;
  expect(game.setCrewJob("medic", 1, 1).ok).toBe(true);
  expect(game.snapshot().crew.care).toMatchObject({
    staffedBeds: 2,
    availableBeds: 1,
    requiredBeds: 1,
    covered: false,
  });
  expect(game.snapshot().milestones.reachedIds).not.toContain("medical-cover");
  game.advance(60);
  expect(game.snapshot().milestones.reachedIds).toContain("medical-cover");
  const interrupted = load(game.save());
  interrupted.setCrewJob("medic", 0, 1);
  interrupted.advance(60);
  expect(interrupted.snapshot().crew.care.patients[0]?.minutes).toBe(1020);
  interrupted.setCrewJob("medic", 1, 1);
  interrupted.advance(169);
  expect(interrupted.snapshot().crew.care).toMatchObject({
    supplies: 1,
    patients: [{ minutes: 1 }],
  });
  interrupted.advance(1);
  expect(interrupted.snapshot().crew.care.patients).toHaveLength(0);
  expect(
    interrupted.snapshot().crew.residents[0]?.doseMillisieverts,
  ).toBeGreaterThan(dose);
  expect(interrupted.snapshot().crew.residents[0]?.workFactor).toBeGreaterThan(
    0,
  );
});

it("rolls a work injury on a seeded engineer hour without drawing from hazard randomness", () => {
  const doc = JSON.parse(crewJobsSave()) as { state: CampaignState };
  if (!doc.state.crew) throw Error("Missing Crew");
  function hour(seed: number) {
    if (!doc.state.crew) throw Error("Missing Crew");
    doc.state.crew.careSeed = seed;
    const game = load(JSON.stringify(doc));
    game.setCrewJob("engineer", 1, 1);
    game.advance(59);
    expect(game.snapshot().crew.care.patients).toHaveLength(0);
    const next = load(game.save());
    next.advance(1);
    return next;
  }
  const hurt = hour(196);
  const safe = hour(195);
  expect(hurt.snapshot().crew.care.patients).toMatchObject([
    { id: "engineer-0", cause: "work injury" },
  ]);
  expect(safe.snapshot().crew.care.patients).toHaveLength(0);
  const random = (text: string) =>
    (JSON.parse(text) as { random: unknown }).random;
  expect(random(hurt.save())).toEqual(random(safe.save()));
});

it("counts only supplied powered beds, rounding the target up after 48", () => {
  const { state } = JSON.parse(ready) as { state: CampaignState };
  const crew = state.crew,
    home = state.structures.find((s) => s.vault),
    ward = state.structures.find((s) => s.structureTypeId === "infirmary"),
    stock = state.stockpile.components.find(
      (c) => c.componentId === "medical-kit",
    );
  if (!crew || !home?.vault || !ward || !stock)
    throw Error("Missing infirmary or home");
  const second = {
    ...home,
    id: "vault2",
    vault: { ...home.vault, occupiedBerths: 24 },
  };
  home.vault.occupiedBerths = 24;
  state.structures.push(second, { ...ward, id: "ward2" });
  for (let n = 2; n < 48; n++) {
    crew.residents.push({
      ...candidate("medic", n - 1),
      vaultId: n < 24 ? home.id : second.id,
      berth: 1 + (n % 24),
      arrivedAtMinute: state.elapsedMinutes - 1,
    });
  }
  crew.generations[5] = 48;
  function cover() {
    const game = load(
      JSON.stringify({ ...(JSON.parse(ready) as object), state }),
    );
    game.setCrewJob("medic", 2, 1);
    return game.snapshot().crew.care;
  }
  stock.count = 3;
  expect(cover()).toMatchObject({
    requiredBeds: 4,
    staffedBeds: 3,
    covered: false,
  });
  stock.count = 4;
  expect(cover()).toMatchObject({
    requiredBeds: 4,
    staffedBeds: 4,
    covered: true,
  });
  ward.powered = false;
  expect(cover()).toMatchObject({ staffedBeds: 2, covered: false });
  ward.powered = true;
  state.structures.push({
    ...home,
    id: "vault3",
    vault: { ...home.vault, occupiedBerths: 1 },
  });
  crew.residents.push({
    ...candidate("medic", 47),
    vaultId: "vault3",
    berth: 1,
    arrivedAtMinute: state.elapsedMinutes - 1,
  });
  expect(cover()).toMatchObject({
    requiredBeds: 5,
    staffedBeds: 4,
    covered: false,
  });
});

it("waits for a severe deficit to clear without a second admission", () => {
  const doc = JSON.parse(ready) as { state: CampaignState };
  const p = doc.state.crew?.residents[0];
  if (!p?.exposure) throw Error("Missing scientist");
  p.exposure.waterDebt = 1740;
  const game = load(JSON.stringify(doc));
  game.setCrewJob("medic", 1, 1);
  expect(game.snapshot().crew.care.patients[0]?.minutes).toBe(301);
  game.advance(300);
  expect(game.snapshot().crew.care.patients[0]?.minutes).toBe(1);
  game.advance(1);
  expect(game.snapshot().crew.care).toMatchObject({
    supplies: 1,
    patients: [],
  });
});
it("loads Act 5 records without care or kits, with no credited cover", () => {
  const doc = JSON.parse(ready) as { state: CampaignState };
  const crew = doc.state.crew;
  if (!crew) throw Error("Missing Crew");
  delete crew.careSeed;
  for (const p of crew.residents) {
    delete p.treatment;
    delete p.exposure;
  }
  doc.state.stockpile.components = doc.state.stockpile.components.filter(
    (c) => c.componentId !== "medical-kit",
  );
  doc.state.structures = doc.state.structures.filter(
    (s) => s.structureTypeId !== "infirmary",
  );
  const loaded = load(JSON.stringify(doc));
  expect(loaded.snapshot().crew.care).toMatchObject({
    supplies: 0,
    patients: [],
    availableBeds: 0,
  });
});
