import { beforeAll, expect, it } from "vitest";
import { load, send, site } from "./arrival-trials";
import { staffedLabSave } from "./try-scenarios/campaign";
import { worn } from "./worn";
import type { CampaignState } from "../src/simulation/campaign";
import { loadCampaign } from "../src/simulation";
import { loadSample } from "./sample-saves";

let ready: string;
beforeAll(() => {
  ready = staffedLabSave();
});
it("loads a pre-visit team without reclassifying a resident or booking a return", () => {
  const earlier = loadSample("version-58.moonbase");
  const crew = load(earlier.save()).snapshot().crew;
  expect(crew.residents.some((p) => p.visitor)).toBe(false);
  expect(crew.returnIds).toEqual([]);
});

it("keeps a stranded visitor on a rescue seat, then restores a real return after relocation and medical removal", () => {
  const game = load(ready);
  const home = site(game, "crew-habitat");
  expect(game.hostVisitor(home).ok).toBe(true);
  if (game.snapshot().crew.forecast?.risk) game.acceptCrewRisk();
  expect(game.sendLander()).toEqual({ ok: true });
  game.advance(14399);
  const failed = worn(game, home, 0);
  failed.advance(1);
  const stranded = load(failed.save());
  expect(stranded.snapshot().crew.stranded).toMatchObject([
    { visitor: true, reserved: true },
  ]);
  const repaired = worn(stranded, home, 100);
  expect(repaired.relocateCrew("scientist-1", home)).toEqual({ ok: true });
  const data = JSON.parse(repaired.save()) as { state: CampaignState };
  const guest = data.state.crew?.residents.find((p) => p.visitor);
  if (!guest) throw Error("Missing visitor");
  guest.doseMillisieverts = 541;
  const medical = load(JSON.stringify(data));
  expect(medical.snapshot().crew.returnIds).toEqual(["scientist-1"]);
  expect(medical.reserveCrew(guest.id, site(medical, "staffed-lab")).ok).toBe(
    false,
  );
  expect(medical.sendLander().ok).toBe(true);
  medical.advance(4320);
  expect(medical.snapshot().crew.contractsPaid).toBe(0);
  expect(medical.bookCrew(guest.id, home).ok).toBe(false);
});
it("refuses a second active visitor or a false sponsor on a different specialism", () => {
  const game = load(ready);
  expect(game.hostVisitor(site(game, "crew-habitat")).ok).toBe(true);
  const data = JSON.parse(game.save()) as { state: CampaignState };
  for (const p of data.state.crew?.residents ?? []) {
    p.visitor = true;
    expect(loadCampaign(JSON.stringify(data)).ok).toBe(false);
    delete p.visitor;
  }
  const guest = data.state.crew?.bookings[0];
  if (!guest) throw Error("Missing visitor");
  guest.work = { day: 0, minutes: 480, productiveMinutes: 480 };
  expect(loadCampaign(JSON.stringify(data)).ok).toBe(false);
});
it("warns before missing a return and keeps an overdue visitor in their berth until a real flight", () => {
  const game = load(ready);
  expect(game.hostVisitor(site(game, "crew-habitat")).ok).toBe(true);
  send(game);
  expect(game.setCrewReturn("scientist-1", false).ok).toBe(true);
  const events = game.advance(4321);
  expect(
    events.some(
      (e) => e.kind === "crew-warning" && e.message.includes("visit expires"),
    ),
  ).toBe(true);
  const late = load(game.save());
  expect(late.snapshot().crew.residents.find((p) => p.visitor)?.berth).toBe(5);
  expect(late.setCrewReturn("scientist-1", true)).toEqual({ ok: true });
  expect(late.sendLander()).toEqual({ ok: true });
  late.advance(1);
  expect(late.snapshot().crew.returning).toHaveLength(1);
  expect(late.snapshot().crew.contractsPaid).toBe(0);
});
it("previews the next actual berth, time and shared manifest cost without committing", () => {
  const game = load(ready);
  const home = site(game, "crew-habitat");
  expect(game.bookCrew("medic-0", home)).toEqual({ ok: true });
  const before = game.save();
  expect(game.previewVisitor(home)).toMatchObject({
    ok: true,
    berth: 6,
    name: "Leila Patel",
    arrival: game.snapshot().clock.elapsedMinutes + 14400,
    deadline: game.snapshot().clock.elapsedMinutes + 18720,
    total: 190,
  });
  expect(game.save()).toBe(before);
  expect(game.hostVisitor(home)).toEqual({ ok: true });
  expect(game.cancelCrew("scientist-1")).toEqual({ ok: true });
  expect(game.hostVisitor(home)).toEqual({ ok: true });
});
it("reserves a visiting scientist on both legs, pays for one shift at takeoff and preserves their career", () => {
  const game = load(ready);
  const home = site(game, "crew-habitat");
  expect(game.hostVisitor(home)).toEqual({ ok: true });
  const booked = load(game.save());
  expect(booked.snapshot().crew.bookings).toMatchObject([
    { id: "scientist-1", visitor: true, berth: 5 },
  ]);
  expect(booked.snapshot().crew.payroll.projectedRate).toBe(4);
  expect(booked.snapshot().launchManifest.payloadMassKilograms).toBe(150);
  expect(booked.hostVisitor(home).ok).toBe(false);
  send(booked);
  const stay = load(booked.save());
  const { crew, food, exports } = stay.snapshot();
  expect(crew.returnIds).toEqual(["scientist-1"]);
  expect(exports.passengerKilograms).toBe(100);
  expect(crew.sustainability.population.current).toBe(4);
  expect(
    stay.loadExports([{ resourceId: "metals", kilograms: 1 }]),
  ).toMatchObject({ reason: "over-return-mass" });
  const lab = site(stay, "staffed-lab");
  expect(stay.startProject("sample-analysis", lab)).toEqual({ ok: true });
  expect(stay.reserveCrew("scientist-1", lab)).toEqual({ ok: true });
  stay.advance(480);
  expect(stay.snapshot().food.kilograms).toBeCloseTo(food.kilograms - 4 / 3);
  const before = stay.snapshot().fundingMillionDollars;
  expect(stay.sendLander()).toEqual({ ok: true });
  const sent = load(stay.save());
  sent.advance(1);
  const flight = load(sent.save());
  expect(flight.snapshot().crew.returning).toMatchObject([
    { id: "scientist-1", experienceDays: 1 },
  ]);
  expect(flight.snapshot().crew.contractsPaid).toBe(1);
  flight.advance(4319);
  expect(flight.snapshot().fundingMillionDollars).toBe(before + 185);
  expect(
    load(flight.save())
      .snapshot()
      .crew.candidates.find((p) => p.id === "scientist-1")?.visitor,
  ).toBeUndefined();
});
