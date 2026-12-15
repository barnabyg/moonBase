import { expandCommunity } from "./community-route";
import assert from "node:assert/strict";
import { livingBase, check, checkExpansion } from "./living-trials";
import { load } from "./arrival-trials";

const seed = Number(process.argv[2]);
const cautious = process.argv[3] === "cautious";
const expanding = process.argv[4] === "through";
let game = livingBase(seed, cautious, expanding);
check(game.setCrewJob("medic", 1, 1));
const day = 1440;
const standby = [
  "water-processing-plant-0",
  "water-processing-plant-1",
  "electrolysis-plant-0",
  "electrolysis-plant-1",
];
let mass = 0,
  minimumFood = 500;
const reached: Record<string, number> = {};
function advance(minutes: number): ReturnType<typeof game.snapshot> {
  const initial = game.snapshot();
  // No uninterrupted span between checks exceeds a single phase (shorter
  // than the import ledger). Stop at every dawn, including before 24 arrive.
  const phase = initial.lunation;
  if (minutes > phase.minutesRemaining) {
    advance(phase.minutesRemaining);
    return advance(minutes - phase.minutesRemaining);
  }
  let food = initial.food.kilograms;
  let last = initial.clock.elapsedMinutes;
  for (const e of game.advance(minutes)) {
    if (e.kind === "milestone-reached")
      reached[e.milestoneId] = e.atMinute / day;
    if (e.kind === "food-harvested") {
      food -= ((e.atMinute - last) * initial.crew.residents.length * 0.8) / day;
      minimumFood = Math.min(minimumFood, food);
      last = e.atMinute;
      food += e.kept;
    }
  }
  const s = game.snapshot();
  minimumFood = Math.min(minimumFood, s.food.kilograms);
  assert(!s.ended);
  assert.equal(s.crew.payroll.arrearsMillionDollars, 0);
  const dawn = phase.part === "night" && minutes === phase.minutesRemaining;
  checkExpansion(
    s.clock.elapsedMinutes,
    s.crew.sustainability.independent.lastImport,
    dawn ? (s.crew.night.weakest?.share ?? 0) : undefined,
  );
  assert.equal(s.crew.sustainability.population.interruption, undefined);
  return s;
}
for (let i = 0; i < 9; i++) {
  if (i === 4 || i === 7)
    check(
      game.chooseCrop(
        i === 4 ? "growing-hall-2" : "growing-hall-3",
        "staple",
        "confirm",
      ),
    );
  if (cautious && i === 8) advance(day);
  check(game.suggestCrew(i < 3 ? "crew-habitat-0" : "crew-habitat-1"));
  check(game.setLaunchManifest([], true));
  mass += game.snapshot().launchManifest.payloadMassKilograms;
  if (game.snapshot().crew.forecast?.risk) check(game.acceptCrewRisk());
  check(game.sendLander());
  // Leave headroom in the shared tanks for recovered batches.
  if (i === 8) {
    advance(7 * day);
    for (const id of standby) check(game.switchPlant(id, "off"));
  }
  const s = advance((i === 8 ? 3 : 10) * day);
  assert.equal(s.crew.residents.length, 16 + i * 4);
}
if (cautious) check(game.chooseCrop("growing-hall-4", "staple", "confirm"));
for (const id of standby) check(game.switchPlant(id, "on"));
const opening = game.snapshot();
game = load(game.save());
const before = advance(106 * day - opening.clock.elapsedMinutes - 1);
const dawn = advance(1);
assert(!before.crew.night.complete && dawn.crew.night.complete);
advance(42479 + opening.clock.elapsedMinutes - dawn.clock.elapsedMinutes);
game = load(game.save());
assert.equal(game.snapshot().crew.sustainability.independent.remaining, 1);
const end = advance(1);
const stats = end.crew.sustainability;
console.log(
  JSON.stringify({
    seed,
    cautious,
    mass,
    minimumFood,
    reached,
    dawn: dawn.crew.night.weakest,
    stats,
    funding: end.fundingMillionDollars,
    dose: end.radiationDoseMillisieverts,
    ice: end.bulkResources.find((b) => b.resourceId === "water-ice")?.kilograms,
    spares: end.stockpile.components.find(
      (c) => c.componentId === "spare-component",
    )?.count,
    structures: end.structures.length,
    shifts: end.crew.residents.reduce(
      (sum, p) => sum + (p.work?.productiveMinutes ?? 0) / 480,
      0,
    ),
    casualties: end.crew.casualties.length,
  }),
);
assert.equal(
  load(game.save()).snapshot().milestones.currentId,
  "place-to-gather",
);
assert.equal(end.crew.casualties.length, 0);
assert.equal(Object.keys(reached).length, 8);
assert.equal(end.crew.residents.length, 48);
assert.equal(mass, 5400);
// The original twelve earn four rounds. Three teams each earn three, two and one.
assert.equal(end.fundingMillionDollars, expanding ? 4310 : 1810);
assert(end.radiationDoseMillisieverts < 600);
assert(stats.independent.complete);
assert(stats.food.covered && stats.water.covered && stats.oxygen.covered);

if (expanding) expandCommunity(load(game.save()));
