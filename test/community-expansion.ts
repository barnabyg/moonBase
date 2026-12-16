import assert from "node:assert/strict";
import { communityBase } from "./community-trials";
import { check } from "./living-trials";
import { load } from "./arrival-trials";

const seed = Number(process.argv[2]);
const cautious = process.argv[3] === "cautious";
let game = communityBase(seed, 96);
const day = 1440;
const reached: Record<string, number> = {};
let dawn = 0;
function advance(minutes: number) {
  const before = game.snapshot();
  if (minutes > before.lunation.minutesRemaining) {
    advance(before.lunation.minutesRemaining);
    advance(minutes - before.lunation.minutesRemaining);
    return;
  }
  for (const e of game.advance(minutes))
    if (e.kind === "milestone-reached")
      reached[e.milestoneId] = e.atMinute / day;
  const s = game.snapshot();
  assert(!s.ended);
  assert.equal(s.crew.payroll.arrearsMillionDollars, 0);
  assert.equal(s.crew.sustainability.population.interruption, undefined);
  assert.equal(s.crew.casualties.length, 0);
  if (
    before.lunation.part === "night" &&
    minutes === before.lunation.minutesRemaining
  )
    dawn = s.crew.night.weakest?.share ?? 0;
}
const works = "array-works-0",
  a = "staffed-lab-0",
  b = "staffed-lab-1";
const contract = cautious ? "dust-profile" : "grain-survey";
const scientists = cautious ? 2 : 3;
check(game.setCrewJob("botanist", 1, 1));
check(game.setCrewJob("engineer", 2, 1));
check(game.setCrewJob("medic", 6, 1));
check(game.setCrewJob("scientist", scientists + 1, 1));
check(game.setCrewJob(a, scientists, 1));
check(game.startProject("sample-analysis", b));
check(game.startFieldwork("prospecting-metals", "geologist-0"));
check(game.setPlantRecipe(works, "array-masts"));
let mass = 0;
function launch() {
  check(game.suggestCrew("crew-habitat-4"));
  check(game.setLaunchManifest([], true));
  mass = game.snapshot().launchManifest.payloadMassKilograms;
  if (game.snapshot().crew.forecast?.risk) check(game.acceptCrewRisk());
  check(game.sendLander());
}
if (!cautious) launch();
for (let i = 0; i < 20; i++) {
  if (i === 2) {
    if (cautious) launch();
    check(game.switchPlant(works, "off"));
    check(game.startProject("materials-study", b));
  }
  if (i === 3) {
    check(game.setPlantRecipe(works, "thin-film-panels"));
    check(game.switchPlant(works, "on"));
    check(game.reserveCrew("engineer-0", works));
  }
  if (i === 5) {
    check(game.switchPlant(works, "off"));
    check(
      game.planConstruction({
        structureTypeId: "solar-array",
        position: { x: 15, y: 54 },
      }),
    );
  }
  if (i === 8) {
    check(game.startProject("field-geology", b));
    assert.equal(game.snapshot().crew.fieldEvidence, 0);
  }
  if (i < (cautious ? 13 : 8)) {
    check(game.startProject(contract, a));
    if (cautious) {
      advance(360);
      check(game.startProject(contract, a));
      advance(day - 360);
    } else advance(day);
  } else advance(day);
}
const mid = game.snapshot();
assert.equal(mid.crew.residents.length, 100);
assert.equal(mid.crew.contractsPaid, cautious ? 26 : 8);
assert(mid.crew.advancedInstalled > 0);
assert.equal(Object.keys(reached).length, 6);
game = load(game.save());
advance(42479 - mid.crew.community.windows.minutes);
assert.equal(game.snapshot().milestones.currentId, "hundred-residents");
game = load(game.save());
advance(1);
const end = load(game.save()).snapshot();
console.log(
  JSON.stringify({
    seed,
    cautious,
    reached,
    mass,
    dawn,
    stocks: end.crew.sustainability.stocks,
    contracts: end.crew.contractsPaid,
    funding: end.fundingMillionDollars,
    dose: end.radiationDoseMillisieverts,
    windows: end.crew.community.windows,
    spares: end.stockpile.components.find(
      (c) => c.componentId === "spare-component",
    )?.count,
    shifts: end.crew.residents.reduce(
      (n, p) => n + (p.work?.productiveMinutes ?? 0) / 480,
      0,
    ),
    structures: end.structures.length,
  }),
);
assert(dawn >= 0.2);
assert.equal(end.crew.payroll.perLunation, 100);
assert.equal(end.clock.elapsedMinutes, (cautious ? 41.5 : 39.5) * day);
assert(end.food.kilograms > 200);
assert(end.crew.community.windows.good >= 90);
assert.equal(end.crew.community.windows.healthy, 42480);
assert.equal(end.milestones.currentId, "lunar-university");
assert.equal(Object.keys(reached).length, 8);
assert.equal(
  end.fundingMillionDollars,
  300 - 230 + (cautious ? 104 : 120) - 100,
);
assert.equal(mass, 600);
assert(end.radiationDoseMillisieverts < 600);
