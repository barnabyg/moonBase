import assert from "node:assert/strict";
import { load, site } from "./arrival-trials";
import { check } from "./living-trials";
import { playReferenceCampaign } from "./reference-campaign";
import { longGameSteps } from "./long-game";
const seed = Number(process.argv[2] ?? 20261025);
const started = performance.now();
let prefix = "";
const run = playReferenceCampaign(
  [
    ...longGameSteps,
    {
      milestoneId: undefined,
      description: "Branch before the first crew flight",
      play(p) {
        prefix = p.campaign.save();
      },
    },
  ],
  (day) => {
    console.log(day, performance.now() - started);
  },
  100,
  seed,
);
if (run.failure || !prefix) throw Error(run.failure ?? "No checkpoint");
for (const cautious of [false, true]) {
  const game = load(prefix);
  console.log({ seed, cautious });
  const base = game.snapshot(),
    vault = site(game, "crew-habitat"),
    radio = site(game, "radio-telescope-array");
  let mass = 0;
  function advance(days: number) {
    const events = game.advance(Math.round(days * 1440));
    for (const e of events) if (e.kind === "milestone-reached") console.log(e);
    const s = game.snapshot();
    console.log(
      "day",
      s.clock.elapsedMinutes / 1440,
      s.crew.residents.length,
      s.fundingMillionDollars,
      s.radiationDoseMillisieverts,
      s.food.kilograms,
      s.crew.sustainability.stocks,
      s.milestones.currentId,
      s.ended,
      s.crew.casualties.length,
      mass,
    );
    if (s.ended || s.crew.casualties.length) throw Error("ended");
  }
  console.log(base.fundingMillionDollars, base.radiationDoseMillisieverts);
  check(game.connectVault(vault));
  for (const t of base.structures) {
    if (
      [
        "optics-works",
        "grinding-line",
        "vacuum-fabrication-plant",
        "circuit-board-plant",
      ].includes(t.structureTypeId) &&
      !t.switchedOff
    )
      check(game.switchPlant(t.id, "off"));
    if (t.structureTypeId === "large-extraction-plant")
      check(game.setPlantRecipe(t.id, "oxygen"));
    if (t.structureTypeId === "workshop" && t.switchedOff)
      check(game.switchPlant(t.id, "on"));
  }
  const cargo = [
    { itemId: "vault-section", count: 2 },
    { itemId: "airlock", count: 1 },
    { itemId: "crop-kit", count: 1 },
    { itemId: "nutrients", count: 8 },
    { itemId: "array-correlator", count: 1 },
  ];
  const locked = !game.setLaunchManifest(cargo).ok;
  if (locked) {
    advance(2);
    check(game.setLaunchManifest(cargo));
    check(game.sendLander());
  }
  mass += game.snapshot().launchManifest.payloadMassKilograms;
  advance(2);
  check(game.testVault(vault, 4));
  advance(1);
  check(game.testVault(vault, 0));
  advance(locked ? 10 : 6);
  if (
    !base.stockpile.components.some(
      (c) => c.componentId === "antenna-tile" && c.count >= 16,
    )
  ) {
    const works = site(game, "array-works");
    check(game.switchPlant(works, "on"));
    check(game.setLaunchManifest([{ itemId: "antenna-tile", count: 16 }]));
    mass += game.snapshot().launchManifest.payloadMassKilograms;
    check(game.sendLander());
    advance(14);
    check(game.switchPlant(works, "off"));
  }
  for (let i = 0; i < 3; i++) check(game.installStage(radio));
  check(
    game.planConstruction({
      structureTypeId: "staffed-lab",
      position: { x: 101, y: -117 },
    }),
  );
  advance(5);
  for (let i = 0; i < 3; i++) {
    check(game.suggestCrew(vault));
    check(
      game.setLaunchManifest(
        [
          { itemId: "food", count: i === 0 ? 12 : 6 },
          { itemId: "oxygen", count: 8 },
          ...(i === 2 ? [{ itemId: "water-purifier", count: 2 }] : []),
        ],
        true,
      ),
    );
    if (game.snapshot().crew.forecast?.risk) check(game.acceptCrewRisk());
    mass += game.snapshot().launchManifest.payloadMassKilograms;
    check(game.sendLander());
    advance(10);
    if (i === 0) {
      const house = site(game, "greenhouse");
      check(game.fitCropKit(house));
      check(game.chooseCrop(house, "staple", "confirm"));
      check(game.switchPlant(house, "on"));
      check(game.setCrewJob("botanist", 1, 1));
      check(game.startProject("sample-analysis", site(game, "staffed-lab")));
      check(game.setCrewJob("scientist", 1, 1));
      advance(2);
      check(game.reserveCrew("scientist-0", "observatory"));
      advance(1);
    }
    if (cautious) advance(2);
  }
  const lab = site(game, "staffed-lab");
  check(game.reserveCrew("scientist-0", undefined));
  check(game.setCrewJob("observatory", 0, 1));
  check(game.startProject("water-recovery", lab));
  check(game.setCrewJob("scientist", 3, 1));
  advance(12);
  check(game.unlockDesign("water-recovery"));
  check(
    game.planConstruction({
      structureTypeId: "water-recovery-plant",
      position: { x: 115, y: -117 },
    }),
  );
  advance(4);
  check(game.startCourse("botanist", "botanist-0", "engineer-0"));
  advance(15);
  const final = game.snapshot();
  assert.equal(final.crew.residents.length, 12);
  for (const goal of [
    "dozen-lunation",
    "trained-here",
    "local-stage",
    "first-operation",
  ])
    assert(final.milestones.reachedIds.includes(goal));
  console.log("goals", final.milestones.reachedIds);
}
