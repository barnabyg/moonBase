import assert from "node:assert/strict";
import { catalogue } from "../src/catalogue";
import type { CampaignState } from "../src/simulation/campaign";
import { communityBase } from "./community-trials";
import { load } from "./arrival-trials";
import { check, checkpointBuilder } from "./living-trials";
import { stockOf } from "./try-scenarios/save-editing";
// A commissioned Act 7 base. Every decision from here uses Campaign commands.
const job = process.argv[2] ?? "garden-fast-6",
  route = job.split("-")[0],
  seed = job.endsWith("-6") ? 6 : 21,
  cautious = job.includes("care"),
  pace = cautious ? 12 : 10,
  landing = job.includes("direct") ? 0 : 1 + 4 * pace + 10;
const doc = JSON.parse(communityBase(seed, landing ? 100 : 120).save()) as {
  state: CampaignState;
};
const s = doc.state;
s.reachedMilestoneIds = catalogue.milestones
  .filter((m) => m.actId !== "act-8")
  .map((m) => m.id);
const add = checkpointBuilder(s);
function more(type: string, n: number) {
  // Preserve existing home and workplace IDs when expanding the shared fixture.
  const existing = s.structures.filter(
    (t) => t.structureTypeId === type,
  ).length;
  const first = s.structures.length;
  add(type, n);
  for (let i = 0; i < n; i++) {
    const t = s.structures[first + i],
      c = s.cables[first + i - 1];
    if (!t || !c) throw Error(type);
    t.id = `${type}-${i + existing}`;
    c.toStructureId = t.id;
    const from = s.structures[first + i - ((first + i) % 10 ? 1 : 10)];
    if (from) c.fromStructureId = from.id;
  }
}
more("concentrator-tower", 13);
more("thermal-store", 28);
more("water-recovery-plant", 2);
more("carbon-dioxide-processor", 2);
add("growing-hall", 11);
add("water-processing-plant", 34);
add("electrolysis-plant", 6);
add("workshop", 10);
add("radio-telescope-array");
const array = s.structures.at(-1);
if (array) array.position = { ...array.position, x: -100 };
add("landing-pad");
const pad = s.structures.at(-1);
if (pad) pad.position = { x: 30, y: 10 };
s.nextStructureNumber = s.structures.length + 1;
s.food = { kilograms: 1450, stores: 2, kits: 11, nutrients: 230 };
s.fundingMillionDollars = 2500;
const robot = s.robots[0];
if (!robot) throw Error("No Robot");
while (s.robots.length < 8)
  s.robots.push({ ...robot, id: `robot-${s.robots.length + 1}` });
stockOf(s, "water-ice", 138000);
stockOf(s, "metals", 5000);
stockOf(s, "silicon", 500);
for (const part of s.stockpile.components)
  if (
    [
      "antenna-tile",
      "array-correlator",
      "hall-vault-section",
      "light-pipe",
      "airlock",
    ].includes(part.componentId)
  )
    part.count = 16;
for (const p of s.crew?.residents ?? [])
  if (p.id.endsWith("-0")) p.experienceDays = 1;
// No Act 8 history or production.
let game = load(JSON.stringify(doc));
const start = performance.now();
const reached: Record<string, number> = {};
let mass = 0,
  cost = 0,
  loadingSince: number | undefined;
function advance(minutes: number) {
  for (const e of game.advance(minutes))
    if (e.kind === "milestone-reached")
      reached[e.milestoneId] = e.atMinute / 1440;
}
const site =
  game.snapshot().undertakings.find((p) => p.kind === route)?.siteId ?? "";
for (let i = 0; i < 11; i++) {
  const id = `growing-hall-${i}`;
  check(game.fitCropKit(id));
  if (id === site) {
    for (let j = 0; j < 3; j++) check(game.installStage(id));
  }
  check(game.chooseCrop(id, "staple", "confirm"));
}
check(game.setPlantRecipe("array-works-0", "array-masts"));
for (const [role, id] of [
  ["botanist", 1],
  ["engineer", 2],
  ["medic", 3],
] as const) {
  check(game.startCourse(role, role + "-0", `scientist-${id}`));
  advance(240);
}
for (const [i, place] of [
  "dining-hall-0",
  "recreation-room-0",
  "exercise-room-0",
].entries())
  check(game.reserveCrew(`scientist-${i + 1}`, place));
check(game.setCrewJob("botanist", 12, 1));
check(game.setCrewJob("medic", 6, 1));
advance(1);
check(game.reserveCrew("scientist-2", undefined));
check(game.setCrewJob("engineer", 0, 1));
advance(719);
let dawn = 1,
  trough = Infinity;
for (let day = 1; day < landing + 105; day++) {
  const snap = game.snapshot(),
    w = snap.crew.presence;
  trough = Math.min(trough, snap.food.kilograms);
  assert.equal(snap.crew.payroll.arrearsMillionDollars, 0);
  assert.equal(snap.crew.casualties.length, 0);
  if (snap.ended || w.interruption) throw Error("interrupted");
  if (day >= 1 && day <= landing - 10 && (day - 1) % pace === 0) {
    const n = (day - 1) / pace;
    for (const role of ["botanist", "scientist", "medic", "geologist"]) {
      const p = game
        .snapshot()
        .crew.candidates.find((c) => c.specialism === role);
      if (!p) throw Error(role);
      check(game.bookCrew(p.id, `crew-habitat-${n}`));
    }
    check(game.setLaunchManifest([], true));
    if (game.snapshot().crew.forecast?.risk) check(game.acceptCrewRisk());
    mass += game.snapshot().launchManifest.payloadMassKilograms;
    cost += game.snapshot().launchManifest.costMillionDollars;
    check(game.sendLander());
  }
  if (day === 5) {
    if (route !== "garden")
      for (let i = 0; i < 3; i++) check(game.installStage(site));
    check(game.setPlantRecipe("array-works-0", "solar-panels"));
    if (route === "observatory")
      check(game.reserveCrew("scientist-0", "observatory"));
  }
  if (day === 7 && route === "works")
    check(game.reserveCrew("scientist-2", "works"));
  if (day === 11 && route === "garden") check(game.installStage(site));
  if (day === 12 && route === "works") {
    check(game.reserveCrew("scientist-2", undefined));
    check(game.setCrewJob("engineer", 0, 1));
  }
  if (route === "works" && [14, 36, 65].includes(day - landing)) {
    check(game.loadExports([{ resourceId: "assemblies", kilograms: 60 }]));
    loadingSince = day;
  } else if (loadingSince !== undefined) {
    const departure = game.sendLander();
    if (departure.ok) loadingSince = undefined;
    else if (day - loadingSince >= 14) check(departure);
  }
  if (day === landing + 88) {
    advance(719);
    const save = game.save();
    assert(Buffer.byteLength(save) < 16 * 1024 * 1024);
    game = load(save);
    assert.equal(game.snapshot().crew.presence.minutes, 127439);
    assert(
      !game.snapshot().milestones.reachedIds.includes("permanent-presence"),
    );
    advance(1);
    assert.equal(game.snapshot().crew.presence.best, 3);
    // Full tanks can take a few additional minutes to match all five opening levels.
    if (!landing) assert.equal(game.snapshot().milestones.currentId, undefined);
    advance(720);
  } else if (snap.lunation.minutesRemaining < 1440) {
    advance(snap.lunation.minutesRemaining);
    if (snap.lunation.part === "night")
      dawn = Math.min(dawn, game.snapshot().crew.night.weakest?.share ?? 0);
    advance(1440 - snap.lunation.minutesRemaining);
  } else advance(1440);
  const end = game.snapshot();
  if (!end.milestones.currentId) {
    assert.equal(Object.keys(reached).length, 8);
    assert.equal(end.crew.residents.length, 120);
    assert.equal(mass, landing ? 3000 : 0);
    assert.equal(cost, landing ? 1150 : 0);
    assert.equal(reached["permanent-presence"], reached["three-independent"]);
    assert(end.crew.presence.used > 0);
    assert(end.crew.presence.made >= end.crew.presence.used);
    assert.equal(load(game.save()).snapshot().milestones.currentId, undefined);
    console.log(
      JSON.stringify({
        job,
        seed,
        reached,
        mass,
        cost,
        dawn,
        trough,
        balances: end.crew.presence.balances,
        used: end.crew.presence.used,
        made: end.crew.presence.made,
        funding: end.fundingMillionDollars,
        dose: end.radiationDoseMillisieverts,
        shifts: end.crew.residents.reduce(
          (n, p) => n + (p.work?.productiveMinutes ?? 0) / 480,
          0,
        ),
        ice: end.bulkResources.find((r) => r.resourceId === "water-ice")
          ?.kilograms,
        structures: end.structures.length,
        seconds: (performance.now() - start) / 1000,
      }),
    );
    break;
  }
}

assert.equal(
  game.snapshot().milestones.currentId,
  undefined,
  JSON.stringify(game.snapshot().crew.presence),
);
