import { describe, expect, it, vi } from "vitest";
import { catalogue, type Catalogue } from "../src/catalogue";
import {
  loadCampaign,
  type GameEvent,
  type GroundPosition,
  type ManifestLine,
  type Snapshot,
  type StructureSnapshot,
} from "../src/simulation";
import { scenario, scenarioOf, type Scenario } from "./scenario";
import { changed, worn } from "./worn";

// The Mission Director has to live in the Habitat through several round
// trips, and the Funding has to pay for more than one Launch. A round trip
// takes 3 Earth Days rather than 10, as trips take most of these tests' time
// and none of them looks at how long one takes.
vi.mock("../src/catalogue", async (importOriginal) => {
  const actual = await importOriginal<{ catalogue: Catalogue }>();
  const { safeHabitat } = await import("./safe-habitat");
  const { withoutDust } = await import("./without-dust");
  return {
    ...actual,
    catalogue: {
      ...safeHabitat(withoutDust(actual.catalogue), [
        "power",
        "radiation",
        "life-support",
        "solar-particle-events",
      ]),
      programmeGrantMillionDollars: 2000,
      lander: {
        ...actual.catalogue.lander,
        roundTripEarthDays: { toEarth: 1, turnaround: 1, toMoon: 1 },
      },
    },
  };
});

const landingSite = catalogue.landingSite.landerPosition;
const padSite: GroundPosition = { x: 40, y: 25 };
const habitatSite: GroundPosition = { x: 60, y: -10 };
/** Within the Plume Ejecta's reach of the landing site. */
const nearLandingSite: GroundPosition = { x: 10, y: 10 };

const padType = catalogue.structureTypes.find((type) => type.landingPad);
if (padType === undefined) throw new Error("expected a landing pad");
const padComponents: ManifestLine[] = padType.components.map((need) => ({
  itemId: need.componentId,
  count: need.count,
}));

/** Runs the game until the Robot has carried out every planned Construction. */
function buildAll(game: Scenario): Scenario {
  for (let hours = 0; game.state.constructions.length > 0; hours++) {
    if (hours > 10 * 24) throw new Error("The Constructions never finished.");
    game.advance({ hours: 1 });
  }
  return game;
}

function setManifest(game: Scenario, manifest: readonly ManifestLine[]): void {
  const result = game.campaign.setLaunchManifest(manifest);
  if (!result.ok) throw new Error(result.message);
}

function send(game: Scenario): void {
  const result = game.campaign.sendLander();
  if (!result.ok) throw new Error(result.message);
}

/** Skips from event to event until the event comes, returning every event on the way. */
function skipUntil(game: Scenario, kind: GameEvent["kind"]): GameEvent[] {
  const events: GameEvent[] = [];
  for (let skips = 0; !events.some((event) => event.kind === kind); skips++) {
    if (skips > 200) throw new Error(`No ${kind} event came.`);
    events.push(...game.campaign.advanceToNextEvent());
  }
  return events;
}

function structure(state: Snapshot, type: string): StructureSnapshot {
  const found = state.structures.find((s) => s.structureTypeId === type);
  if (found === undefined) throw new Error(`expected a ${type}`);
  return found;
}

function inStock(state: Snapshot, componentId: string): number {
  return (
    state.stockpile.components.find(
      (stock) => stock.componentId === componentId,
    )?.count ?? 0
  );
}

/**
 * The Mission Director in a Habitat, the Lander back at the landing site
 * from bringing a landing pad's Components, the pad commissioned, and a
 * light mast standing near the landing site. Played once, and loaded afresh
 * for each test.
 */
let withPadSave: string | undefined;
function withPad(): { game: Scenario; padId: string } {
  if (withPadSave === undefined) {
    const played = buildAll(
      scenario()
        .plan("habitat", habitatSite)
        .plan("light-mast", nearLandingSite),
    );
    const movedIn = played.campaign.moveMissionDirectorIn(
      structure(played.state, "habitat").id,
    );
    if (!movedIn.ok) throw new Error(movedIn.message);
    setManifest(played, padComponents);
    send(played);
    skipUntil(played, "lander-landed");
    buildAll(played.plan(padType?.id ?? "", padSite));
    withPadSave = played.campaign.save();
  }
  const loaded = loadCampaign(withPadSave);
  if (!loaded.ok) throw new Error(loaded.message);
  const game = scenarioOf(loaded.campaign);
  return { game, padId: structure(game.state, "landing-pad").id };
}

describe("the landing pad", () => {
  it("is built from Components that aren't in the starting stock", () => {
    const game = scenario().plan("landing-pad", padSite);

    game.advance({ hours: 12 });

    expect(game.state.constructions[0]?.waiting).toMatchObject({
      reason: "missing-components",
    });
  });

  it("has the Lander land on it from the next landing on, where take-offs and landings do no Plume Ejecta damage", () => {
    const { game, padId } = withPad();
    expect(game.state.lander.position).toEqual(landingSite);
    // Its next take-off is still from the landing site.
    expect(game.state.plumeEjecta).toMatchObject({ position: landingSite });
    const mast = () => structure(game.state, "light-mast").conditionPercent;
    const worn = mast() - catalogue.plumeEjecta.conditionLossPercent;

    send(game);
    skipUntil(game, "lander-took-off");
    expect(mast()).toBe(worn);
    expect(game.state.lander).toMatchObject({
      position: padSite,
      landingPadId: padId,
    });
    expect(game.state.plumeEjecta).toBeUndefined();

    const landing = skipUntil(game, "lander-landed");
    expect(landing.map((event) => event.kind)).not.toContain(
      "plume-ejecta-damage",
    );
    expect(game.state.lander).toMatchObject({
      state: "landed-free",
      position: padSite,
      landingPadId: padId,
    });

    send(game);
    const takeOff = skipUntil(game, "lander-took-off");
    expect(takeOff.map((event) => event.kind)).not.toContain(
      "plume-ejecta-damage",
    );
    expect(mast()).toBe(worn);
    expect(structure(game.state, "landing-pad").conditionPercent).toBe(100);
  });

  it("has the Robot carry the cargo from the Lander to the stockpile, where it joins the base's stock, while oxygen and water join the life support stocks on landing", () => {
    const { game } = withPad();
    const cargo: ManifestLine[] = [
      { itemId: "solar-panel", count: 2 },
      { itemId: "array-mast", count: 1 },
      { itemId: "oxygen", count: 1 },
    ];
    setManifest(game, cargo);
    send(game);
    // The starting stock's solar array Components are all used, so a second one waits.
    buildAll(game.plan("solar-array", { x: 20, y: -30 }));
    game.plan("solar-array", { x: -25, y: 25 });
    skipUntil(game, "lander-left-earth");
    const before = game.state;

    skipUntil(game, "lander-landed");

    const oxygen = (state: Snapshot) =>
      state.lifeSupport.find((stock) => stock.stockId === "oxygen")
        ?.kilograms ?? 0;
    expect(oxygen(game.state)).toBeGreaterThan(oxygen(before));
    expect(inStock(game.state, "solar-panel")).toBe(
      inStock(before, "solar-panel"),
    );
    expect(game.state.lander.cargo).toEqual([
      { componentId: "solar-panel", count: 2 },
      { componentId: "array-mast", count: 1 },
    ]);
    expect(game.state.unloading).toMatchObject({ collected: false });
    expect(game.state.constructions[0]?.waiting).toMatchObject({
      reason: "missing-components",
    });
    expect(game.campaign.sendLander()).toEqual({
      ok: false,
      reason: "cargo-aboard",
      message:
        "The Lander's cargo hasn't been unloaded yet. The Robot has to carry it to the stockpile first.",
    });

    const unloaded = skipUntil(game, "lander-unloaded");

    expect(unloaded).toContainEqual({
      kind: "lander-unloaded",
      atMinute: game.state.clock.elapsedMinutes,
      components: [
        { componentId: "solar-panel", count: 2 },
        { componentId: "array-mast", count: 1 },
      ],
    });
    expect(game.state.lander.cargo).toEqual([]);
    expect(game.state.unloading).toBeUndefined();
    expect(game.state.robots[0]?.carrying).toEqual([]);
    buildAll(game);
    expect(
      game.state.structures.filter((s) => s.structureTypeId === "solar-array"),
    ).toHaveLength(2);
    expect(game.campaign.sendLander()).toEqual({ ok: true });
  });

  it("finishes the current Work Order, unloads, then resumes the earlier build queue", () => {
    const { game, padId } = withPad();
    setManifest(game, [{ itemId: "mast-pole", count: 2 }]);
    send(game);
    skipUntil(game, "lander-left-earth");
    game.advance({
      minutes:
        (game.state.lander.legEndsAtMinute ?? 0) -
        game.state.clock.elapsedMinutes -
        2,
    });
    const mast = structure(game.state, "light-mast");
    expect(game.campaign.dismantleStructure(mast.id).ok).toBe(true);
    game.plan("light-mast", { x: -20, y: -25 });
    skipUntil(game, "lander-landed");
    expect(game.state.robots[0]?.activity).toMatchObject({
      structureId: mast.id,
    });
    const before = inStock(game.state, "mast-pole");

    const events = skipUntil(game, "lander-unloaded");

    expect(
      events.filter((event) => event.kind === "lander-unloaded"),
    ).toHaveLength(1);
    expect(game.state.robots[0]?.activity).toMatchObject({
      structureId: padId,
    });
    expect(inStock(game.state, "mast-pole")).toBe(before + 2);
    expect(game.state.dismantlings[0]).toMatchObject({
      stageProgress: 0,
      stage: "returning-components",
    });
    expect(game.campaign.sendLander()).toEqual({ ok: true });
    buildAll(game);
    expect(game.state.dismantlings).toHaveLength(0);
  });

  it("unloads once while a second Robot starts an earlier Construction", () => {
    const { game, padId } = withPad();
    setManifest(game, [{ itemId: "solar-panel", count: 2 }]);
    send(game);
    skipUntil(game, "lander-left-earth");
    game.advance({
      minutes:
        (game.state.lander.legEndsAtMinute ?? 0) -
        game.state.clock.elapsedMinutes -
        1,
    });
    const pair = scenarioOf(
      changed(game.campaign, (state) => {
        const robot = state.robots[0];
        if (!robot) throw new Error("expected a Robot");
        state.robots.push({ ...robot, id: "robot-2" });
      }),
    );
    pair.plan("light-mast", { x: -20, y: -25 });
    const before = inStock(pair.state, "solar-panel");
    skipUntil(pair, "lander-landed");
    expect(pair.state.robots[0]?.activity).toMatchObject({
      structureId: padId,
    });
    expect(pair.state.robots[1]?.activity).toMatchObject({
      structureId: pair.state.constructions[0]?.id,
    });
    skipUntil(pair, "lander-unloaded");
    expect(inStock(pair.state, "solar-panel")).toBe(before + 2);
    send(pair);
    buildAll(pair);
  });

  it("is kept clear of Structures while the Lander stands on it, as the landing site is", () => {
    const { game } = withPad();
    send(game);
    skipUntil(game, "lander-landed");

    for (const position of [padSite, landingSite]) {
      expect(
        game.campaign.checkPlacement({
          structureTypeId: "light-mast",
          position,
        }),
      ).toMatchObject({ ok: false, reason: "overlaps-lander" });
    }
  });

  it("can't be dismantled while the Lander stands on it; once it is gone, the Lander lands at the landing site again, with Plume Ejecta", () => {
    const { game, padId } = withPad();
    send(game);
    skipUntil(game, "lander-landed");

    expect(game.campaign.dismantleStructure(padId)).toEqual({
      ok: false,
      message:
        "The Lander stands on it. Send the Lander before dismantling it.",
    });

    send(game);
    skipUntil(game, "lander-took-off");
    expect(game.campaign.dismantleStructure(padId)).toEqual({ ok: true });
    expect(game.state.lander.position).toEqual(landingSite);
    expect(game.state.plumeEjecta).toMatchObject({ position: landingSite });
    const landing = skipUntil(game, "lander-landed");

    expect(game.state.lander).toMatchObject({
      position: landingSite,
      landingPadId: undefined,
    });
    expect(landing.map((event) => event.kind)).toContain("plume-ejecta-damage");
  });

  it("carries on unloading exactly as it would have after saving and loading", () => {
    const { game } = withPad();
    setManifest(game, [{ itemId: "battery-module", count: 3 }]);
    send(game);
    skipUntil(game, "lander-landed");
    game.advance({ minutes: 20 });

    const loaded = loadCampaign(game.campaign.save());
    if (!loaded.ok) throw new Error(loaded.message);
    expect(loaded.campaign.snapshot()).toEqual(game.state);

    expect(loaded.campaign.advance(24 * 60)).toEqual(
      game.campaign.advance(24 * 60),
    );
    expect(loaded.campaign.snapshot()).toEqual(game.state);
    expect(inStock(game.state, "battery-module")).toBeGreaterThanOrEqual(3);
  });

  it("counts the Lander as on a second landing pad it landed on while the first was Broken, once the first works again", () => {
    const { game, padId: firstPadId } = withPad();
    setManifest(game, padComponents);
    send(game);
    skipUntil(game, "lander-landed");
    buildAll(game.plan(padType.id, { x: -40, y: -30 }));
    const secondPadId =
      game.state.structures.find(
        (s) => s.structureTypeId === "landing-pad" && s.id !== firstPadId,
      )?.id ?? "";
    const broken = worn(game.campaign, firstPadId, 0);
    const sent = broken.sendLander();
    if (!sent.ok) throw new Error(sent.message);
    for (
      let skips = 0;
      broken.snapshot().lander.legEndsAtMinute !== undefined;
      skips++
    ) {
      if (skips > 200) throw new Error("The Lander never landed.");
      broken.advanceToNextEvent();
    }
    expect(broken.snapshot().lander.landingPadId).toBe(secondPadId);

    const mended = worn(broken, firstPadId, 100);

    expect(mended.snapshot().lander).toMatchObject({
      position: { x: -40, y: -30 },
      landingPadId: secondPadId,
    });
    expect(mended.snapshot().plumeEjecta).toBeUndefined();
    expect(mended.dismantleStructure(secondPadId)).toMatchObject({
      ok: false,
    });
  });
});
