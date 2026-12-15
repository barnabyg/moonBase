import { expect, it, beforeAll } from "vitest";
import { loadCampaign, type Campaign } from "../src/simulation";
import { loadSample } from "./sample-saves";
import { milestoneStep } from "../src/ui/milestone-guidance";
import { arrivalSave } from "./try-scenarios/campaign";
function load(text: string) {
  const r = loadCampaign(text);
  if (!r.ok) throw Error(r.message);
  return r.campaign;
}
const day = 1440;
let ready: string;
beforeAll(() => {
  ready = arrivalSave();
});
function site(game: Campaign, type: string) {
  const s = game.snapshot().structures.find((s) => s.structureTypeId === type);
  if (!s) throw Error(type + " missing");
  return s.id;
}
function send(game: Campaign) {
  if (game.snapshot().crew.forecast?.risk)
    expect(game.acceptCrewRisk()).toEqual({ ok: true });
  expect(game.sendLander()).toEqual({ ok: true });
  game.advance(10 * day);
}
function sow(game: Campaign) {
  const house = site(game, "greenhouse");
  expect(game.fitCropKit(house)).toEqual({ ok: true });
  expect(game.chooseCrop(house, "staple", "confirm")).toEqual({ ok: true });
  expect(game.setCrewJob("botanist", 1, 1)).toEqual({ ok: true });
}
function lab(game: Campaign, count: number) {
  expect(
    game.startProject("sample-analysis", site(game, "staffed-lab")),
  ).toEqual({ ok: true });
  expect(game.setCrewJob("scientist", count, 1)).toEqual({ ok: true });
}
it("resumes a historical vault test from Act 4 without replaying any of its goals", () => {
  const game = loadSample("version-57.moonbase");
  expect(game.snapshot().milestones.currentId).toBe("prepare-berth");
  expect(milestoneStep(game.snapshot())?.action).toBeTruthy();
  const events = game.advance(1).filter((e) => e.kind === "milestone-reached");
  expect(events).toEqual([
    expect.objectContaining({ milestoneId: "prepare-berth" }),
  ]);
  expect(load(game.save()).snapshot().milestones.currentId).toBe("first-crew");
});

it("opens Arrival at a dormant vault and credits activation and move-in together", () => {
  const game = load(ready);
  const s = game.snapshot();
  expect(s.milestones).toMatchObject({
    currentActId: "act-5",
    currentId: "prepare-berth",
    place: { number: 1, of: 8 },
  });
  expect(milestoneStep(s)?.target.kind).toBe("structure");
  expect(game.suggestCrew(site(game, "crew-habitat")).ok).toBe(true);
  send(game);
  expect(load(game.save()).snapshot().milestones.currentId).toBe("first-shift");
});
it("takes three teams through Arrival, an interrupted Lunation and a career rotation", () => {
  const game = load(ready);
  const home = site(game, "crew-habitat");

  for (let flight = 0; flight < 3; flight++) {
    expect(game.suggestCrew(home)).toEqual({ ok: true });
    expect(
      game.setLaunchManifest([
        { itemId: "food", count: 6 },
        ...(flight
          ? []
          : [
              { itemId: "crop-kit", count: 1 },
              { itemId: "nutrients", count: 3 },
            ]),
      ]),
    ).toEqual({ ok: true });
    send(game);

    if (flight === 1)
      expect(game.switchPlant(site(game, "greenhouse"), "off")).toEqual({
        ok: true,
      });
    if (!flight) {
      sow(game);
      lab(game, 1);
      game.advance(day);
      expect(
        game.startProject("water-recovery", site(game, "staffed-lab")),
      ).toEqual({ ok: true });
      expect(game.setCrewJob("scientist", 3, 1)).toEqual({ ok: true });
    }
  }

  expect(game.unlockDesign("water-recovery")).toMatchObject({ ok: true });
  expect(
    game.planConstruction({
      structureTypeId: "water-recovery-plant",
      position: { x: 25, y: 38 },
    }),
  ).toMatchObject({ ok: true });
  game.advance(4 * day);

  expect(game.snapshot().milestones.currentId).toBe("dozen-lunation");
  expect(game.snapshot().milestones.measures[0]).toMatchObject({
    minutes: 4 * day,
  });
  const before = game.save();
  const shortage = JSON.parse(before) as {
    state: { food: { kilograms: number } };
  };
  shortage.state.food.kilograms = 0;
  const interrupted = load(JSON.stringify(shortage));
  interrupted.advance(1);
  expect(
    load(interrupted.save()).snapshot().milestones.measures[0],
  ).toMatchObject({ minutes: 0, interruption: "Food shortage" });
  const corrupt = JSON.parse(before) as {
    state: { crew: { arrival: { minutes: number } } };
  };
  corrupt.state.crew.arrival.minutes = 42481;
  expect(loadCampaign(JSON.stringify(corrupt)).ok).toBe(false);
  const rotate = load(before);
  expect(rotate.setCrewReturn("scientist-0", true).ok).toBe(true);
  expect(rotate.sendLander().ok).toBe(true);
  rotate.advance(1);
  expect(rotate.snapshot().milestones.measures[0]).toMatchObject({
    minutes: 0,
    residents: 11,
    interruption: "Fewer than 12 residents",
  });
  game.setHalfRations(true);
  game.advance(1);
  game.setHalfRations(false);
  expect(game.snapshot().milestones.measures[0]).toMatchObject({
    minutes: 0,
    interruption: "Half rations",
  });
  // Sample the single network at dawn, its minimum through this Night.
  const dusk = game.snapshot().lunation.minutesRemaining;
  game.advance(dusk + 9.5 * day);
  expect(
    game.snapshot().power.networks[0]?.storedKilowattHours,
  ).toBeGreaterThan(300);
  game.advance(20 * day - dusk - 1);
  const resumed = load(game.save());

  expect(resumed.snapshot().milestones.measures[0]).toMatchObject({
    minutes: 42479,
  });
  expect(resumed.advanceToNextEvent()).toContainEqual(
    expect.objectContaining({ milestoneId: "dozen-lunation" }),
  );
  const end = resumed.snapshot();
  expect(end.crew.casualties).toHaveLength(0);
  expect(end.radiationDoseMillisieverts).toBeLessThan(1.5);
  expect(end.food.kilograms).toBeCloseTo(187.2);
  expect(end.crew.waterRecovery.returnedKilograms).toBeGreaterThan(1000);
  expect(end.fundingMillionDollars).toBe(4182);
  expect(end.crew.forecast?.warning).toContain("oxygen");
  const p = resumed
    .snapshot()
    .crew.residents.find((p) => p.id === "scientist-0");
  if (!p) throw Error("Missing scientist");
  expect(p.experienceDays).toBeGreaterThan(1);
  expect(resumed.setCrewReturn(p.id, true)).toEqual({ ok: true });
  expect(
    resumed.setLaunchManifest([
      { itemId: "oxygen", count: 16 },
      { itemId: "water", count: 14 },
      { itemId: "food", count: 8 },
    ]),
  ).toEqual({ ok: true });
  expect(resumed.sendLander()).toEqual({ ok: true });
  resumed.advance(3 * day);
  expect(resumed.bookCrew(p.id, home, true)).toEqual({ ok: true });
  resumed.advance(7 * day);
  expect(
    resumed.snapshot().crew.residents.find((t) => t.id === p.id),
  ).toMatchObject({
    name: p.name,
    doseMillisieverts: p.doseMillisieverts,
    experienceDays: p.experienceDays,
  });
  expect(resumed.snapshot().ended).toBeUndefined();
  expect(resumed.snapshot().crew.residents).toHaveLength(12);
  expect(load(resumed.save()).snapshot().milestones.currentId).toBeUndefined();
});
it("compares two and four on 32 kg with immediate work and a three-day delay", () => {
  const base = load(ready);
  const home = site(base, "crew-habitat");
  expect(
    base.setLaunchManifest([
      { itemId: "food", count: 2 },
      { itemId: "crop-kit", count: 1 },
      { itemId: "nutrients", count: 2 },
    ]),
  ).toEqual({ ok: true });
  expect(base.bookCrew("scientist-0", home)).toEqual({ ok: true });
  send(base);
  base.advance(day - (base.snapshot().clock.elapsedMinutes % day));

  for (const count of [2, 4]) {
    const flight = load(base.save());
    for (const id of count === 2
      ? ["botanist-0"]
      : ["botanist-0", "scientist-1", "technician-0"])
      expect(flight.bookCrew(id, home)).toEqual({ ok: true });
    send(flight);
    const save = JSON.parse(flight.save()) as {
      state: { food: { kilograms: number } };
    };
    save.state.food.kilograms = 32;
    const team = load(JSON.stringify(save));
    sow(team);
    lab(team, count / 2);

    expect(team.snapshot().crew.forecast?.current.foodDays).toBeCloseTo(
      count === 2 ? 20 : 10,
    );
    expect(team.snapshot().crew.forecast?.harvest?.minutes).toBe(9 * day);
    const normal = load(team.save());
    normal.advance(240);
    expect(
      normal.snapshot().milestones.reachedIds.includes("first-discovery"),
    ).toBe(count === 4);
    if (count === 4)
      expect(milestoneStep(normal.snapshot())?.action).toBe("Find Skip");
    normal.advance(9 * day - 240);

    expect(normal.snapshot().food.harvestedKilograms).toBe(32);
    team.setCrewJob("botanist", 0, 1);
    const early = load(team.save());
    team.advance(3 * day);
    team.setCrewJob("botanist", 1, 1);

    expect(team.snapshot().crew.forecast?.harvest?.minutes).toBe(9 * day);
    if (count === 4) {
      expect(team.snapshot().crew.forecast?.harvest?.shortfall).toBeCloseTo(
        6.4,
      );
      expect(team.snapshot().crew.forecast?.warning).toContain("Too late");
      early.setHalfRations(true);
      early.advance(240);
      expect(early.snapshot().crew.projects[0]?.workedMinutes).toBe(360);
      early.advance(3 * day - 240);
      early.setCrewJob("botanist", 1, 1);
      expect(early.snapshot().crew.forecast?.harvest?.minutes).toBeGreaterThan(
        9 * day,
      );
      early.advance(2 * day);
      early.setHalfRations(false);
      expect(early.snapshot().crew.forecast?.harvest?.shortfall).toBe(0);
      early.advance(7 * day);
      expect(early.snapshot().food.harvestedKilograms).toBe(0);
      expect(early.snapshot().food.kilograms).toBeGreaterThan(0);
      early.advance(day / 2);
      expect(early.snapshot().food.harvestedKilograms).toBe(32);
      expect(early.snapshot().crew.residents[0]?.exposure?.foodDebt).toBe(0);
      expect(early.setLaunchManifest([{ itemId: "food", count: 5 }]).ok).toBe(
        true,
      );
      expect(early.sendLander()).toEqual({ ok: true });
      early.advance(7 * day);
      expect(early.snapshot().crew.forecast?.warning).toBeUndefined();
    }
    team.advance(9 * day);
    expect(team.snapshot().food.harvestedKilograms).toBe(32);

    expect(team.snapshot().crew.residents[0]?.exposure?.foodDebt).toBeCloseTo(
      count === 4 ? 2 * day : 0,
    );
  }
});
