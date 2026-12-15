import { beforeAll, expect, it } from "vitest";
import { dozenResidents, load } from "./arrival-trials";
import { arrivalSave } from "./try-scenarios/campaign";
import { loadCampaign } from "../src/simulation";
import type { CampaignState } from "../src/simulation/campaign";
import { candidate } from "../src/simulation/crew";

let ready: string;
beforeAll(() => {
  ready = dozenResidents(arrivalSave()).game.save();
});
it("measures full demand and actual returns since twelve arrived, even after reloading", () => {
  const game = load(ready);
  const { crew } = game.snapshot();
  const s = crew.sustainability;
  expect(s.population).toMatchObject({
    minutes: 5760,
    minimum: 12,
    remaining: 36720,
    complete: false,
  });
  expect(s.food.demand).toBeCloseTo(38.4);
  expect(s.food).toMatchObject({ returned: 0, covered: false });
  expect(s.oxygen.demand).toBeCloseTo(40.32);
  expect(s.water.demand).toBeCloseTo(168);
  expect(s.water.returned).toBeCloseTo(crew.waterRecovery.returnedKilograms);
  expect(s.water.gap).toBeCloseTo(134.4 - s.water.returned);
});
function edit(change: (s: CampaignState) => void) {
  const doc = JSON.parse(ready) as { state: CampaignState };
  change(doc.state);
  return JSON.stringify(doc);
}
it("starts fresh without historical evidence, excludes visitors from the minimum and counts their supplies", () => {
  const game = load(
    edit(({ crew, structures }) => {
      const home = structures.find((s) => s.vault);
      if (!crew || !home?.vault) throw Error("No crew");
      delete crew.sustainability;
      crew.generations[0] = 11;
      crew.residents.push({
        ...candidate("scientist", 10),
        vaultId: home.id,
        berth: 13,
        arrivedAtMinute: 0,
        visitor: true,
      });
      home.vault.occupiedBerths++;
    }),
  );
  expect(game.snapshot().crew.sustainability.population.minutes).toBe(0);
  game.advance(60);
  const s = load(game.save()).snapshot().crew.sustainability;
  expect(s.population.current).toBe(12);
  expect(s.population.minimum).toBe(12);
  expect(s.water.demand).toBeCloseTo((13 * 3.5) / 24);
});
it.each(["food", "water", "oxygen"] as const)(
  "rejects %s runs that exceed all production even when the sum matches",
  (resource) => {
    const corrupt = edit(({ crew }) => {
      const h = crew?.sustainability;
      const run = h?.runs[0];
      if (!h || !run) throw Error("Need production history");
      run[resource] += 1;
      h.totals[resource] += run.minutes;
    });
    expect(loadCampaign(corrupt).ok).toBe(false);
  },
);
it("does not accept a fabricated time span", () => {
  const corrupt = edit(({ crew }) => {
    if (crew?.sustainability) crew.sustainability.minutes = 42480;
  });
  expect(loadCampaign(corrupt).ok).toBe(false);
});
it("restarts after rationing, rejects an emergency minute, and preserves the last breach", () => {
  const game = load(ready);
  game.setHalfRations(true);
  game.advance(1);
  const at = game.snapshot().clock.elapsedMinutes;
  game.setHalfRations(false);
  game.advance(2);
  expect(
    load(game.save()).snapshot().crew.sustainability.population,
  ).toMatchObject({
    minutes: 2,
    interruption: "Half rations",
    interruptedAt: at,
  });
  const loss = load(
    edit(({ structures }) => {
      const home = structures.find((s) => s.vault);
      if (home) home.conditionPercent = 0;
    }),
  );
  loss.advance(1);
  expect(loss.snapshot().crew.sustainability.population).toMatchObject({
    minutes: 0,
    interruption: "Vault power lost",
  });
});
it("counts usable water once across transfers and tracks a landing independently of the resident clock", () => {
  const game = load(
    edit((s) => {
      const home = s.structures.find((v) => v.vault);
      if (!home?.vault) throw Error("No home");
      home.vault.waterKilograms -= 100;
      s.lander.trip = {
        leg: "travelling-to-moon",
        legStartedAtMinute: s.elapsedMinutes - 4319,
        legEndsAtMinute: s.elapsedMinutes + 1,
      };
      s.launchFeePaidMillionDollars = 150;
      s.launchManifest = [{ itemId: "food", count: 1 }];
    }),
  );
  const before = game.snapshot().crew.sustainability.stocks.water.closing;
  expect(
    game.refillVault(game.snapshot().structures.find((s) => s.vault)?.id ?? "")
      .ok,
  ).toBe(true);
  expect(game.snapshot().crew.sustainability.stocks.water.closing).toBeCloseTo(
    before,
  );
  game.advance(1);
  const s = load(game.save()).snapshot().crew.sustainability;
  expect(s.population.minutes).toBe(5761);
  expect(s.stocks.food.imported).toBe(32);
});
it("evaluates overlapping windows and expires a landing exactly one Lunation later", () => {
  const game = load(
    edit((s) => {
      const crew = s.crew;
      const home = s.structures.find((v) => v.vault);
      const cable = s.cables.find((c) => c.toStructureId === home?.id);
      if (!crew || !home?.vault || !cable) throw Error("No home");
      const second = {
        ...home,
        id: "second",
        position: { x: 80, y: 80 },
        vault: { ...home.vault, occupiedBerths: 24 },
      };
      s.structures.push(second);
      s.cables.push({ ...cable, toStructureId: second.id });
      home.vault.occupiedBerths = 24;
      crew.generations[0] = 100;
      for (let i = 12; i < 48; i++)
        crew.residents.push({
          ...candidate("scientist", i),
          vaultId: i < 24 ? home.id : second.id,
          berth: (i % 24) + 1,
          arrivedAtMinute: 0,
        });
      const start = s.elapsedMinutes - 42479;
      for (const resident of crew.residents) resident.arrivedAtMinute = 0;
      const change = { food: 0, water: 0, oxygen: 0 };
      if (!s.food) throw Error("Need stocks");
      s.food.harvestedKilograms = 1300;
      crew.waterRecovery = {
        grossKilograms: 5000,
        returnedKilograms: 4300,
        overflowKilograms: 0,
      };
      crew.oxygenRecovery = {
        grossKilograms: 1500,
        processedKilograms: 1500,
        returnedKilograms: 900,
        overflowKilograms: 0,
      };
      crew.sustainability = {
        minutes: 42479,
        totals: {
          minimum: 48,
          consumerMinutes: 48 * 42479,
          food: 42478 * 0.03,
          water: 42478 * 0.1,
          oxygen: 42478 * 0.02,
        },
        runs: [
          {
            residents: 48,
            consumers: 48,
            minutes: 1,
            food: 0,
            water: 0,
            oxygen: 0,
          },
          {
            residents: 48,
            consumers: 48,
            minutes: 42478,
            food: 0.03,
            water: 0.1,
            oxygen: 0.02,
          },
        ],
        imports: [{ atMinute: start + 1, food: 32, water: 0, oxygen: 0 }],
        balances: [
          { minutes: 42478, food: 100, water: 100, oxygen: 100, change },
        ],
      };
    }),
  );
  game.advance(1);
  const next = load(game.save());
  const s = next.snapshot().crew.sustainability;
  expect(s.teams.complete).toBe(true);
  expect(next.snapshot().milestones.reachedIds).toEqual(
    expect.arrayContaining([
      "food-for-everyone",
      "recover-four-fifths",
      "breathe-again",
      "second-home",
      "two-full-teams",
    ]),
  );
  expect(next.snapshot().milestones.reachedIds).not.toContain(
    "between-flights",
  );
  expect(s.food.covered && s.water.covered && s.oxygen.covered).toBe(true);
  expect(s.independent).toMatchObject({ remaining: 1, complete: false });
  next.advance(1);
  const end = load(next.save()).snapshot().crew.sustainability;
  expect(end.independent.complete).toBe(true);
  expect(next.snapshot().milestones.reachedIds).toContain("between-flights");
  expect(end.stocks.food.imported).toBe(0);
  expect(end.food.demand).toBeCloseTo(1132.8);
  next.advance(1);
  expect(
    load(next.save()).snapshot().crew.sustainability.food.returned,
  ).toBeCloseTo(42477 * 0.03);
});
