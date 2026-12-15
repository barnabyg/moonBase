import { expect, it, beforeAll } from "vitest";
import { loadCampaign } from "../src/simulation";
import { crewJobsSave } from "./try-scenarios/campaign";
let ready: string;
beforeAll(() => {
  ready = crewJobsSave();
});
function load(save: string) {
  const r = loadCampaign(save);
  if (!r.ok) throw Error(r.message);
  return r.campaign;
}
function storm(dose: number) {
  const doc = JSON.parse(ready) as {
    state: {
      elapsedMinutes: number;
      solarParticleEvent: object;
      crew: { residents: { doseMillisieverts: number }[] };
    };
  };
  const now = doc.state.elapsedMinutes;
  doc.state.solarParticleEvent = {
    warnsAtMinute: now,
    startsAtMinute: now + 1,
    endsAtMinute: now + 2,
  };
  for (const p of doc.state.crew.residents) p.doseMillisieverts = dose;
  return JSON.stringify(doc);
}
it("applies the known storm only during its active minute and retains every death", () => {
  const game = load(storm(600 - (12 * 0.015) / 1440));
  const now = game.snapshot().clock.elapsedMinutes;
  expect(game.snapshot().crew.residents[0]?.radiation).toMatchObject({
    limitAtMinute: now + 3,
    lastSafeReturnAtMinute: now + 2,
  });
  const warnings = game
    .advance(2)
    .flatMap((e) => (e.kind === "crew-danger" ? [e.message] : []));
  expect(warnings).toHaveLength(1);
  expect(warnings[0]).toContain("Nia Okafor, Esteban Reyes");
  const saved = load(game.save());
  expect(saved.snapshot().crew.residents).toHaveLength(4);
  saved.advance(1);
  expect(saved.snapshot().crew.residents).toHaveLength(0);
  expect(load(saved.save()).snapshot().crew.casualties).toHaveLength(4);
  expect(saved.snapshot().ended).toBeUndefined();
});
it("shields an engineer on shift, then removes them at 540 mSv and refuses rehiring", () => {
  const game = load(storm(540 - 1.5 / 1440));
  game.setCrewJob("engineer", 1, 1);
  game.advance(1);
  const worker = game
    .snapshot()
    .crew.residents.find((p) => p.specialism === "engineer");
  if (!worker) throw Error("missing worker");
  expect(worker.workFactor).toBe(0);
  expect(game.reserveCrew(worker.id, game.snapshot().crew.jobs[0]?.id).ok).toBe(
    false,
  );
  expect(worker.doseMillisieverts).toBeCloseTo(540, 7);
  expect(worker.radiation.shielding).toBe("Buried vault");
  expect(game.setCrewReturn(worker.id, true).ok).toBe(true);
  expect(game.sendLander().ok).toBe(true);
  game.advance(3 * 1440);
  const refused = load(game.save()).bookCrew(worker.id, worker.vaultId);
  expect(!refused.ok && refused.message).toContain("Retired");
});
it("refuses a living dose at the limit and applies the rate cap before rationing", () => {
  expect(loadCampaign(storm(600)).ok).toBe(false);
  const game = load(
    ready.replace(/"experienceDays":\s*0/g, '"experienceDays": 21'),
  );
  game.setHalfRations(true);
  expect(game.snapshot().crew.residents[0]?.workFactor).toBeCloseTo(0.9);
});

it("accepts a save made before dose and history were recorded", () => {
  const doc = JSON.parse(ready) as {
    state: {
      crew: { residents: { history?: unknown; doseMillisieverts?: number }[] };
    };
  };
  for (const p of doc.state.crew.residents) {
    delete p.history;
    delete p.doseMillisieverts;
  }
  const loaded = load(JSON.stringify(doc));
  const p = loaded.snapshot().crew.residents[0];
  expect(p?.history?.[0]?.atMinute).toBe(p?.arrivedAtMinute);
  loaded.advance(1);
  expect(loaded.snapshot().crew.residents[0]?.doseMillisieverts).toBeCloseTo(
    0.015 / 1440,
    8,
  );
});
it("protects a passenger on the last safe departure", () => {
  const game = load(storm(600 - (12 * 0.015) / 1440));
  game.advance(2);
  expect(game.setCrewReturn("engineer-0", true).ok).toBe(true);
  expect(game.sendLander().ok).toBe(true);
  game.advance(1);
  const crew = load(game.save()).snapshot().crew;
  expect(crew.returning[0]?.id).toBe("engineer-0");
  expect(crew.casualties).toHaveLength(3);
});
