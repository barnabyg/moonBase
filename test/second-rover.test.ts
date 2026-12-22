import { describe, expect, it, vi } from "vitest";
import { catalogue, type Catalogue } from "../src/catalogue";
import {
  loadCampaign,
  type Campaign,
  type GameEvent,
  type GroundPosition,
  type Snapshot,
} from "../src/simulation";
import {
  describeFleet,
  describeRoverCost,
  formatExpeditionLine,
} from "../src/ui/status-panel-expedition-text";
import { roverLabel } from "../src/ui/labels";
import { findDesign, unlock } from "./designs";
import { scenario, scenarioOf, type Scenario } from "./scenario";

// A second Rover, and an Expedition for each Rover (#355, ADR-0016). Two
// Robots at the landing site; the Mission Director lives in the Habitat
// safely through a Launch's round trip, nothing strikes at random and nobody
// digs Regolith, so that the Robots have nothing to do but what a test gives
// them, and the Funding pays for more than one Launch.
vi.mock("../src/catalogue", async (importOriginal) => {
  const actual = await importOriginal<{ catalogue: Catalogue }>();
  const { safeHabitat } = await import("./safe-habitat");
  const { withTwoRobots } = await import("./two-robots");
  const { withoutDigging } = await import("./without-digging");
  const { withoutMicrometeorites } = await import("./without-micrometeorites");
  return {
    ...actual,
    catalogue: {
      ...withTwoRobots(
        withoutMicrometeorites(
          withoutDigging(
            safeHabitat(actual.catalogue, [
              "power",
              "radiation",
              "life-support",
              "solar-particle-events",
            ]),
          ),
        ),
      ),
      programmeGrantMillionDollars: 2000,
    },
  };
});

const SURVEYS = "survey-expeditions";
const PROSPECTING = "prospecting-expeditions";
const ROVERS = "rovers";
/** Clear of the Lander, the Machines and the first Rover, further from both Robots than it. */
const SECOND_ROVER_SPOT: GroundPosition = { x: -10, y: 14 };

const roverItem = catalogue.launch.items.find(
  ({ brings }) => brings.kind === "rover",
);
if (roverItem === undefined) throw new Error("expected a Rover Launch item");
const robotItem = catalogue.launch.items.find(
  ({ brings }) => brings.kind === "robot",
);
if (robotItem === undefined) throw new Error("expected a Robot Launch item");
const ROVER_ITEM_ID = roverItem.id;
const roversDesign = findDesign(ROVERS);

/** The parts of a save document's state these tests change. */
interface SavedState {
  launchManifest: { itemId: string; count: number }[];
  unlockedDesignIds: string[];
  rovers: Record<string, unknown>[];
  robots: Record<string, unknown>[];
  stockpile: { components: { componentId: string; count: number }[] };
}

/** The Campaign as saved, changed as given, then loaded. */
function changed(
  campaign: Campaign,
  change: (state: SavedState) => void,
): Campaign {
  const document = JSON.parse(campaign.save()) as { state: SavedState };
  change(document.state);
  const loaded = loadCampaign(JSON.stringify(document));
  if (!loaded.ok) throw new Error(loaded.message);
  return loaded.campaign;
}

/**
 * A base an hour in, with these Designs unlocked, the two Robots, and a
 * Rover at each spot after the first, each as the first is but for where it
 * stands and its Condition.
 */
function baseWith(
  designs: readonly string[],
  rovers: readonly { position: GroundPosition; conditionPercent?: number }[] = [
    { position: SECOND_ROVER_SPOT },
  ],
): Scenario {
  const game = scenario().advance({ hours: 1 });
  return scenarioOf(
    changed(game.campaign, (state) => {
      state.unlockedDesignIds.push(...designs);
      const [first] = state.rovers;
      for (const [index, rover] of rovers.entries()) {
        state.rovers.push({
          ...first,
          id: `rover-${index + 2}`,
          position: rover.position,
          conditionPercent: rover.conditionPercent ?? 100,
        });
      }
    }),
  );
}

function bulk(state: Snapshot, resourceId: string): number {
  return (
    state.bulkResources.find((stock) => stock.resourceId === resourceId)
      ?.kilograms ?? 0
  );
}

function started(game: Scenario, typeId?: string): void {
  const result = game.campaign.startExpedition(typeId);
  if (!result.ok) throw new Error(result.message);
}

/** Skips from event to event until every Expedition is over, returning the events on the way. */
function untilAllBack(game: Scenario): GameEvent[] {
  const events: GameEvent[] = [];
  for (let skips = 0; game.state.expeditions.length > 0; skips++) {
    if (skips > 300) throw new Error("The Expeditions never came back.");
    events.push(...game.campaign.advanceToNextEvent());
  }
  return events;
}

function distance(a: GroundPosition, b: GroundPosition): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

describe("the Rover Launch item", () => {
  const one = { itemId: ROVER_ITEM_ID, count: 1 };
  const limit = {
    ok: false,
    reason: "rover-limit",
    message:
      "The fleet limit is 2 Rovers, including the starting Rover and any on order.",
  };
  it("counts duplicate lines together and frees a removed order", () => {
    const { campaign } = scenario();
    unlock(campaign, ROVERS);
    expect(campaign.setLaunchManifest([one])).toEqual({ ok: true });
    expect(campaign.setLaunchManifest([one, one])).toMatchObject(limit);
    expect(campaign.setLaunchManifest([{ ...one, count: 2 }])).toMatchObject(
      limit,
    );
    expect(campaign.snapshot().launchManifest.items).toEqual([one]);
    expect(campaign.setLaunchManifest([])).toEqual({ ok: true });
    expect(campaign.setLaunchManifest([one])).toEqual({ ok: true });
  });
  it("counts Broken Rovers and those on Expeditions", () => {
    const game = baseWith(
      [SURVEYS, PROSPECTING, ROVERS],
      [{ position: SECOND_ROVER_SPOT, conditionPercent: 0 }],
    );
    started(game);
    expect(game.campaign.setLaunchManifest([one])).toMatchObject(limit);
  });
  it("keeps larger saved fleets usable and lets older orders shrink but not grow", () => {
    const game = baseWith(
      [SURVEYS, PROSPECTING, ROVERS],
      [{ position: SECOND_ROVER_SPOT }, { position: { x: -15, y: 14 } }],
    );
    const old = changed(game.campaign, (s) => {
      s.unlockedDesignIds.push("robots");
      s.launchManifest = [{ ...one, count: 2 }];
    });
    expect(old.snapshot().rovers).toHaveLength(3);
    expect(old.snapshot().launchManifest.items).toEqual([{ ...one, count: 2 }]);
    expect(
      old.setLaunchManifest([
        { ...one, count: 2 },
        { itemId: "robot", count: 1 },
      ]),
    ).toEqual({ ok: true });
    expect(old.setLaunchManifest([one])).toEqual({ ok: true });
    expect(old.setLaunchManifest([one, one])).toMatchObject(limit);
    expect(old.setLaunchManifest([])).toEqual({ ok: true });
    expect(old.setLaunchManifest([one])).toMatchObject(limit);
    expect(old.startExpedition()).toEqual({ ok: true });
  });
  it("costs what a Robot does, behind the Rovers Design, a Mobility Design past both Survey and Prospecting Expeditions", () => {
    expect(roverItem).toMatchObject({
      designId: ROVERS,
      massKilograms: robotItem.massKilograms,
      priceMillionDollars: robotItem.priceMillionDollars,
    });
    expect(roverItem.massKilograms).toBe(300);
    expect(roverItem.priceMillionDollars).toBe(50);
    expect(roversDesign).toMatchObject({
      category: "mobility",
      starting: false,
      scienceCost: 60,
    });
    expect([...roversDesign.prerequisiteDesignIds].sort()).toEqual(
      [PROSPECTING, SURVEYS].sort(),
    );
  });

  it("comes with a Research Task that needs the Design and pays its Science back", () => {
    const tasks = catalogue.researchTasks.filter(
      ({ requiresDesignId }) => requiresDesignId === ROVERS,
    );

    expect(tasks).toHaveLength(1);
    expect(tasks[0]?.science).toBeGreaterThanOrEqual(roversDesign.scienceCost);
  });

  it("can't be put on the Launch manifest before its Design is unlocked, naming the Design", () => {
    const { campaign } = scenario();

    expect(
      campaign.setLaunchManifest([{ itemId: roverItem.id, count: 1 }]),
    ).toMatchObject({
      ok: false,
      reason: "design-locked",
      message: `Rover needs the ${roversDesign.label} Design unlocked first.`,
    });
  });
});

describe("a Rover shipped by Launch", () => {
  const habitatSite: GroundPosition = { x: 25, y: -20 };
  const arraySite: GroundPosition = { x: 20, y: 12 };

  /**
   * A base whose Mission Director lives in the Habitat, with a solar array
   * and a battery bank to plug into, the Rovers Design unlocked and a Rover
   * landed by Launch.
   */
  function landedRover(legacyOrder = false): Scenario {
    let game = scenario()
      .plan("habitat", habitatSite)
      .plan("solar-array", arraySite)
      .plan("battery-bank", { x: 26, y: 8 });
    unlock(game.campaign, ROVERS);
    for (let hours = 0; game.state.constructions.length > 0; hours++) {
      if (hours > 20 * 24) throw new Error("The Constructions never finished.");
      game.advance({ hours: 1 });
    }
    const habitat = game.state.structures.find(
      ({ structureTypeId }) => structureTypeId === "habitat",
    );
    const movedIn = game.campaign.moveMissionDirectorIn(habitat?.id ?? "");
    if (!movedIn.ok) throw new Error(movedIn.message);
    const manifest = game.campaign.setLaunchManifest([
      { itemId: ROVER_ITEM_ID, count: 1 },
    ]);
    if (!manifest.ok) throw new Error(manifest.message);
    const sent = game.campaign.sendLander();
    if (!sent.ok) throw new Error(sent.message);
    if (legacyOrder) {
      for (let skips = 0; !game.state.launchManifest.locked; skips++) {
        if (skips > 200) throw new Error("The manifest never locked.");
        game.campaign.advanceToNextEvent();
      }
      game = scenarioOf(
        changed(game.campaign, (s) => {
          s.launchManifest = [{ itemId: ROVER_ITEM_ID, count: 2 }];
        }),
      );
    }
    for (let skips = 0; game.state.rovers.length < 2; skips++) {
      if (skips > 200) throw new Error("The Rover never landed.");
      game.campaign.advanceToNextEvent();
    }
    return game;
  }

  it("delivers a larger locked order from an older save and blocks further orders", () => {
    const game = landedRover(true);
    expect(game.state.rovers).toHaveLength(3);
    expect(
      game.campaign.setLaunchManifest([{ itemId: ROVER_ITEM_ID, count: 1 }]),
    ).toMatchObject({ ok: false, reason: "rover-limit" });
  });

  it("is set down beside the Lander as it lands, numbered after the first, at full Condition, clear of the Lander and the first Rover", () => {
    const game = landedRover();
    const [first, second] = game.state.rovers;
    const lander = game.state.lander.position;
    const radius = catalogue.rover.footprintRadiusMetres;

    expect(second).toMatchObject({ id: "rover-2", conditionPercent: 100 });
    if (first === undefined || second === undefined) {
      throw new Error("expected two Rovers");
    }
    expect(distance(second.position, lander)).toBeGreaterThan(
      catalogue.lander.footprintRadiusMetres + radius,
    );
    expect(distance(second.position, lander)).toBeLessThan(
      catalogue.lander.footprintRadiusMetres + radius + 5,
    );
    expect(distance(second.position, first.position)).toBeGreaterThan(
      2 * radius,
    );
    expect(roverLabel(second.id, game.state.rovers)).toBe("Rover 2");
    expect(roverLabel(second.id, [second])).toBe("Rover");
  });

  it("is parked and plugged in for the Night, like the first", () => {
    const game = landedRover();
    for (let hours = 0; game.state.lunation.part !== "night"; hours++) {
      if (hours > 40 * 24) throw new Error("Night never came.");
      game.advance({ hours: 1 });
    }
    game.advance({ hours: 1 });

    expect(game.state.rovers.map(({ pluggedIn }) => pluggedIn)).toEqual([
      true,
      true,
    ]);
  });

  it("is maintained once it is worn, like the first", () => {
    const landed = landedRover();
    const game = scenarioOf(
      changed(landed.campaign, (state) => {
        const second = state.rovers.find(({ id }) => id === "rover-2");
        if (second !== undefined) second["conditionPercent"] = 30;
        // Enough spare Components for every Maintenance due.
        state.stockpile.components = [
          ...state.stockpile.components.filter(
            ({ componentId }) =>
              componentId !== catalogue.maintenance.spareComponentId,
          ),
          { componentId: catalogue.maintenance.spareComponentId, count: 100 },
        ];
      }),
    );
    for (let hours = 0; ; hours++) {
      if (hours > 10 * 24) throw new Error("It was never maintained.");
      game.advance({ hours: 1 });
      const second = game.state.rovers.find(({ id }) => id === "rover-2");
      if (second?.conditionPercent === 100) break;
    }

    expect(
      game.state.rovers.find(({ id }) => id === "rover-2")?.conditionPercent,
    ).toBe(100);
  });
});

describe("an Expedition for each Rover", () => {
  it("sends the nearest free Rover with the Robot that would reach it soonest, then the next with the other Robot", () => {
    const game = baseWith([SURVEYS]);
    const nearestRobot = (roverId: string) => {
      const rover = game.state.rovers.find(({ id }) => id === roverId);
      if (rover === undefined) throw new Error(`expected ${roverId}`);
      return [...game.state.robots].sort(
        (a, b) =>
          distance(a.position, rover.position) -
          distance(b.position, rover.position),
      )[0]?.id;
    };
    const firstRobot = nearestRobot("rover-1");

    started(game, "water-ice");
    started(game, "survey");

    expect(game.state.expeditions).toMatchObject([
      { typeId: "water-ice", roverId: "rover-1", robotId: firstRobot },
      { typeId: "survey", roverId: "rover-2" },
    ]);
    expect(game.state.expeditions[1]?.robotId).not.toBe(firstRobot);
    expect(game.state.expedition).toEqual(game.state.expeditions[0]);
  });

  it("brings back what each went for, and Skip to next event stops for each leaving and returning", () => {
    const game = baseWith([SURVEYS]);
    const ice = bulk(game.state, "water-ice");
    const science = game.state.science;
    started(game, "water-ice");
    started(game, "survey");

    const events = untilAllBack(game);

    expect(
      events.filter(({ kind }) => kind === "expedition-left"),
    ).toHaveLength(2);
    expect(
      events.filter(
        ({ kind }) =>
          kind === "expedition-returned" || kind === "survey-returned",
      ),
    ).toHaveLength(2);
    expect(bulk(game.state, "water-ice")).toBeGreaterThanOrEqual(ice + 200);
    expect(game.state.science).toBeGreaterThanOrEqual(science + 25);
  });

  it("lets the same type go twice at once, for twice the load", () => {
    const game = baseWith([]);
    const ice = bulk(game.state, "water-ice");
    started(game, "water-ice");
    started(game, "water-ice");

    untilAllBack(game);

    expect(bulk(game.state, "water-ice")).toBeGreaterThanOrEqual(ice + 400);
  });

  it("finds a Deposit with the first of two Prospecting Expeditions back, and none with the second", () => {
    const game = baseWith([PROSPECTING]);
    started(game, "prospecting-metals");
    game.advance({ hours: 2 });
    started(game, "prospecting-metals");

    const returned = untilAllBack(game).flatMap((event) =>
      event.kind === "expedition-returned" ? [event] : [],
    );

    expect(returned.map(({ kilograms }) => kilograms)).toEqual([30, 30]);
    expect(returned.map(({ depositKindId }) => depositKindId)).toEqual([
      "metals",
      undefined,
    ]);
    expect(game.state.deposits.map(({ kindId }) => kindId)).toEqual(["metals"]);
  });

  it("is refused with no free Rover, saying so", () => {
    const game = baseWith([]);
    started(game);
    started(game);

    expect(game.campaign.startExpedition()).toEqual({
      ok: false,
      reason: "no-free-rover",
      message: "No Rover is free: all 2 Rovers are on Expeditions.",
    });
    expect(game.state.expeditionForecasts).toEqual([]);
    expect(describeRoverCost(game.state, "water-ice")).toBe(
      "Every Rover is on an Expedition.",
    );
  });

  it("is refused with no free Robot, saying so", () => {
    const game = baseWith(
      [],
      [{ position: SECOND_ROVER_SPOT }, { position: { x: -14, y: 10 } }],
    );
    started(game);
    started(game);

    expect(game.campaign.startExpedition()).toEqual({
      ok: false,
      reason: "no-free-robot",
      message: "No Robot is free: all 2 Robots are on Expeditions.",
    });
  });

  it("passes a Broken Rover over for one that isn't", () => {
    const game = baseWith([], [{ position: SECOND_ROVER_SPOT }]);
    const broken = scenarioOf(
      changed(game.campaign, (state) => {
        const first = state.rovers.find(({ id }) => id === "rover-1");
        if (first !== undefined) first["conditionPercent"] = 0;
      }),
    );

    expect(broken.state.expeditionForecasts[0]?.roverId).toBe("rover-2");
    started(broken);

    expect(broken.state.expeditions[0]?.roverId).toBe("rover-2");
    expect(broken.campaign.startExpedition()).toEqual({
      ok: false,
      reason: "rover-broken",
      message:
        "The only Rover not on an Expedition is Broken, and can't be driven until it has been maintained.",
    });
  });

  it("passes a Rover too worn for a type over for one that would come back, and forecasts for the Rover that would go", () => {
    const game = baseWith(
      [SURVEYS],
      [{ position: SECOND_ROVER_SPOT, conditionPercent: 30 }],
    );
    const forecastFor = (typeId: string) =>
      game.state.expeditionForecasts.find((each) => each.typeId === typeId);

    // The nearest is the first Rover, at full Condition, for every type.
    expect(forecastFor("water-ice")?.roverId).toBe("rover-1");
    started(game, "water-ice");
    // Only the worn one is free: too worn for a Survey, and said so.
    expect(forecastFor("survey")).toEqual({
      typeId: "survey",
      roverId: "rover-2",
      comesBack: false,
    });
    expect(describeRoverCost(game.state, "survey")).toBe(
      "Rover 2 30% now: it wouldn't make it back. Maintain it first.",
    );
    expect(game.campaign.startExpedition("survey")).toMatchObject({
      ok: false,
      reason: "rover-too-worn",
      message: expect.stringContaining(
        "The Rover wouldn't make it back: its Condition is 30%",
      ) as string,
    });
  });

  it("sends a Landmark only once at a time, however many Rovers are free", () => {
    const game = baseWith([SURVEYS]);
    started(game, "old-landing-site");

    expect(game.campaign.startExpedition("old-landing-site")).toEqual({
      ok: false,
      reason: "under-way",
      message: "An Expedition to the old landing site is already under way.",
    });
    expect(game.campaign.startExpedition("survey")).toEqual({ ok: true });
  });

  it("keeps both Expeditions under way through a save, and both come back", () => {
    const game = baseWith([SURVEYS]);
    started(game, "water-ice");
    started(game, "survey");
    game.advance({ earthDays: 1 });
    const before = game.state.expeditions;

    const loaded = loadCampaign(game.campaign.save());
    if (!loaded.ok) throw new Error(loaded.message);
    const reloaded = scenarioOf(loaded.campaign);

    expect(reloaded.state.expeditions).toEqual(before);
    untilAllBack(reloaded);
    expect(reloaded.state.expeditions).toEqual([]);
  });

  it("refuses a save with one Rover on two Expeditions", () => {
    const game = baseWith([]);
    started(game);
    const document = JSON.parse(game.campaign.save()) as {
      state: { expeditions: Record<string, unknown>[] };
    };
    const [first] = document.state.expeditions;
    document.state.expeditions.push({ ...first, robotId: "robot-2" });

    expect(loadCampaign(JSON.stringify(document))).toMatchObject({
      ok: false,
      reason: "damaged",
    });
  });
});

describe("the Expeditions screen's and status panel's words for several Rovers", () => {
  it("say how many Rovers and Robots are free, and how many Robots sending one would leave", () => {
    const game = baseWith([]);

    expect(describeFleet(game.state)).toBe(
      "Free: 2 of 2 Rovers, 2 of 2 Robots. Sending one leaves 1 Robot at the base.",
    );
    started(game);
    expect(describeFleet(game.state)).toBe(
      "Free: 1 of 2 Rovers, 1 of 2 Robots. Sending one leaves no Robot at the base, so every Work Order waits.",
    );
    started(game);
    expect(describeFleet(game.state)).toBe(
      "Free: 0 of 2 Rovers, 0 of 2 Robots. Wait for a Rover to return and finish unloading.",
    );
  });

  it("show how many are under way on the status panel's line, and each on hovering over it", () => {
    const game = baseWith([SURVEYS]);
    started(game, "water-ice");
    started(game, "survey");
    for (
      let hours = 0;
      game.state.expeditions.some(({ stage }) => stage !== "away");
      hours++
    ) {
      if (hours > 24) throw new Error("They never both left the map.");
      game.advance({ hours: 1 });
    }

    const line = formatExpeditionLine(game.state);

    expect(line.value).toMatch(/^2 under way, next back in \d/);
    expect(line.explanation).toContain("Water ice, Rover 1: away, back in");
    expect(line.explanation).toContain("Survey, Rover 2: away, back in");
  });

  it("name the Rover a row's cost describes once there is more than one", () => {
    const game = baseWith([]);

    expect(describeRoverCost(game.state, "water-ice")).toMatch(
      /^Rover 1 100% now: away for /,
    );
    started(game);
    expect(describeRoverCost(game.state, "water-ice")).toMatch(
      /^Rover 2 100% now: away for /,
    );
  });
});

describe("a base with one Rover", () => {
  it("sends it as before, and says the Rover is on an Expedition when asked for another", () => {
    const game = scenario();
    const forecasts = game.state.expeditionForecasts;

    expect(forecasts.every(({ roverId }) => roverId === "rover-1")).toBe(true);
    started(game);
    expect(game.campaign.startExpedition()).toMatchObject({
      ok: false,
      reason: "no-free-rover",
      message: "No Rover is free: the Rover is on an Expedition.",
    });
  });
});
