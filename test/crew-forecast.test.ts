import { expect, it, beforeAll } from "vitest";
import { livingBase } from "./living-trials";
import { loadCampaign } from "../src/simulation";
import type { CampaignState } from "../src/simulation/campaign";
import {
  crewLaunchSave,
  crewJobsSave,
  cropSave,
} from "./try-scenarios/campaign";

let ready: string;
it("warns before half rations stop work even with ample stock", () => {
  const game = load(ready);
  expect(
    game.suggestCrew(game.snapshot().structures.find((s) => s.vault)?.id ?? "")
      .ok,
  ).toBe(true);
  expect(game.sendLander().ok).toBe(true);
  game.advance(10 * day);
  game.setHalfRations(true);
  expect(game.snapshot().crew.forecast?.warning).toMatch(
    /Nia Okafor.*unable to work in 10d.*full rations/,
  );
  expect(game.advanceToNextEvent().some((e) => e.kind === "crew-warning")).toBe(
    true,
  );
  const doc = JSON.parse(game.save()) as { state: CampaignState };
  game.advance(59 - (game.snapshot().clock.elapsedMinutes % 60));
  doc.state = (JSON.parse(game.save()) as { state: CampaignState }).state;
  const person = doc.state.crew?.residents[0];
  if (!person) throw Error("Missing resident");
  person.exposure = { foodDebt: 1.5 * day - 0.5, waterDebt: 0, airUsed: 0 };
  const low = load(JSON.stringify(doc));
  expect(
    low
      .advanceToNextEvent()
      .some((e) => e.kind === "crew-warning" && e.message.includes("7d")),
  ).toBe(true);
  low.setHalfRations(false);
  expect(low.snapshot().crew.forecast?.warning).toBeUndefined();
}, 60000);
it("counts hunger before landing once even when a delivery precedes harvest", () => {
  const doc = JSON.parse(cropSave()) as { state: CampaignState };
  const site = doc.state.structures.find(
    (s) => s.structureTypeId === "greenhouse",
  );
  if (!site || !doc.state.food) throw Error("Need greenhouse and food");
  site.conditionPercent = 37.5;
  doc.state.food.kilograms = 25.6;
  const game = load(JSON.stringify(doc));
  game.fitCropKit(site.id);
  game.chooseCrop(site.id, "staple", "confirm");
  game.setCrewJob("botanist", 1, 1);
  const harvest = () => game.snapshot().crew.forecast?.harvest;
  expect(harvest()?.minutes).toBe(12 * day);
  expect(harvest()?.shortfall).toBeCloseTo(12.8);
  expect(game.setLaunchManifest([{ itemId: "food", count: 1 }]).ok).toBe(true);
  expect(harvest()?.before).toBeCloseTo(25.6);
  expect(harvest()?.shortfall).toBeCloseTo(6.4);
}, 60000);
beforeAll(() => {
  ready = crewLaunchSave();
});
const day = 1440;
function load(text: string) {
  const result = loadCampaign(text);
  if (!result.ok) throw Error(result.message);
  return result.campaign;
}

it("compares one and four on the same cargo without consuming a tick or changing the seed", () => {
  const game = load(ready);
  const vault = game.snapshot().structures.find((s) => s.vault)?.id ?? "";
  expect(game.setLaunchManifest([{ itemId: "food", count: 1 }]).ok).toBe(true);
  expect(game.bookCrew("scientist-0", vault).ok).toBe(true);
  const save = game.save();
  const one = game.snapshot().crew.forecast;
  expect(one?.current.people).toBe(0);
  expect(one?.plan.people).toBe(1);
  expect(one?.landing).toBe(10 * day);
  expect(one?.plan.foodDays).toBeCloseTo(40);
  expect(game.save()).toBe(save);
  for (const id of ["engineer", "botanist", "technician"])
    expect(game.bookCrew(id + "-0", vault).ok).toBe(true);
  const four = game.snapshot().crew.forecast;
  expect(four?.plan.foodDays).toBeCloseTo(10);
  expect(four?.plan.lows.food.value).toBeCloseTo(0);
  expect(four?.plan.threat).toMatchObject({
    kind: "food",
    minutes: 20 * day,
    name: "Nia Okafor",
  });
  expect(load(game.save()).snapshot().crew.forecast).toEqual(four);
});

it("ignores a charged bank on another network and clocks backup separately", () => {
  const game = load(ready);
  const vault = game.snapshot().structures.find((s) => s.vault)?.id ?? "";
  expect(game.suggestCrew(vault).ok).toBe(true);
  expect(game.sendLander().ok).toBe(true);
  game.advance(10 * day);
  const doc = JSON.parse(game.save()) as {
    state: { cables: { fromStructureId: string; toStructureId: string }[] };
  };
  doc.state.cables = doc.state.cables.filter(
    (c) => c.fromStructureId !== vault && c.toStructureId !== vault,
  );
  const disconnected = load(JSON.stringify(doc));
  const plan = disconnected.snapshot().crew.forecast?.plan;
  expect(plan?.networks[0]?.low.value).toBe(0);
  expect(plan?.threat).toMatchObject({
    kind: "power",
    minutes: 0,
    backupMinutes: day,
  });
  expect(
    disconnected.advanceToNextEvent().some((e) => e.kind === "crew-danger"),
  ).toBe(true);
});

it("binds acceptance to the edited passenger plan without overriding physical refusals", () => {
  const game = load(ready);
  const vault = game.snapshot().structures.find((s) => s.vault)?.id ?? "";
  expect(game.bookCrew("scientist-0", vault).ok).toBe(true);
  expect(game.sendLander()).toMatchObject({ ok: false, reason: "crew-risk" });
  expect(game.acceptCrewRisk().ok).toBe(true);
  expect(game.bookCrew("engineer-0", vault).ok).toBe(true);
  expect(game.sendLander().ok).toBe(false);
  expect(game.acceptCrewRisk().ok).toBe(true);
  const damaged = JSON.parse(game.save()) as { state: CampaignState };
  const destination = damaged.state.structures.find((s) => s.id === vault);
  if (!destination) throw Error("Missing destination");
  destination.conditionPercent = 0;
  const broken = load(JSON.stringify(damaged));
  broken.acceptCrewRisk();
  expect(broken.sendLander()).toMatchObject({
    ok: false,
    reason: "invalid-berth",
  });
  const next = load(game.save());
  expect(next.sendLander().ok).toBe(true);
  const result = next.bookCrew("botanist-0", vault);
  expect(!result.ok && result.message).toContain("Accept risk");
  expect(next.bookCrew("botanist-0", vault, true).ok).toBe(true);
  expect(next.sendLander()).toMatchObject({ ok: false, reason: "lander-away" });
  expect(next.snapshot().crew.forecast?.plan.threat).toMatchObject({
    minutes: 10 * day,
  });
});

it("stops Skip a day before the last supply departure and tracks cargo through lock", () => {
  const game = load(ready);
  expect(
    game.suggestCrew(game.snapshot().structures.find((s) => s.vault)?.id ?? "")
      .ok,
  ).toBe(true);
  expect(game.sendLander().ok).toBe(true);
  game.advance(10 * day);
  const doc = JSON.parse(game.save()) as { state: CampaignState };
  if (!doc.state.food) throw Error("Missing food");
  doc.state.food.kilograms = 35.2;
  const low = load(JSON.stringify(doc));
  expect(low.snapshot().crew.forecast?.relief).toMatchObject({
    minutes: 10 * day,
    interveneBy: day,
  });
  expect(
    low
      .advanceToNextEvent()
      .some((e) => e.kind === "crew-warning" && e.message.includes("food")),
  ).toBe(true);
  expect(
    load(low.save())
      .advance(1)
      .some((e) => e.kind === "crew-warning"),
  ).toBe(false);
  const remaining = low.snapshot().food.kilograms;
  expect(low.setLaunchManifest([{ itemId: "food", count: 2 }]).ok).toBe(true);
  expect(low.sendLander().ok).toBe(true);
  low.advance(7 * day);
  const forecast = load(low.save()).snapshot().crew.forecast;
  expect(forecast?.landing).toBe(3 * day);
  expect(forecast?.current.lows.food.value).toBeCloseTo(remaining - 32, 2);
  expect(forecast?.current.lows.food.minutes).toBe(3 * day);
  expect(forecast?.current.threat).toBeUndefined();
});

it("keeps powered extraction conditional and shows loss of the larger output", () => {
  const game = load(crewJobsSave());
  const job = game.snapshot().crew.jobs[0];
  if (!job) throw Error("Missing Plant");
  game.setCrewJob("engineer", 1, 1);
  game.setCrewJob(job.id, 1, 2);
  const before = game.snapshot().crew.forecast;
  expect(before?.production.oxygen.perHour).toBeGreaterThan(0.3);
  expect(before?.production.oxygen.withoutLargest).toBeCloseTo(0.15, 2);
  expect(game.setHalfRations(true).ok).toBe(true);
  const after = game.snapshot().crew.forecast;
  expect(after?.production.oxygen.perHour).toBeLessThan(
    before?.production.oxygen.perHour ?? 0,
  );
}, 60000);

it("shows a crop separately and revises the estimate when half rations delay it", () => {
  const doc = JSON.parse(cropSave()) as { state: CampaignState };
  if (!doc.state.food) throw Error("No food");
  doc.state.food.kilograms = 32;
  const game = load(JSON.stringify(doc));
  const id =
    game.snapshot().structures.find((s) => s.structureTypeId === "greenhouse")
      ?.id ?? "";
  game.fitCropKit(id);
  game.chooseCrop(id, "staple", "confirm");
  game.setCrewJob("botanist", 1, 1);
  game.advance(1);
  const initial = game.snapshot().crew.forecast;
  expect(initial?.harvest?.before).toBeCloseTo(3.2);
  expect(initial?.harvest?.kept).toBe(32);
  expect(initial?.plan.foodDays).toBeCloseTo(10);
  game.setHalfRations(true);
  const later = game.snapshot().crew.forecast;
  expect(later?.harvest?.minutes).toBeGreaterThan(
    initial?.harvest?.minutes ?? Infinity,
  );
  expect(later?.plan.foodDays).toBeCloseTo(20);
  game.switchPlant(id, "off");
  expect(game.snapshot().crew.forecast?.harvest).toBeUndefined();
}, 60000);

it("looks through a full Night after a locked flight lands just before dawn", () => {
  const doc = JSON.parse(livingBase(6, false).save()) as {
    state: CampaignState;
  };
  doc.state.elapsedMinutes = 17 * day;
  doc.state.lander.trip = {
    leg: "travelling-to-moon",
    legStartedAtMinute: 14.5 * day - 1,
    legEndsAtMinute: 17.5 * day - 1,
  };
  doc.state.launchFeePaidMillionDollars = 150;
  doc.state.launchManifest = [{ itemId: "food", count: 1 }];
  const forecast = load(JSON.stringify(doc)).snapshot().crew.forecast;
  expect(forecast?.relief.minutes).toBe(10.5 * day - 1);
  expect(forecast?.horizon).toBe(30 * day);
});
