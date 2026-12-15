import { tryScenarios } from "./try-scenarios";
import { expect, it } from "vitest";
import { livingBase, check } from "./living-trials";
import { load } from "./arrival-trials";
import { candidate } from "../src/simulation/crew";
import { catalogue } from "../src/catalogue";
import type { CampaignState } from "../src/simulation/campaign";
import { milestoneStep } from "../src/ui/milestone-guidance";

it("guides a twelve-person checkpoint from Medical cover to local harvests", () => {
  const scenario = tryScenarios.find((s) => s.id === "act-6");
  if (!scenario) throw Error("Missing Act 6");
  const game = load(scenario.save());
  expect(game.snapshot().crew.residents).toHaveLength(12);
  expect(game.snapshot().milestones).toMatchObject({
    currentActId: "act-6",
    place: { number: 1, of: 8 },
  });
  expect(milestoneStep(game.snapshot())?.target).toEqual({
    kind: "jobs",
    id: "medic",
  });
  expect(game.snapshot().milestones.measures[0]).toMatchObject({
    item: "Available beds",
    count: 0,
    target: 1,
  });
  check(game.setCrewJob("medic", 1, 1));
  game.advance(1);
  expect(game.snapshot().milestones.currentId).toBe("food-for-everyone");
  expect(milestoneStep(game.snapshot())?.action).toBeTruthy();
  expect(game.snapshot().milestones.measures[0]).toMatchObject({
    kind: "coverage",
    minutes: 1,
  });
});

it("checks an entire Night and each occupied grid at dawn, including the exact 20% boundary", () => {
  const doc = JSON.parse(livingBase(6, false).save()) as {
    state: CampaignState;
  };
  const s = doc.state;
  const crew = s.crew;
  const second = s.structures.find((t) => t.id === "crew-habitat-1");
  if (!crew || !second?.vault) throw Error("No vault");
  second.vault.occupiedBerths = 12;
  crew.generations = crew.generations.map(() => 4);
  for (const serial of [2, 3])
    for (const role of catalogue.crew.specialisms)
      crew.residents.push({
        ...candidate(role, serial),
        vaultId: second.id,
        arrivedAtMinute: 0,
        berth: crew.residents.length - 11,
      });
  // Two separate networks. Supply the smaller one from its own thermal store.
  s.structures = s.structures.filter((t) =>
    [
      "concentrator-tower-0",
      "thermal-store-0",
      "thermal-store-1",
      "crew-habitat-0",
      "crew-habitat-1",
      "buried-habitat-0",
      "water-tank-0",
      "oxygen-tank-0",
    ].includes(t.id),
  );
  for (const stock of s.lifeSupport)
    stock.kilograms = stock.stockId === "water" ? 1200 : 358;
  s.cables = [];
  for (const t of s.structures) {
    const source = s.structures.find(
      (f) =>
        f.id === (t === second ? "thermal-store-1" : "concentrator-tower-0"),
    );
    if (!source || t === source || t.id === "thermal-store-1") continue;
    s.cables.push({
      fromStructureId: source.id,
      toStructureId: t.id,
      start: source.position,
      end: t.position,
      route: [source.position, t.position],
      complete: true,
    });
  }
  const base = load(JSON.stringify(doc));
  base.advance(25200 - 2);
  expect(base.snapshot().ended).toBeUndefined();
  const interrupted = load(base.save());
  check(interrupted.setHalfRations(true));
  interrupted.advance(1);
  check(interrupted.setHalfRations(false));
  interrupted.advance(1);
  expect(interrupted.snapshot().milestones.reachedIds).not.toContain(
    "night-reserve",
  );
  base.advance(1);
  expect(base.snapshot().milestones.reachedIds).not.toContain("night-reserve");
  function atDawn(kWh: number, move = false) {
    const split = JSON.parse(base.save()) as { state: CampaignState };
    const store = split.state.structures.find(
      (t) => t.id === "thermal-store-1",
    );
    if (!store) throw Error("Missing thermal store");
    store.storedKilowattHours = kWh + 4.3 / 60;
    const game = load(JSON.stringify(split));
    if (move)
      for (const person of game.snapshot().crew.residents)
        if (person.vaultId === "crew-habitat-1")
          check(game.relocateCrew(person.id, "crew-habitat-0"));
    game.advanceToNextEvent();
    return load(game.save()).snapshot();
  }
  const low = atDawn(1199.99);
  expect(low.crew.night.weakest?.vaultId).toBe(second.id);
  expect(low.milestones.reachedIds).not.toContain("night-reserve");
  expect(atDawn(1100, true).milestones.reachedIds).not.toContain(
    "night-reserve",
  );
  expect(atDawn(1200).milestones.reachedIds).toContain("night-reserve");
});
