import { expect, it, beforeAll } from "vitest";
import { loadCampaign } from "../src/simulation";
import { crewLaunchSave } from "./try-scenarios/campaign";

let ready: string;
beforeAll(() => {
  ready = crewLaunchSave();
});
const day = 1440;
function required<T>(item: T | undefined): T {
  if (!item) throw Error("Expected item in Crew scenario");
  return item;
}
function load(text: string) {
  const loaded = loadCampaign(text);
  if (!loaded.ok) throw Error(loaded.message);
  return loaded.campaign;
}

it("reserves a named berth against the same limits as cargo and releases it on removal", () => {
  const game = load(ready);
  const { crew, structures } = game.snapshot();
  const vault = required(structures.find((s) => s.vault));
  expect(crew.candidates.map((c) => c.specialism)).toEqual([
    "scientist",
    "engineer",
    "botanist",
    "technician",
    "geologist",
    "medic",
  ]);
  const recruit = required(crew.candidates[0]);
  expect(game.bookCrew(recruit.id, vault.id)).toEqual({ ok: true });
  expect(game.bookCrew(recruit.id, vault.id).ok).toBe(false);
  expect(game.dismantleStructure(vault.id).ok).toBe(false);
  expect(game.setLaunchManifest([{ itemId: "food", count: 60 }]).ok).toBe(
    false,
  );
  expect(game.snapshot().launchManifest).toMatchObject({
    payloadMassKilograms: 150,
    costMillionDollars: 170,
  });
  expect(game.cancelCrew(recruit.id)).toEqual({ ok: true });
  expect(game.snapshot().launchManifest.costMillionDollars).toBe(0);
  expect(game.dismantleStructure(vault.id).ok).toBe(true);
});

it("locks one fee at Earth, lands the starter team with food and accepts a second flight", () => {
  const game = load(ready);
  const vaultId = required(game.snapshot().structures.find((s) => s.vault)).id;
  expect(game.sendLander().ok).toBe(true);
  game.advance(7 * day - 1);
  expect(game.suggestCrew(vaultId)).toEqual({ ok: true });
  const before = game.snapshot();
  expect(before.launchManifest).toMatchObject({
    payloadMassKilograms: 696,
    costMillionDollars: 242,
  });
  expect(
    game.bookCrew(required(before.crew.candidates[0]).id, vaultId).ok,
  ).toBe(false);
  expect(load(game.save()).snapshot().crew).toEqual(before.crew);
  game.advance(1);
  const airborne = load(game.save());
  expect(airborne.snapshot().fundingMillionDollars).toBe(
    before.fundingMillionDollars - 242,
  );
  expect(airborne.cancelCrew(required(before.crew.bookings[0]).id).ok).toBe(
    false,
  );
  expect(airborne.snapshot().crew.candidates).toHaveLength(6);
  airborne.advance(3 * day);
  const landed = airborne.snapshot();
  expect(landed.food.kilograms).toBe(96);
  expect(landed.crew.residents.map((p) => p.berth)).toEqual([1, 2, 3, 4]);
  expect(landed.structures.find((s) => s.id === vaultId)?.vault).toMatchObject({
    occupiedBerths: 4,
    bookedBerths: 0,
  });
  const next = load(airborne.save());
  next.advance(day);
  const consumed = next.snapshot();
  expect(consumed.food.kilograms).toBeCloseTo(92.8);
  expect(
    consumed.lifeSupport.map(
      (s, i) => required(landed.lifeSupport[i]).kilograms - s.kilograms,
    ),
  ).toEqual([expect.closeTo(4.2), expect.closeTo(17.5)]);
  const doc = JSON.parse(airborne.save()) as {
    state: { lifeSupport: { kilograms: number }[] };
  };
  for (const stock of doc.state.lifeSupport) stock.kilograms = 10;
  const low = load(JSON.stringify(doc));
  low.advance(day);
  const after = low.snapshot();
  expect(after.lifeSupport.map((s) => s.kilograms)).toEqual([
    expect.closeTo(9.16),
    expect.closeTo(6.5),
  ]);
  const local = after.structures.find((s) => s.id === vaultId)?.vault;
  expect(local?.oxygenKilograms).toBeCloseTo(596.64);
  expect(local?.waterKilograms).toBeCloseTo(2486);
  expect(
    airborne.bookCrew(required(landed.crew.candidates[0]).id, vaultId),
  ).toEqual({
    ok: true,
  });
  expect(airborne.sendLander().ok).toBe(true);
  airborne.advance(10 * day);
  expect(
    load(airborne.save())
      .snapshot()
      .crew.residents.map((p) => p.berth),
  ).toEqual([1, 2, 3, 4, 5]);
  expect(airborne.snapshot().fundingMillionDollars).toBe(
    before.fundingMillionDollars - 412,
  );
});

it("releases a damaged destination at departure, keeping the rest of the order", () => {
  const game = load(ready);
  const vaultId = required(game.snapshot().structures.find((s) => s.vault)).id;
  expect(game.suggestCrew(vaultId).ok).toBe(true);
  expect(game.sendLander().ok).toBe(true);
  game.advance(7 * day - 1);
  const doc = JSON.parse(game.save()) as {
    state: {
      structures: { id: string; conditionPercent: number }[];
      crew: { bookings: { berth: number }[] };
    };
  };
  const second = required(doc.state.crew.bookings[1]);
  second.berth = 1;
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
  second.berth = 2;
  required(
    doc.state.structures.find((s) => s.id === vaultId),
  ).conditionPercent = 0;
  const damaged = load(JSON.stringify(doc));
  const events = damaged.advance(1);
  expect(
    events.some(
      (e) =>
        e.kind === "crew-travel" &&
        e.message.includes("Nia Okafor") &&
        e.message.includes("Broken"),
    ),
  ).toBe(true);
  const after = load(damaged.save()).snapshot();
  expect(after.crew.bookings).toHaveLength(0);
  expect(after.launchManifest).toMatchObject({
    payloadMassKilograms: 96,
    costMillionDollars: 162,
    locked: true,
  });
  expect(
    after.structures.find((s) => s.id === vaultId)?.vault?.bookedBerths,
  ).toBe(0);
});

it("keeps only the affordable seats if funds fall during turnaround", () => {
  const game = load(ready);
  const vaultId = required(game.snapshot().structures.find((s) => s.vault)).id;
  expect(game.suggestCrew(vaultId).ok).toBe(true);
  expect(game.sendLander().ok).toBe(true);
  game.advance(7 * day - 1);
  const doc = JSON.parse(game.save()) as {
    state: { fundingMillionDollars: number };
  };
  doc.state.fundingMillionDollars = 182;
  const reduced = load(JSON.stringify(doc));
  reduced.advance(1);
  expect(reduced.snapshot().fundingMillionDollars).toBe(0);
  expect(reduced.snapshot().crew.bookings.map((p) => p.name)).toEqual([
    "Nia Okafor",
  ]);
});
