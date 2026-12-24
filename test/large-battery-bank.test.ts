import { describe, expect, it, vi } from "vitest";
import type { Catalogue } from "../src/catalogue";
import { unlock } from "./designs";
import { buildAll, scenario } from "./scenario";
import { networkOf } from "./snapshot-helpers";
import { structureType } from "./catalogue-helpers";

// Dust neither wears down nor coats anything, so that Structures generate
// and store just what the data catalogue sets, and no Machine draws power
// for a heater at Night. A large battery bank's Components come in the
// starting stock, so that no Launch has to bring them.
vi.mock("../src/catalogue", async (importOriginal) => {
  const actual = await importOriginal<{ catalogue: Catalogue }>();
  const { withoutDust } = await import("./without-dust");
  const { withoutCold } = await import("./without-cold");
  const base = withoutCold(withoutDust(actual.catalogue));
  const large = base.structureTypes.find(
    (type) => type.id === "large-battery-bank",
  );
  return {
    ...actual,
    catalogue: {
      ...base,
      startingStock: [...base.startingStock, ...(large?.components ?? [])],
    },
  };
});

const solarArray = structureType("solar-array");
const largeBatteryBank = structureType("large-battery-bank");

describe("a large battery bank", () => {
  it("once its Design is unlocked and it is built, stores as much as the data catalogue says, charging from a solar array's surplus in Daylight", () => {
    const game = scenario();
    unlock(game.campaign, largeBatteryBank.designId);
    game
      .plan(solarArray.id, { x: 20, y: 12 })
      .plan(largeBatteryBank.id, { x: 30, y: 25 });
    buildAll(game, 5);
    const batteryId =
      game.state.structures.find(
        (structure) => structure.structureTypeId === largeBatteryBank.id,
      )?.id ?? "";
    const before = networkOf(game.state, batteryId).storedKilowattHours;

    game.advance({ hours: 1 });
    const after = networkOf(game.state, batteryId).storedKilowattHours;
    // Long enough to fill it from the solar array's surplus, still in the
    // first Daylight.
    game.advance({ earthDays: 4 });

    expect(game.state.lunation.part).toBe("daylight");
    const surplus =
      solarArray.power.generationKilowatts -
      solarArray.power.drawKilowatts -
      largeBatteryBank.power.drawKilowatts;
    expect(after - before).toBeCloseTo(surplus);
    expect(networkOf(game.state, batteryId)).toMatchObject({
      storedKilowattHours: largeBatteryBank.power.storageKilowattHours,
      storageCapacityKilowattHours: largeBatteryBank.power.storageKilowattHours,
      consumptionKilowatts:
        solarArray.power.drawKilowatts + largeBatteryBank.power.drawKilowatts,
      powered: true,
    });
  });
});
