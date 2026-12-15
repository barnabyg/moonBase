import { beforeAll, expect, it } from "vitest";
import { loadCampaign } from "../src/simulation";
import {
  failedVaultSave,
  failedArrivalSave,
  crewLaunchSave,
} from "./try-scenarios/campaign";
import { changed } from "./worn";

it("moves residents from failed vaults once with their deficits and original arrival", () => {
  const game = load(failedVaultSave());
  const nia = game.snapshot().crew.residents[0];
  if (!nia) throw Error("Missing resident");
  expect(game.relocateCrew(nia.id, home)).toEqual({ ok: true });
  expect(game.relocateCrew(nia.id, home).ok).toBe(false);
  const after = load(game.save());
  const snap = after.snapshot();
  expect(snap.crew.residents[0]).toMatchObject({
    vaultId: home,
    berth: 1,
    exposure: nia.exposure,
    arrivedAtMinute: nia.arrivedAtMinute,
  });
  expect(
    snap.structures.filter((s) => s.vault).map((s) => s.vault?.occupiedBerths),
  ).toEqual([4, 0]);
  expect(
    snap.crew.forecast?.current.networks.flatMap((n) => n.vaultIds),
  ).toEqual([home]);
  after.advance(1);
  expect(after.snapshot().crew.residents[0]?.exposure?.airUsed).toBeCloseTo(29);
}, 60000);
let arrival: string;
let home: string;
function load(save = arrival) {
  const result = loadCampaign(save);
  if (!result.ok) throw Error(result.message);
  return result.campaign;
}
beforeAll(() => {
  arrival = failedArrivalSave();
  home =
    load()
      .snapshot()
      .structures.find((s) => s.vault)?.id ?? "";
});
it("counts down transit supplies through reload and records the unrescued once at the deadline", () => {
  const game = load();
  const start = game.snapshot().clock.elapsedMinutes;
  expect(game.snapshot().crew.stranded).toHaveLength(4);
  expect(game.snapshot().crew.stranded[0]).toMatchObject({
    deadlineMinute: start + 4320,
    remainingMinutes: 4320,
  });
  game.advance(4319);
  const last = load(game.save());
  expect(last.snapshot().crew.stranded[0]?.remainingMinutes).toBe(1);
  last.advanceToNextEvent();
  const after = load(last.save());
  after.advance(1);
  expect(after.snapshot().crew.stranded).toHaveLength(0);
  expect(after.snapshot().crew.casualties).toHaveLength(4);
  expect(after.snapshot().crew.casualties[0]).toMatchObject({
    atMinute: start + 4320,
    cause: "exhausted transit supplies",
  });
});
it("reserves only real lift, then flies two and keeps two on the original clock after explicit partial evacuation", () => {
  const game = changed(load(), (state) => {
    for (const line of state.bulkResources)
      if (line.resourceId === "propellant") line.kilograms = 200;
  });
  expect(game.snapshot().exports.passengerKilograms).toBe(200);
  expect(game.snapshot().exports.propellantToBurnKilograms).toBe(200);
  expect(game.sendLander()).toMatchObject({
    ok: false,
    reason: "partial-evacuation",
  });
  expect(game.sendLander(true)).toEqual({ ok: true });
  const sent = load(game.save());
  sent.advance(1);
  const flight = load(sent.save());
  const snap = flight.snapshot();
  expect(snap.crew.returning.map((p) => p.id)).toEqual([
    "scientist-0",
    "engineer-0",
  ]);
  expect(snap.crew.stranded.map((p) => p.remainingMinutes)).toEqual([
    4319, 4319,
  ]);
  expect(
    snap.bulkResources.find((r) => r.resourceId === "propellant")?.kilograms,
  ).toBe(0);
  expect(snap.exports.passengerKilograms).toBe(200);
  flight.advance(4319);
  const earth = load(flight.save()).snapshot().crew;
  expect(earth.casualties).toHaveLength(2);
  expect(earth.candidates.filter((p) => p.id === "scientist-0")).toHaveLength(
    1,
  );
});
it("refuses a broken destination, then relocates passengers after repair without a second charge", () => {
  const game = load();
  const first = "scientist-0";
  const refused = game.relocateCrew(first, home);
  expect(!refused.ok && refused.message).toContain("Repair");
  game.advance(1440);
  const repaired = load(game.save());
  const before = repaired.snapshot();
  expect(repaired.relocateCrew(first, home)).toEqual({ ok: true });
  expect(repaired.relocateCrew(first, home).ok).toBe(false);
  expect(repaired.setCrewReturn(first, true).ok).toBe(false);
  const snap = load(repaired.save()).snapshot();
  expect(snap.crew.stranded).toHaveLength(3);
  expect(snap.crew.residents).toHaveLength(1);
  expect(
    repaired.snapshot().crew.residents[0]?.history?.map((e) => e.event),
  ).toEqual(["Stranded at landing", "Arrived at berth 1"]);
  expect(snap.fundingMillionDollars).toBe(before.fundingMillionDollars);
});

it("starts an older stranded save's clock once and refuses a future start", () => {
  const old = JSON.parse(arrival) as {
    state: { crew: { strandedAtMinute?: number } };
  };
  delete old.state.crew.strandedAtMinute;
  const game = load(JSON.stringify(old));
  game.advance(60);
  expect(load(game.save()).snapshot().crew.stranded[0]?.remainingMinutes).toBe(
    4260,
  );
  old.state.crew.strandedAtMinute = game.snapshot().clock.elapsedMinutes;
  expect(loadCampaign(JSON.stringify(old)).ok).toBe(false);
});

it("keeps working reservations before rerouting a failed reservation into the next safe berth", () => {
  const game = load(crewLaunchSave());
  expect(game.suggestCrew(home).ok).toBe(true);
  expect(game.sendLander().ok).toBe(true);
  game.advance(14399);
  const doc = JSON.parse(game.save()) as {
    state: {
      structures: {
        id: string;
        conditionPercent: number;
        vault?: { bookedBerths: number };
        position: { x: number; y: number };
      }[];
      crew: { bookings: { vaultId: string }[] };
    };
  };
  const vault = doc.state.structures.find((s) => s.id === home);
  const booking = doc.state.crew.bookings[0];
  if (!vault?.vault || !booking) throw Error("Missing booked vault");
  // A second vault holds the first passenger's reservation, but breaks in flight.
  booking.vaultId = "broken";
  vault.vault.bookedBerths--;
  doc.state.structures.push({
    ...vault,
    id: "broken",
    position: { x: 80, y: 80 },
    conditionPercent: 0,
    vault: { ...vault.vault, bookedBerths: 1 },
  });
  const inbound = load(JSON.stringify(doc));
  const events = inbound.advance(1);
  expect(
    events.some(
      (e) => e.kind === "crew-travel" && e.message.includes("Nia Okafor moved"),
    ),
  ).toBe(true);
  const crew = load(inbound.save()).snapshot().crew;
  expect(crew.stranded).toHaveLength(0);
  expect(crew.residents.map((p) => p.berth)).toEqual([2, 3, 4, 1]);
});
