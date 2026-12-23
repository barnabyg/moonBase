import { expect, it } from "vitest";
import { loadCampaign, type Campaign } from "../src/simulation";
import type { CampaignState } from "../src/simulation/campaign";
import { loadSample } from "./sample-saves";
import { fillStocks, saveWith, stockOf } from "./try-scenarios/save-editing";
import { worn } from "./worn";

const day = 1440;
const driver = "driver";

function load(text: string) {
  const result = loadCampaign(text);
  if (!result.ok) throw Error(result.message);
  return result.campaign;
}

// A working Habitat and a separate network for the driver. Its tower draws
// 0.2 kW even when the driver is idle, and has ample surplus in Daylight.
function base(metals = 5500) {
  const doc = JSON.parse(
    saveWith(loadSample("version-22.moonbase"), (state) => {
      state.unlockedDesignIds.push("parts-machining", "propellant-production");
      stockOf(state, "metals", metals);
      stockOf(state, "propellant", 1000);
      fillStocks(state);
    }),
  ) as { state: CampaignState };
  const state = doc.state;
  // The original small bank runs dry before the fabricator reopens.
  const bank = state.structures.find(
    (s) => s.structureTypeId === "battery-bank",
  );
  if (!bank) throw Error("Missing battery bank");
  bank.structureTypeId = "large-battery-bank";
  bank.storedKilowattHours = 800;
  const array = state.structures[0];
  if (!array) throw Error("Missing solar array");
  const start = { x: 50, y: 25 };
  const end = { x: 65, y: 25 };
  state.structures.push(
    {
      ...array,
      id: "tower",
      structureTypeId: "concentrator-tower",
      position: start,
      dustCoatingPercent: 0,
    },
    {
      ...array,
      id: driver,
      structureTypeId: "mass-driver",
      position: end,
      dustCoatingPercent: 0,
      powered: false,
    },
  );
  state.cables.push({
    fromStructureId: "tower",
    toStructureId: driver,
    start,
    end,
    route: [start, end],
    complete: true,
  });
  state.launchManifest = [];
  state.exportsToLoad = [];
  state.fundingMillionDollars = 0;
  return load(JSON.stringify(doc));
}

it.each([0, 1, 2, 6])(
  "plans a driver with %i spares but only builds with two",
  (count) => {
    const game = load(
      saveWith(loadSample("version-22.moonbase"), (state) => {
        state.unlockedDesignIds.push(
          "parts-machining",
          "propellant-production",
        );
        const spare = state.stockpile.components.find(
          (c) => c.componentId === "spare-component",
        );
        if (!spare) throw Error("Missing spare Component stock");
        spare.count = count;
      }),
    );
    const spares = () =>
      game
        .snapshot()
        .stockpile.components.find((c) => c.componentId === "spare-component")
        ?.count;
    const plan = { structureTypeId: "mass-driver", position: { x: 30, y: 35 } };
    expect(game.planConstruction(plan).ok).toBe(true);
    expect(spares()).toBe(count);
    game.advance(2 * day);
    const snapshot = game.snapshot();
    if (count < 2) {
      expect(snapshot.constructions).toMatchObject([
        {
          componentsTaken: false,
          waiting: {
            reason: "missing-components",
            missing: [{ componentId: "spare-component", count: 2 - count }],
          },
        },
      ]);
      expect(snapshot.massDrivers).toHaveLength(0);
      expect(spares()).toBe(count);
    } else {
      expect(snapshot.massDrivers).toMatchObject([{ sections: 0 }]);
      expect(spares()).toBe(count - 2);
    }
  },
);

function complete(game: Campaign) {
  for (let sections = 1; sections <= 3; sections++) {
    expect(game.installMassDriverSection(driver)).toMatchObject({
      ok: true,
      event: { kind: "mass-driver-section-installed", sections },
    });
  }
  expect(game.installMassDriverSection(driver).ok).toBe(false);
}

function draw(game: Campaign) {
  return game
    .snapshot()
    .power.networks.find((n) => n.structureIds.includes(driver))
    ?.consumptionKilowatts;
}

it.each(["parts-machining", "propellant-production"])(
  "requires %s alongside the other Design",
  (design) => {
    const plan = { structureTypeId: "mass-driver", position: { x: 30, y: 35 } };
    const game = base();
    expect(game.checkPlacement(plan).ok).toBe(true);
    const locked = load(
      saveWith(loadSample("version-22.moonbase"), (state) => {
        state.unlockedDesignIds.push(
          design === "parts-machining"
            ? "propellant-production"
            : "parts-machining",
        );
      }),
    );
    expect(locked.checkPlacement(plan)).toMatchObject({
      ok: false,
      reason: "design-locked",
    });
  },
);

it("keeps partial sections across reload and loses them on dismantling", () => {
  const game = base(2999);
  expect(game.installMassDriverSection(driver).ok).toBe(true);
  const restored = load(game.save());
  expect(restored.snapshot().massDrivers[0]).toMatchObject({
    sections: 1,
    freeKilograms: 1499,
    status: "incomplete",
  });
  const before = restored.save();
  expect(restored.installMassDriverSection(driver).ok).toBe(false);
  expect(restored.orderMassDriverShipment(driver).ok).toBe(false);
  expect(restored.save()).toBe(before);
  expect(restored.dismantleStructure(driver).ok).toBe(true);
  expect(restored.installMassDriverSection(driver).ok).toBe(false);
  restored.advance(day);
  expect(restored.snapshot().massDrivers).toEqual([]);
  expect(
    restored.snapshot().bulkResources.find((r) => r.resourceId === "metals")
      ?.kilograms,
  ).toBe(1499);
});

it("counts pending metals once, checking again before each spend", () => {
  const game = base(5000);
  complete(game);
  const cargo = [{ resourceId: "metals", kilograms: 400 }];
  expect(game.loadExports(cargo).ok).toBe(true);
  expect(game.snapshot().massDrivers[0]?.freeKilograms).toBe(100);
  const before = game.save();
  expect(game.orderMassDriverShipment(driver).ok).toBe(false);
  expect(game.save()).toBe(before);
  expect(game.loadExports([]).ok).toBe(true);
  expect(game.orderMassDriverShipment(driver).ok).toBe(true);
  expect(game.snapshot().massDrivers[0]?.freeKilograms).toBe(0);
});

it("pauses without draw, pays once on Skip and waits ten days from payment", () => {
  const game = base();
  complete(game);
  expect(game.orderMassDriverShipment(driver)).toMatchObject({
    ok: true,
    event: { kind: "mass-driver-shipment-ordered", kilograms: 500 },
  });
  const before = game.save();
  expect(game.orderMassDriverShipment(driver).ok).toBe(false);
  expect(game.dismantleStructure(driver).ok).toBe(false);
  expect(game.save()).toBe(before);
  game.advance(day);
  expect(draw(game)).toBeCloseTo(20.2);
  expect(game.switchPlant(driver, "off").ok).toBe(true);
  game.advance(60);
  const resumed = load(game.save());
  expect(draw(resumed)).toBeCloseTo(0.2);
  expect(resumed.snapshot().massDrivers[0]).toMatchObject({
    status: "off",
    shipmentMinutes: day,
    freeKilograms: 500,
  });
  expect(resumed.switchPlant(driver, "on").ok).toBe(true);
  resumed.advance(day - 1);
  expect(resumed.snapshot().fundingMillionDollars).toBe(0);
  expect(resumed.advanceToNextEvent()).toContainEqual({
    kind: "mass-driver-shipment-paid",
    structureId: driver,
    atMinute: resumed.snapshot().clock.elapsedMinutes,
    earnedMillionDollars: 200,
  });
  const paid = load(resumed.save());
  expect(paid.snapshot().massDrivers[0]).toMatchObject({
    cooldownMinutes: 10 * day,
    status: "cooldown",
  });
  paid.advance(10 * day - 1);
  expect(paid.snapshot().massDrivers[0]?.cooldownMinutes).toBe(1);
  expect(paid.orderMassDriverShipment(driver).ok).toBe(false);
  paid.advance(1);
  expect(paid.snapshot().fundingMillionDollars).toBe(200);
  expect(paid.orderMassDriverShipment(driver).ok).toBe(true);
});

it.each([
  [driver, "broken"],
  ["tower", "power"],
] as const)("stalls without operating draw if %s fails", (id, status) => {
  const game = base();
  complete(game);
  expect(game.orderMassDriverShipment(driver).ok).toBe(true);
  game.advance(30);
  const interrupted = worn(game, id, 0, 0);
  interrupted.advance(15);
  expect(interrupted.snapshot().massDrivers[0]).toMatchObject({
    status,
    shipmentMinutes: 30,
  });
  expect(draw(interrupted) ?? 0).toBeLessThan(1);
});

it("funds a Launch before the Lander reaches Earth, without an Earth sale", () => {
  const game = base();
  complete(game);
  expect(game.sendLander().ok).toBe(true);
  game.advance(1);
  const idle = load(game.save());
  expect(game.orderMassDriverShipment(driver).ok).toBe(true);
  game.advance(2 * day);
  idle.advance(2 * day);
  expect(game.snapshot().exports).toEqual(idle.snapshot().exports);
  expect(game.snapshot().lander).toEqual(idle.snapshot().lander);
  const order = [{ itemId: "propellant-cooler", count: 1 }];
  expect(idle.setLaunchManifest(order)).toMatchObject({
    ok: false,
    reason: "over-funding",
  });
  expect(game.setLaunchManifest(order).ok).toBe(true);
});

it("rejects a shipment already paid or claiming all productive minutes", () => {
  const game = base();
  complete(game);
  expect(game.orderMassDriverShipment(driver).ok).toBe(true);
  const doc = JSON.parse(game.save()) as { state: CampaignState };
  doc.state.driverPaidAt = doc.state.elapsedMinutes;
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
  delete doc.state.driverPaidAt;
  doc.state.driverShipment = {
    structureId: driver,
    productiveMinutes: 2 * day,
  };
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
});
