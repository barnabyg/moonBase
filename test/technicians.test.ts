import { expect, it, beforeAll } from "vitest";
import { loadCampaign } from "../src/simulation";
import { crewResidentSave } from "./try-scenarios/campaign";
import { coated, worn } from "./worn";

let residents: string;
beforeAll(() => {
  residents = crewResidentSave();
});

function load(save: string) {
  const result = loadCampaign(save);
  if (!result.ok) throw Error(result.message);
  return result.campaign;
}

it("a technician diagnoses a fault then assists a Robot already on site", () => {
  const base = load(residents);
  const site = base
    .snapshot()
    .structures.find((s) => s.structureTypeId === "solar-array");
  if (!site) throw Error("No array");
  const game = worn(base, site.id, 60, 10);
  game.advance(1);
  expect(game.setCrewJob("technician", 1, 1)).toEqual({ ok: true });
  expect(game.setCrewJob("technician", 2, 1).ok).toBe(false);
  expect(game.reserveCrew("technician-0", "maintenance").ok).toBe(true);
  const control = load(game.save());
  control.setCrewJob("technician", 0, 1);
  for (
    let m = 0;
    !game.snapshot().robots.some((r) => r.activity.kind === "maintaining");
    m++
  ) {
    if (m > 1000) throw Error("Robot never arrived");
    game.advance(1);
    control.advance(1);
  }
  const worker = () =>
    game.snapshot().crew.residents.find((p) => p.specialism === "technician");
  expect(worker()?.minutesToday).toBe(1);
  expect(game.snapshot().stockpile).toEqual(control.snapshot().stockpile);
  game.advance(9);
  control.advance(9);
  expect(game.snapshot().maintenance).toEqual(control.snapshot().maintenance);
  const saved = load(game.save());
  expect(saved.snapshot().crew.technician).toMatchObject({
    phase: "Assisted repair",
    solo: 110,
    staffed: 55,
    estimate: 55,
  });
  const vault = saved.snapshot().structures.find((s) => s.vault);
  if (!vault) throw Error("No vault");
  const broken = worn(saved, vault.id, 0);
  broken.advance(5);
  expect(
    broken.snapshot().crew.residents.find((p) => p.specialism === "technician")
      ?.work?.productiveMinutes,
  ).toBe(10);
  game.advance(10);
  expect(game.setCrewJob("technician", 0, 1).ok).toBe(true);
  expect(game.snapshot().crew.technician).toMatchObject({
    solo: 90,
    staffed: 45,
    estimate: 90,
  });
  expect(game.advance(89).some((e) => e.kind === "maintenance-completed")).toBe(
    false,
  );
  expect(game.advance(1)).toContainEqual(
    expect.objectContaining({ kind: "maintenance-completed", assisted: true }),
  );
  expect(worker()?.work?.productiveMinutes).toBe(20);
  expect(
    saved.advance(54).some((e) => e.kind === "maintenance-completed"),
  ).toBe(false);
  expect(saved.advance(1)).toContainEqual(
    expect.objectContaining({ kind: "maintenance-completed", assisted: true }),
  );
  expect(
    control.advance(109).some((e) => e.kind === "maintenance-completed"),
  ).toBe(false);
  expect(control.advance(1)).toContainEqual(
    expect.objectContaining({ kind: "maintenance-completed" }),
  );
});

it("does not diagnose or bypass missing parts", () => {
  const base = load(residents);
  const array = base
    .snapshot()
    .structures.find((s) => s.structureTypeId === "solar-array");
  if (!array) throw Error("No array");
  const game = worn(base, array.id, 60, 0);
  game.advance(1);
  expect(game.setCrewJob("technician", 1, 1).ok).toBe(true);
  game.advance(150);
  expect(
    game
      .snapshot()
      .maintenance.find(
        (m) =>
          m.target.kind === "structure" && m.target.structureId === array.id,
      )?.waiting,
  ).toMatchObject({ reason: "missing-spare-components" });
  expect(
    game.snapshot().crew.residents.find((p) => p.specialism === "technician")
      ?.minutesToday,
  ).toBe(0);
});

it("helps with preventive cleaning without diagnosing a fault or consuming parts", () => {
  const base = load(residents);
  const array = base
    .snapshot()
    .structures.find((s) => s.structureTypeId === "solar-array");
  if (!array) throw Error("No array");
  const game = coated(base, array.id, 40);
  for (
    let m = 0;
    !game.snapshot().robots.some((r) => r.activity.kind === "cleaning");
    m++
  ) {
    if (m > 1000) throw Error("No cleaning");
    game.advance(1);
  }
  game.setHalfRations(true);
  expect(game.setCrewJob("technician", 1, 1).ok).toBe(true);
  expect(game.snapshot().crew.technician).toMatchObject({
    phase: "Preventive cleaning",
    solo: 59,
    staffed: 34,
  });
  expect(game.advance(33).some((e) => e.kind === "maintenance-completed")).toBe(
    false,
  );
  expect(game.advance(1)).toContainEqual(
    expect.objectContaining({
      kind: "maintenance-completed",
      spareComponents: 0,
      cleaned: true,
      assisted: true,
    }),
  );
});
