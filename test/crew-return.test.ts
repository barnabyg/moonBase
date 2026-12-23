import { expect, it, beforeAll } from "vitest";
import { loadCampaign } from "../src/simulation";
import { crewResidentSave } from "./try-scenarios/campaign";
import { saveWith, stockOf } from "./try-scenarios/save-editing";
import { changed } from "./worn";

let ready: string;
beforeAll(() => {
  ready = crewResidentSave();
});
function load(text = ready) {
  const loaded = loadCampaign(text);
  if (!loaded.ok) throw Error(loaded.message);
  return loaded.campaign;
}
const day = 1440;
it("refuses duplicated, unknown and already airborne return selections", () => {
  const doc = JSON.parse(ready) as { state: { crew: { returnIds: string[] } } };
  for (const ids of [["scientist-0", "scientist-0"], ["scientist-3"]]) {
    doc.state.crew.returnIds = ids;
    expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
  }
  const game = load();
  expect(game.sendLander().ok).toBe(true);
  game.advance(1);
  const flight = JSON.parse(game.save()) as typeof doc;
  flight.state.crew.returnIds = ["scientist-0"];
  expect(loadCampaign(JSON.stringify(flight)).ok).toBe(false);
});
it("previews the displaced sale and Launch shortfall without silently changing Exports", () => {
  const game = changed(load(), (state) => {
    state.fundingMillionDollars = 100;
    for (const line of state.bulkResources)
      if (line.resourceId === "metals") line.kilograms = 100;
  });
  expect(game.loadExports([{ resourceId: "metals", kilograms: 100 }])).toEqual({
    ok: true,
  });
  expect(game.setLaunchManifest([{ itemId: "food", count: 1 }])).toEqual({
    ok: true,
  });
  expect(game.snapshot().crew.returnPreview).toMatchObject({
    displaced: [{ resourceId: "metals", kilograms: 100 }],
    lostMillionDollars: 100,
    proceedsMillionDollars: 0,
    shortfallMillionDollars: 54,
  });
  expect(game.setCrewReturn("scientist-0", true).ok).toBe(false);
  expect(game.snapshot().exports.massKilograms).toBe(100);
  expect(game.loadExports([]).ok).toBe(true);
  expect(game.setCrewReturn("scientist-0", true).ok).toBe(true);
  expect(game.sendLander()).toMatchObject({
    ok: false,
    reason: "over-funding",
  });
  expect(game.setCrewReturn("scientist-0", false).ok).toBe(true);
  expect(game.loadExports([{ resourceId: "metals", kilograms: 100 }]).ok).toBe(
    true,
  );
});
it("protects the four booked seats against an orbital sale", () => {
  const game = load(
    saveWith(load(), (state) => {
      if (!state.unlockedDesignIds.includes("propellant-production"))
        state.unlockedDesignIds.push("propellant-production");
      stockOf(state, "propellant", 1599);
    }),
  );
  for (const p of game.snapshot().crew.residents)
    expect(game.setCrewReturn(p.id, true).ok).toBe(true);
  expect(game.snapshot().orbitalRefuelling).toMatchObject({
    reservedKilograms: 600,
    shortfallKilograms: 1,
  });
  expect(game.refuelTanker().ok).toBe(false);
  expect(game.snapshot().crew.returnIds).toHaveLength(4);
});

it("holds and burns 600 kg to fly four, rejecting all further cargo", () => {
  const game = changed(load(), (state) => {
    for (const line of state.bulkResources)
      if (line.resourceId === "propellant") line.kilograms = 600;
  });
  for (const p of game.snapshot().crew.residents)
    expect(game.setCrewReturn(p.id, true)).toEqual({ ok: true });
  expect(game.snapshot().exports.propellantToBurnKilograms).toBe(600);
  expect(
    game.loadExports([{ resourceId: "propellant", kilograms: 1 }]),
  ).toMatchObject({ ok: false, reason: "over-return-mass" });
  expect(game.sendLander()).toEqual({ ok: true });
  game.advance(1);
  const flight = load(game.save());
  const snap = flight.snapshot();
  expect(snap.crew.residents).toHaveLength(0);
  expect(snap.crew.returning).toHaveLength(4);
  expect(
    snap.bulkResources.find((r) => r.resourceId === "propellant")?.kilograms,
  ).toBe(0);
  flight.advance(day);
  expect(flight.snapshot().food.kilograms).toBe(snap.food.kilograms);
});
it("returns one person on Earth fuel, releasing the berth only at lift-off and retaining their career through a second flight", () => {
  const doc = JSON.parse(ready) as {
    state: { crew: { residents: { experienceDays: number }[] } };
  };
  for (const p of doc.state.crew.residents) p.experienceDays = 9;
  const game = load(JSON.stringify(doc));
  game.setHalfRations(true);
  game.advance(20);
  const [p] = game.snapshot().crew.residents;
  if (!p) throw Error("Expected resident");
  expect(game.setCrewReturn(p.id, true)).toEqual({ ok: true });
  const refusal = game.setCrewReturn("engineer-0", true);
  expect(!refusal.ok && refusal.message).toContain("propellant");
  expect(game.snapshot().exports.propellantToBurnKilograms).toBe(0);
  expect(game.sendLander()).toEqual({ ok: true });
  const sent = load(game.save());
  expect(sent.snapshot().crew.residents).toHaveLength(4);
  sent.advance(1);
  const flight = load(sent.save());
  expect(
    flight.snapshot().structures.find((s) => s.vault)?.vault?.occupiedBerths,
  ).toBe(3);
  expect(flight.snapshot().crew.returning).toMatchObject([
    { id: p.id, experienceDays: 9, exposure: { foodDebt: 10 } },
  ]);
  expect(flight.bookCrew(p.id, p.vaultId).ok).toBe(false);
  flight.advance(3 * day - 1);
  const earth = load(flight.save());
  expect(earth.bookCrew(p.id, p.vaultId)).toEqual({ ok: true });
  expect(earth.cancelCrew(p.id)).toEqual({ ok: true });
  expect(load(earth.save()).snapshot().crew.candidates).toContainEqual(
    expect.objectContaining({ id: p.id, experienceDays: 9 }),
  );
  expect(earth.bookCrew(p.id, p.vaultId)).toEqual({ ok: true });
  const hired = load(earth.save());
  hired.advance(4 * day);
  const inbound = load(hired.save());
  inbound.advance(3 * day);
  expect(
    load(inbound.save())
      .snapshot()
      .crew.residents.find((person) => person.id === p.id),
  ).toMatchObject({
    name: p.name,
    doseMillisieverts: p.doseMillisieverts,
    history: [
      expect.objectContaining({ event: "Arrived at berth " + String(p.berth) }),
      expect.objectContaining({ event: "Left the Moon" }),
      expect.objectContaining({ event: "Reached Earth" }),
      expect.objectContaining({ event: "Arrived at berth " + String(p.berth) }),
    ],
    experienceDays: 9,
    berth: p.berth,
    exposure: { foodDebt: 10 },
  });
});

it("protects the last 300 kg of cargo and a passenger while spending both surpluses", () => {
  const game = load(
    saveWith(load(), (state) => {
      // Start at an open window, ten days after the Crew flight.
      delete (state as { orbitalRefuelling?: unknown }).orbitalRefuelling;
      for (const id of [
        "parts-machining",
        "propellant-production",
        "survey-expeditions",
      ])
        if (!state.unlockedDesignIds.includes(id))
          state.unlockedDesignIds.push(id);
      state.surveyedLandmarkIds = ["old-landing-site"];
      stockOf(state, "metals", 900);
      stockOf(state, "propellant", 1800);
    }),
  );
  expect(game.setCrewReturn("scientist-0", true)).toEqual({ ok: true });
  const cargo = [{ resourceId: "metals", kilograms: 300 }];
  expect(game.loadExports(cargo)).toEqual({ ok: true });
  expect(game.startExpedition("heritage-monitoring")).toEqual({ ok: true });
  expect(game.refuelTanker().ok).toBe(true);
  const resumed = load(game.save());
  expect(resumed.snapshot().exports).toMatchObject({
    toLoad: cargo,
    passengerKilograms: 100,
    propellantToBurnKilograms: 600,
  });
  expect(resumed.snapshot().orbitalRefuelling?.freeKilograms).toBe(0);
  expect(resumed.refuelTanker().ok).toBe(false);
  expect(resumed.sendLander()).toEqual({ ok: true });
  resumed.advance(1);
  const flight = resumed.snapshot();
  expect(flight.exports.aboard).toEqual(cargo);
  expect(flight.crew.returning.map((p) => p.id)).toEqual(["scientist-0"]);
  for (const id of ["metals", "propellant"])
    expect(
      flight.bulkResources.find((r) => r.resourceId === id)?.kilograms,
    ).toBe(0);
});
