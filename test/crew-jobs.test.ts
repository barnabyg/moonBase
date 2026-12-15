import { expect, it, beforeAll } from "vitest";
import { loadCampaign } from "../src/simulation";
import { crewJobsSave } from "./try-scenarios/campaign";
let ready: string;
it("assigns a named engineer in one action and preserves the choice through reload", () => {
  const game = load();
  const site = game.snapshot().crew.jobs[0];
  if (!site) throw Error("Missing Plant");
  game.setCrewJob(site.id, 0, 3);
  expect(game.reserveCrew("engineer-0", site.id)).toEqual({ ok: true });
  const saved = loadCampaign(game.save());
  if (!saved.ok) throw Error(saved.message);
  const { jobs, departments } = saved.campaign.snapshot().crew;
  expect(departments.find((d) => d.id === "engineer")?.target).toBe(1);
  expect(jobs.find((j) => j.id === site.id)).toMatchObject({
    target: 1,
    priority: 3,
    workers: ["engineer-0"],
  });
});
it("rejects incompatible and overbooked reservations but accepts a blocked workplace", () => {
  const game = load();
  const site = game.snapshot().crew.jobs[0];
  if (!site) throw Error("Missing Plant");
  game.switchPlant(site.id, "off");
  expect(game.reserveCrew("engineer-0", site.id).ok).toBe(true);
  const doc = JSON.parse(game.save()) as {
    state: import("../src/simulation/campaign").CampaignState;
  };
  const crew = doc.state.crew;
  const worker = crew?.residents.find((p) => p.specialism === "engineer");
  if (!worker || !crew) throw Error("No engineer");
  const valid = () => loadCampaign(JSON.stringify(doc)).ok;
  expect(valid()).toBe(true);
  worker.reservation = "maintenance";
  expect(valid()).toBe(false);
  worker.reservation = worker.vaultId;
  expect(valid()).toBe(false);
  worker.reservation = site.id;
  const other = crew.residents.find((p) => p.specialism === "technician");
  if (!other) throw Error("Missing technician");
  other.reservation = site.id;
  expect(valid()).toBe(false);
  other.reservation = "maintenance";
  expect(valid()).toBe(true);
  const next = load(JSON.stringify(doc));
  expect(next.bookCrew("technician-1", worker.vaultId).ok).toBe(true);
  next.acceptCrewRisk();
  expect(next.sendLander().ok).toBe(true);
  next.advance(14400);
  doc.state = (JSON.parse(next.save()) as typeof doc).state;
  const second = doc.state.crew?.residents.find((p) => p.id === "technician-1");
  if (!second) throw Error("Missing second technician");
  expect(valid()).toBe(true);
  second.reservation = "maintenance";
  expect(valid()).toBe(false);
});
beforeAll(() => {
  ready = crewJobsSave();
});
function load(save = ready) {
  const result = loadCampaign(save);
  if (!result.ok) throw Error(result.message);
  return result.campaign;
}
it("returns a reserved worker with their productive hours and leaves the workplace open", () => {
  const game = load();
  const [job] = game.snapshot().crew.jobs;
  if (!job) throw Error("Expected job");
  game.setCrewJob("engineer", 1, 1);
  game.setCrewJob(job.id, 1, 1);
  expect(game.reserveCrew("engineer-0", job.id).ok).toBe(true);
  game.advance(30);
  expect(game.setCrewReturn("engineer-0", true).ok).toBe(true);
  expect(game.sendLander().ok).toBe(true);
  game.advance(1);
  const flight = load(game.save());
  expect(flight.snapshot().crew.jobs.flatMap((j) => j.workers)).not.toContain(
    "engineer-0",
  );
  const [worker] = flight.snapshot().crew.returning;
  expect(worker?.work?.productiveMinutes).toBe(30);
  expect(worker).not.toHaveProperty("reservation");
});
it("an engineer tends just the highest priority Plant, then rests after 8 hours", () => {
  const game = load();
  expect(game.setCrewJob("engineer", 1, 1).ok).toBe(true);
  const [a, b] = game.snapshot().crew.jobs;
  if (!a || !b) throw Error("Expected two jobs");
  expect(game.setCrewJob(a.id, 1, 1).ok).toBe(true);
  expect(game.setCrewJob(b.id, 1, 2).ok).toBe(true);
  expect(game.snapshot().crew.jobs.map((j) => j.workers)).toEqual([
    [],
    ["engineer-0"],
  ]);
  game.advance(480);
  const engineer = game
    .snapshot()
    .crew.residents.find((p) => p.specialism === "engineer");
  expect(engineer?.work?.productiveMinutes).toBe(480);
  expect(engineer?.experienceDays).toBe(1);
  expect(engineer?.workFactor).toBeCloseTo(1.01);
  expect(engineer?.history).toContainEqual(
    expect.objectContaining({ event: "Completed first shift" }),
  );
  game.advance(30);
  expect(
    game.snapshot().crew.residents.find((p) => p.specialism === "engineer")
      ?.work?.productiveMinutes,
  ).toBe(480);
  const persisted = load(game.save());
  persisted.advance(1440 - (persisted.snapshot().clock.elapsedMinutes % 1440));
  expect(
    persisted.snapshot().crew.residents.find((p) => p.specialism === "engineer")
      ?.minutesToday,
  ).toBe(0);
  persisted.advance(1);
  expect(
    persisted.snapshot().crew.residents.find((p) => p.specialism === "engineer")
      ?.minutesToday,
  ).toBe(1);
});
it("keeps earned yield and reservations through interruptions without consuming extra inputs", () => {
  const game = load(),
    control = load();
  expect(game.setCrewJob("engineer", 1, 1).ok).toBe(true);
  const [a, b] = game.snapshot().crew.jobs;
  if (!a || !b) throw Error("Expected two jobs");
  expect(game.setCrewJob(a.id, 2, 1).ok).toBe(false);
  game.setCrewJob(a.id, 1, 1);
  game.setCrewJob(b.id, 1, 2);
  expect(game.reserveCrew("scientist-0", a.id).ok).toBe(false);
  expect(game.reserveCrew("engineer-0", a.id).ok).toBe(true);
  expect(game.snapshot().crew.jobs.map((j) => j.workers)).toEqual([
    ["engineer-0"],
    [],
  ]);
  game.advance(30);
  const saved = load(game.save());
  expect(saved.snapshot().crew).toEqual(game.snapshot().crew);
  saved.setCrewJob(a.id, 0, 1);
  saved.advance(90);
  control.advance(120);
  const kg = (game: ReturnType<typeof load>, resource: string) =>
    game.snapshot().bulkResources.find((s) => s.resourceId === resource)
      ?.kilograms ?? 0;
  expect(kg(saved, "metals") - kg(control, "metals")).toBeCloseTo(0.004, 3);
  expect(kg(saved, "regolith")).toBe(kg(control, "regolith"));
  expect(saved.reserveCrew("engineer-0", undefined).ok).toBe(true);
  expect(saved.snapshot().crew.jobs.map((j) => j.workers)).toEqual([
    [],
    ["engineer-0"],
  ]);
  saved.advance(460);
  expect(
    saved.snapshot().crew.residents.find((p) => p.specialism === "engineer")
      ?.work?.productiveMinutes,
  ).toBe(480);
});
it("rejects corrupt shift counters instead of resetting a worker's allowance", () => {
  const game = load();
  game.setCrewJob("engineer", 1, 1);
  game.advance(1);
  const save = game
    .save()
    .replace(/"productiveMinutes":\s*1\b/, '"productiveMinutes": 99999999');
  expect(loadCampaign(save).ok).toBe(false);
});
it("provides automatic cover without counting someone as both available and working", () => {
  const game = load();
  game.setCrewJob("engineer", 2, 1);
  const [a, b] = game.snapshot().crew.jobs;
  if (!a || !b) throw Error("Expected two jobs");
  expect(game.snapshot().crew.jobs.map((j) => j.workers)).toEqual([
    ["engineer-0"],
    [],
  ]);
  expect(
    game.snapshot().crew.residents.find((p) => p.id === "engineer-0")
      ?.availability,
  ).toBe("working");
  game.switchPlant(a.id, "off");
  game.advance(65);
  expect(game.snapshot().crew.jobs.map((j) => j.workers)).toEqual([
    [],
    ["engineer-0"],
  ]);
  game.switchPlant(b.id, "off");
  game.advance(65);
  const before = game.snapshot().crew.residents;
  game.advance(60);
  expect(game.snapshot().crew.residents.map((p) => p.work)).toEqual(
    before.map((p) => p.work),
  );
});

it("half rations reduce only the engineer bonus to 75% of its full value", () => {
  const gain = (ration: boolean, staffed: boolean) => {
    const game = load();
    game.setHalfRations(ration);
    if (staffed) game.setCrewJob("engineer", 1, 1);
    game.advance(120);
    return (
      game.snapshot().bulkResources.find((r) => r.resourceId === "metals")
        ?.kilograms ?? 0
    );
  };
  const automated = gain(false, false);
  const bonus = gain(false, true) - automated;
  expect(bonus).toBeGreaterThan(0);
  expect(gain(true, true) - automated).toBeCloseTo(0.75 * bonus, 6);
});
