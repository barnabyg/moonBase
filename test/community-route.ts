import assert from "node:assert/strict";
import { check, expansionPlants } from "./living-trials";
import { load } from "./arrival-trials";

export function expandCommunity(game: ReturnType<typeof load>) {
  const day = 1440,
    start = game.snapshot().clock.elapsedMinutes;
  assert.equal(game.snapshot().milestones.currentId, "place-to-gather");
  let dawn = 1,
    mass = 0,
    launchCost = 0,
    paid = 0;
  const reached: Record<string, number> = {};
  function advance(minutes: number) {
    const phase = game.snapshot().lunation;
    if (minutes > phase.minutesRemaining) {
      advance(phase.minutesRemaining);
      advance(minutes - phase.minutesRemaining);
      return;
    }
    for (const e of game.advance(minutes)) {
      if (e.kind === "milestone-reached")
        reached[e.milestoneId] = (e.atMinute - start) / day;
    }
    const snap = game.snapshot();
    if (phase.part === "night" && minutes === phase.minutesRemaining)
      dawn = Math.min(dawn, snap.crew.night.weakest?.share ?? 0);
    assert(!snap.ended);
    assert.equal(snap.crew.casualties.length, 0);
    assert.equal(snap.crew.payroll.arrearsMillionDollars, 0);
    assert.equal(snap.crew.sustainability.population.interruption, undefined);
    assert.equal(snap.crew.sustainability.independent.lastImport, undefined);
  }
  const contractsLab = "staffed-lab-0",
    studiesLab = "staffed-lab-1",
    works = "array-works-0";
  const scientists = 3,
    contract = "grain-survey";
  function launch(i: number) {
    const home = "crew-habitat-" + String(2 + Math.floor(i / 5));
    for (const role of ["scientist", "botanist", "engineer", "medic"]) {
      const p = game
        .snapshot()
        .crew.candidates.find((p) => p.specialism === role);
      if (!p) throw Error(role);
      check(game.bookCrew(p.id, home));
    }
    const payload =
      i < 2
        ? [
            { itemId: "vault-section", count: 2 },
            { itemId: "airlock", count: 1 },
          ]
        : [];
    check(game.setLaunchManifest(payload, true));
    const manifest = game.snapshot().launchManifest;
    mass += manifest.payloadMassKilograms;
    launchCost += manifest.costMillionDollars;
    if (game.snapshot().crew.forecast?.risk) check(game.acceptCrewRisk());
    check(game.sendLander());
  }
  expansionPlants(game, "on");
  for (let i = 4; i < 9; i++) {
    const id = "growing-hall-" + String(i);
    check(game.fitCropKit(id));
    check(game.chooseCrop(id, "staple", "confirm"));
    check(game.switchPlant(id, "on"));
  }
  check(game.setCrewJob("botanist", 9, 1));
  check(game.setCrewJob("scientist", scientists + 1, 1));
  check(game.setCrewJob(contractsLab, scientists, 1));
  check(game.startProject("sample-analysis", studiesLab));
  check(game.startFieldwork("prospecting-metals", "geologist-0"));
  check(game.setPlantRecipe(works, "array-masts"));
  let roomsStaffed = false,
    atHundred = 0;
  for (let i = 0; i < 189; i++) {
    const snap = game.snapshot();
    if (i % 10 === 0 && i <= 130)
      assert.equal(snap.crew.residents.length, 48 + 4 * (i / 10));
    // Relieve the original full vaults ahead of the last arrival.
    if (i === 120) {
      for (const person of ["scientist-0", "scientist-8"])
        check(game.relocateCrew(person, "crew-habitat-4"));
    }
    if (i < 130 && i % 10 === 0) launch(i / 10);
    if (i === 2) {
      check(game.switchPlant(works, "off"));
      check(game.startProject("materials-study", studiesLab));
    }
    if (i === 9) {
      check(game.startProject("field-geology", studiesLab));
      check(game.startExpedition("survey"));
    }
    if (i === 11 || i === 21) {
      check(
        game.planConstruction({
          structureTypeId: i === 11 ? "dining-hall" : "recreation-room",
          position: { x: i === 11 ? 23 : 25, y: i === 11 ? 22 : 38 },
        }),
      );
    }
    if (i === 18) {
      const silicon = snap.bulkResources.find(
        (r) => r.resourceId === "silicon",
      );
      assert(
        silicon && silicon.kilograms >= 12,
        "Need silicon for a local panel",
      );
      check(game.setPlantRecipe(works, "thin-film-panels"));
      check(game.switchPlant(works, "on"));
      check(game.reserveCrew("engineer-0", works));
    }
    if (i === 23) {
      check(game.switchPlant(works, "off"));
      check(
        game.planConstruction({
          structureTypeId: "solar-array",
          position: { x: 15, y: 54 },
        }),
      );
    }
    // Two spare halls can stop once the early harvests have filled the stores.
    if (i === 30) {
      for (const id of ["growing-hall-7", "growing-hall-8"])
        check(game.switchPlant(id, "off"));
    }
    if (
      i >= 35 &&
      !roomsStaffed &&
      snap.structures.some((s) => s.structureTypeId === "dining-hall") &&
      snap.structures.some((s) => s.structureTypeId === "recreation-room")
    ) {
      roomsStaffed = true;
      check(game.setCrewJob("botanist", 10, 1));
      check(game.setCrewJob("medic", 5, 1));
      const rec = snap.structures.find(
        (s) => s.structureTypeId === "recreation-room",
      );
      if (!rec) throw Error("Missing recreation");
      check(game.reserveCrew("engineer-1", rec.id));
    }
    if (i === 130) {
      atHundred = snap.fundingMillionDollars;
      // 130 surveys fund the flights and $292M in staggered wages.
      assert.equal(atHundred, 4310 + 130 * 15 - launchCost - 292);
      assert.equal(snap.crew.residents.length, 100);
      game = load(game.save());
    }
    // Reload one minute before both clocks reach a full Lunation.
    if (i === 159) {
      advance(719);
      game = load(game.save());
      assert.equal(game.snapshot().milestones.currentId, "hundred-residents");
      advance(1);
      assert.equal(
        game.snapshot().fundingMillionDollars,
        atHundred + 8 * 15 - 100,
      );
      advance(720);
      assert.equal(Object.keys(reached).length, 8);
      continue;
    }
    // One grant per day during expansion. Eight in each of two payroll cycles after landing.
    if (i < 130 || (i - 130) % 30 < 8) {
      check(game.startProject(contract, contractsLab));
      paid++;
    }
    advance(day);
  }
  const end = load(game.save()).snapshot();
  console.log(
    JSON.stringify({
      atHundred,
      mass,
      launchCost,
      ice: end.bulkResources.find((r) => r.resourceId === "water-ice")
        ?.kilograms,
      paid,
      dawn,
      reached,
      funding: end.fundingMillionDollars,
      food: end.food.kilograms,
      stocks: end.crew.sustainability.stocks,
      dose: end.radiationDoseMillisieverts,
      windows: end.crew.community.windows,
      spares: end.stockpile.components.find(
        (c) => c.componentId === "spare-component",
      )?.count,
    }),
  );
  assert.equal(end.crew.contractsPaid, paid);
  assert.equal(end.crew.community.windows.healthy, 42480);
  assert(dawn >= 0.2);
  assert.equal(mass, 10600);
  assert.equal(launchCost, 5110);
  assert.equal(end.crew.payroll.perLunation, 100);
  assert.equal(paid, 146);
  assert.equal(end.fundingMillionDollars, atHundred + 16 * 15 - 2 * 100);
  assert.equal(end.milestones.currentId, "lunar-university");
  assert.equal(end.clock.elapsedMinutes - start, 189 * day);
}
