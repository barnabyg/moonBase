import assert from "node:assert/strict";
import { load, site } from "./arrival-trials";
import { check } from "./living-trials";
import { place } from "./long-game/industry";
import type { Campaign } from "../src/simulation";
import { MINUTES_PER_EARTH_DAY as day } from "./long-game/settings";

/** Wait for the last industrial cargo and ice expeditions, then start at midnight. */
export function prepare(game: Campaign) {
  const initial = game.snapshot().clock.elapsedMinutes;
  for (;;) {
    const s = game.snapshot();
    assert(!s.ended && s.clock.elapsedMinutes - initial < 20 * day);
    if (
      s.lander.state === "landed-free" &&
      !s.lander.cargo.length &&
      !s.unloading &&
      !s.exportLoading &&
      !s.expeditions.length
    )
      break;
    game.advance(120);
  }
  const extra = (day - (game.snapshot().clock.elapsedMinutes % day)) % day;
  if (extra) game.advance(extra);
  return game.save();
}
export type Route = "observatory" | "garden" | "works";
/** Continue from the industrial base or from the save made at 100 residents.
 * Launch times are measured from the first passenger order. */
export function playCrew(
  prefix: string,
  careful: boolean,
  route: Route = "observatory",
) {
  const report = (...data: unknown[]) => {
    console.log(route, ...data);
  };
  let game = load(prefix);
  const snapshot = () => game.snapshot();
  const pace = careful ? 12 : 10;
  // The two garden deliveries need a Robot to take Components off the Lander.
  const flight = (number: number) =>
    pace * (number - 1) +
    (route === "garden" ? 2 * Math.max(0, Math.min(2, number - 26)) : 0);
  const start =
    snapshot().clock.elapsedMinutes -
    (snapshot().crew.residents.length === 100 ? (flight(25) + 10) * day : 0);
  const elapsed = () => (snapshot().clock.elapsedMinutes - start) / day;
  const ids = (t: string) =>
    snapshot()
      .structures.filter((s) => s.structureTypeId === t)
      .map((s) => s.id);
  const home = ids("crew-habitat"),
    halls = ids("growing-hall");
  const radio = site(game, "radio-telescope-array"),
    works = site(game, "array-works");
  const first = site(game, "staffed-lab"),
    second = ids("staffed-lab")[1];
  let imports = 0,
    cost = 0;
  function advance(minutes: number) {
    for (const e of game.advance(minutes))
      if (e.kind === "milestone-reached" || e.kind === "project-completed")
        report(
          (e.atMinute - start) / day,
          e.kind === "milestone-reached" ? e.milestoneId : e.message,
        );
    const s = snapshot();
    assert(!s.ended, JSON.stringify(s.ended));
    assert(!s.crew.casualties.length);
    assert.equal(s.crew.payroll.arrearsMillionDollars, 0);
  }
  function until(days: number) {
    const minutes = start + days * day - snapshot().clock.elapsedMinutes;
    assert(minutes >= 0);
    if (minutes) advance(minutes);
  }
  // Rotate teams across all five vaults. Pack a full flight interval of food
  // until 100, then taper imports while the first staggered harvests mature.
  function book(number: number) {
    until(flight(number));
    const vault = home[(number - 1) % home.length];
    assert(vault);
    check(game.setLaunchManifest([]));
    for (const role of [
      "botanist",
      "scientist",
      "medic",
      number === 2 ? "geologist" : "engineer",
    ]) {
      const person = snapshot().crew.candidates.find(
        (c) => c.specialism === role,
      );
      assert(person);
      check(game.bookCrew(person.id, vault));
    }
    const packs =
      number <= 25
        ? Math.ceil((number * pace) / 10) + (number === 1 ? 20 : 0)
        : number === 26
          ? 3
          : number === 27
            ? 8
            : number === 28
              ? 10
              : 0;
    const cargo = packs ? [{ itemId: "food", count: packs }] : [];
    if (route === "garden") {
      if (number === 26) cargo.push({ itemId: "hall-vault-section", count: 4 });
      if (number === 27)
        cargo.push(
          { itemId: "light-pipe", count: 6 },
          { itemId: "airlock", count: 1 },
        );
    }
    check(game.setLaunchManifest(cargo, true));
    if (snapshot().crew.forecast?.risk) check(game.acceptCrewRisk());
    imports += snapshot().launchManifest.payloadMassKilograms;
    cost += snapshot().launchManifest.costMillionDollars;
    check(game.sendLander());
    const s = snapshot();
    report(
      "Flight",
      number,
      elapsed(),
      s.crew.residents.length,
      s.fundingMillionDollars,
      s.radiationDoseMillisieverts,
      s.food.kilograms,
      s.lifeSupport.map((l) => l.kilograms),
      s.bulkResources.find((t) => t.resourceId === "water-ice")?.kilograms,
    );
  }
  function run(t: string, on: boolean) {
    for (const s of snapshot().structures)
      if (s.structureTypeId === t && s.switchedOff === on)
        check(game.switchPlant(s.id, on ? "on" : "off"));
  }
  function firstHundred() {
    assert(second);
    const grid: { x: number; y: number }[] = [];
    for (let y = -112; y >= -225; y -= 15)
      for (let x = -105; x >= -225; x -= 15) grid.push({ x, y });
    const plan = (t: string) => {
      assert(place(game, snapshot(), t, grid), t);
    };
    for (const t of [
      "integrated-fabrication-plant",
      "circuit-board-plant",
      "vacuum-fabrication-plant",
      "grinding-line",
      "optics-works",
      "propellant-plant",
      "large-propellant-plant",
      "array-works",
    ])
      run(t, false);
    for (let i = 0; i < 3; i++) check(game.installStage(radio));
    run("bucket-wheel-digger", true);
    run("large-extraction-plant", false);
    run("extraction-plant", false);
    book(1);
    // Allow ten Earth Days plus travel for the Survey before fieldwork.
    check(game.startExpedition("survey"));
    until(10);
    assert.equal(snapshot().crew.residents.length, 4);
    book(2);
    check(game.startProject("sample-analysis", first));
    check(game.setCrewJob("scientist", 1, 1));
    check(game.setCrewJob("medic", 6, 1));
    check(game.setCrewJob("botanist", 1, 1));
    until(flight(2) + 2);
    check(game.startProject("water-recovery", first));
    check(game.setCrewJob("scientist", 6, 1));
    book(3);
    check(game.startFieldwork("prospecting-metals", "geologist-0"));
    // Leave the second scientist free for a paid brief in the same hour.
    check(game.setCrewJob(first, 1, 1));
    check(game.startProject("dust-profile", second));
    until(flight(3) + 3);
    check(game.setCrewJob(first, 3, 1));
    book(4);
    check(game.startProject("oxygen-recovery", second));
    until(flight(4) + 8);
    check(game.unlockDesign("water-recovery"));
    // The earlier water plants otherwise fill every tank before recovery can start.
    for (let i = 0; i < 5; i++) plan("water-recovery-plant");
    run("water-processing-plant", false);
    book(5);
    until(flight(5) + 6);
    check(game.unlockDesign("oxygen-recovery"));
    for (let i = 0; i < 5; i++) plan("carbon-dioxide-processor");

    check(game.startProject("advanced-purification", first));
    run("water-processing-plant", true);
    check(game.reserveCrew("engineer-0", "advanced-purification"));
    check(game.startProject("materials-study", second));
    book(6);
    until(flight(6) + 6);

    for (const id of ids("water-recovery-plant"))
      check(game.upgradePurification(id));
    check(game.setCrewJob("engineer", 0, 1));
    check(game.startProject("field-geology", first));
    check(game.setPlantRecipe(works, "thin-film-panels"));
    run("array-works", true);
    check(game.reserveCrew("engineer-1", works));
    until(flight(6) + 10);

    // A complete prefabricated kit wins ties over separate local parts.
    // Give every kit its own site before commissioning the local pair.
    const kits = snapshot()
      .stockpile.components.filter((p) => p.componentId.endsWith("-array-pack"))
      .reduce((n, p) => n + p.count, 0);
    for (let i = 0; i <= kits; i++) plan("solar-array");
    book(7);
    book(8);
    check(game.setPlantRecipe(works, "array-masts"));
    run("array-works", false);
    until(flight(8) + 4);
    check(game.reserveCrew("engineer-1", undefined));
    for (const role of ["engineer", "scientist", "medic", "botanist"])
      check(game.setCrewJob(role, 0, 1));
    book(9);
    assert.equal(snapshot().crew.advancedInstalled, 2);
    for (const [role, n] of [
      ["botanist", 1],
      ["engineer", 2],
      ["medic", 3],
    ] as const) {
      const tutor = snapshot().crew.residents.find(
        (p) =>
          p.specialism === role &&
          p.experienceDays > 0 &&
          !p.reservation &&
          !p.treatment,
      );
      assert(tutor, role);
      check(game.startCourse(role, tutor.id, `scientist-${n}`));
      advance(240);
    }
    for (const [i, t] of [
      "dining-hall",
      "recreation-room",
      "exercise-room",
    ].entries())
      check(game.reserveCrew(`scientist-${i + 1}`, site(game, t)));
    check(game.setCrewJob("medic", 6, 1));
    check(game.reserveCrew("scientist-0", "observatory"));
    advance(1);
    assert(snapshot().milestones.reachedIds.includes("home-grown-workforce"));
    // Hold back fresh production for a Lunation, keeping both recovered
    // streams flowing despite the storage cap. Refill before the final ramp.
    book(10);
    run("water-processing-plant", false);
    run("electrolysis-plant", false);
    book(11);
    for (const id of ids("electrolysis-plant").slice(0, 2))
      check(game.switchPlant(id, "on"));
    for (let i = 12; i <= 16; i++) book(i);
    check(game.reserveCrew("scientist-2", undefined));
    check(game.setCrewJob("engineer", 0, 1));
    run("electrolysis-plant", true);
    run("water-processing-plant", true);
    for (let i = 17; i <= 25; i++) book(i);
    until(flight(25) + 10);
    assert.equal(snapshot().crew.residents.length, 100);
    report(
      "At 100",
      snapshot().fundingMillionDollars,
      imports,
      cost,
      snapshot().milestones.currentId,
    );
    return game.save();
  }
  function finish() {
    const finalHall = halls.at(-1);
    assert.equal(halls.length, 11);
    assert(finalHall);
    const landing = flight(30) + 10;
    if (route !== "observatory") {
      check(game.reserveCrew("scientist-0", undefined));
      check(game.setCrewJob("scientist", 0, 1));
    }
    book(26);
    if (route === "works") {
      check(game.setPlantRecipe(works, "solar-panels"));
      run("array-works", true);
    }
    for (const id of halls) check(game.fitCropKit(id));
    check(game.setCrewJob("botanist", 12, 1));
    for (const [index, hall] of halls.slice(0, 10).entries()) {
      until(flight(26) + index);
      check(game.chooseCrop(hall, "staple", "confirm"));
      check(game.switchPlant(hall, "on"));
    }
    book(27);
    if (route === "works") {
      for (let j = 0; j < 3; j++) check(game.installStage(works));
      check(game.reserveCrew("scientist-2", "works"));
    }
    book(28);
    if (route === "works") {
      check(game.reserveCrew("scientist-2", undefined));
      check(game.setCrewJob("engineer", 0, 1));
      run("array-works", false);
    }
    check(game.switchPlant(finalHall, "on"));
    // Leave half a day of demand for the garden before the other halls fill the stores.
    until(flight(28) + (route === "garden" ? 3.5 : 3));
    if (route === "garden")
      for (let j = 0; j < 3; j++) check(game.installStage(finalHall));
    check(game.chooseCrop(finalHall, "staple", "confirm"));
    book(29);
    book(30);
    // Make room for recovered batches at the opening of the last window.
    until(landing - 1);
    run("water-processing-plant", false);
    run("electrolysis-plant", false);
    until(landing);
    run("water-processing-plant", true);
    run("electrolysis-plant", true);
    assert.equal(snapshot().crew.residents.length, 120);
    assert(snapshot().milestones.reachedIds.includes("hundred-residents"));
    game = load(game.save());
    const opening = snapshot();
    report(
      "At 120",
      opening.fundingMillionDollars,
      imports,
      cost,
      opening.crew.presence.balances,
    );
    let shipping = false;
    function tick(n: number) {
      advance(n);
      const s = snapshot();
      assert.equal(
        s.crew.presence.minutes,
        Math.min(
          s.crew.presence.span,
          s.clock.elapsedMinutes - start - landing * day,
        ),
        JSON.stringify(s.crew.presence),
      );
    }
    for (let i = 0; i < 88; i++) {
      if (route === "works" && [5, 35, 65].includes(i)) {
        assert(!shipping);
        check(game.loadExports([{ resourceId: "assemblies", kilograms: 60 }]));
        shipping = true;
      } else if (shipping) {
        const r = game.sendLander();
        if (r.ok) shipping = false;
        else if (r.reason !== "exports-loading") check(r);
      }
      tick(day);
      if (i % 10 === 9)
        report(
          "Independence day",
          i + 1,
          snapshot().food.kilograms,
          snapshot().crew.presence.outputs,
        );
    }
    // A missing final minute must survive a real player save and reload.
    tick(719);
    const save = game.save();
    assert(Buffer.byteLength(save) < 16 * 1024 * 1024);
    game = load(save);
    assert.equal(snapshot().crew.presence.minutes, 127439);
    tick(1);
    for (let i = 0; i < 24 * 15 && snapshot().milestones.currentId; i++)
      tick(60);
    const end = snapshot();
    assert(
      end.crew.presence.outputs.some(
        (o) => o.kind === route && o.hits.every(Boolean),
      ),
    );
    report(
      "Window",
      route,
      end.crew.presence,
      end.undertakings.map((p) => [p.kind, p.results]),
    );
    return game.save();
  }
  return { firstHundred, finish };
}
