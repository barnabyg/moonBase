import { describe, expect, it } from "vitest";
import { catalogue } from "../src/catalogue";
import { buildAll, scenario, scenarioOf } from "./scenario";
import {
  addComponents,
  saveWith,
  unlockEverything,
} from "./try-scenarios/save-editing";
import {
  loadCampaign,
  hasDesignsFor,
  isOnSale,
  isPlannedAsItself,
} from "../src/simulation";
import { findStructureType } from "../src/simulation/construction";

const structureType = (id: string) => {
  const found = findStructureType(id);
  if (found === undefined) throw new Error(`expected a ${id}`);
  return found;
};

const launchItem = (id: string) => {
  const found = catalogue.launch.items.find((item) => item.id === id);
  if (found === undefined) throw new Error(`expected a ${id}`);
  return found;
};

describe("the battery banks", () => {
  it("come in two sizes, each in a plain cabinet or a Whipple-shielded one", () => {
    expect(
      catalogue.structureTypes
        .filter((type) => type.batteryBank !== undefined)
        .map((type) => [type.id, type.batteryBank]),
    ).toEqual([
      ["battery-bank", { large: false, shielded: false }],
      ["whipple-shielded-battery-bank", { large: false, shielded: true }],
      ["large-battery-bank", { large: true, shielded: false }],
      ["whipple-shielded-large-battery-bank", { large: true, shielded: true }],
    ]);
  });

  it.each([
    ["large-battery-banks", "whipple-shielding"],
    ["whipple-shielding", "large-battery-banks"],
  ])(
    "offers each cabinet separately when %s is unlocked before %s",
    (first, second) => {
      const banks = (designs: string[]) =>
        catalogue.structureTypes
          .filter((type) => type.batteryBank !== undefined)
          .filter(isPlannedAsItself)
          .filter((type) => hasDesignsFor(type, designs))
          .map(({ id }) => id);
      const unlocked = ["battery-banks"];
      expect(banks(unlocked)).toEqual(["battery-bank"]);
      unlocked.push(first);
      expect(banks(unlocked)).toEqual([
        "battery-bank",
        first === "large-battery-banks"
          ? "large-battery-bank"
          : "whipple-shielded-battery-bank",
      ]);
      unlocked.push(second);
      expect(banks(unlocked)).toEqual([
        "battery-bank",
        "whipple-shielded-battery-bank",
        "large-battery-bank",
        "whipple-shielded-large-battery-bank",
      ]);
    },
  );

  it("retains each built and planned cabinet across a save and reload", () => {
    const game = buildAll(scenario().plan("battery-bank", { x: 20, y: 12 }));
    game.plan("battery-bank", { x: 30, y: 12 });
    const unlocked = loadCampaign(
      saveWith(game.campaign, (state) => {
        unlockEverything(state);
        addComponents(
          state,
          structureType("whipple-shielded-large-battery-bank").components,
        );
      }),
    );
    if (!unlocked.ok) throw new Error(unlocked.message);
    const mixed = buildAll(
      scenarioOf(unlocked.campaign).plan(
        "whipple-shielded-large-battery-bank",
        { x: 20, y: 45 },
      ),
    );
    mixed.plan("large-battery-bank", { x: 32, y: 45 });
    mixed.plan("whipple-shielded-battery-bank", { x: 20, y: 30 });
    const loaded = loadCampaign(mixed.campaign.save());
    if (!loaded.ok) throw new Error(loaded.message);
    const { structures, constructions } = loaded.campaign.snapshot();
    expect(structures.map((s) => s.structureTypeId)).toEqual([
      "battery-bank",
      "battery-bank",
      "whipple-shielded-large-battery-bank",
    ]);
    expect(constructions.map((s) => s.structureTypeId)).toEqual([
      "large-battery-bank",
      "whipple-shielded-battery-bank",
    ]);
  });

  it("builds a Whipple-shielded large battery bank as a large battery bank in a large Whipple-shielded cabinet, which a strike takes a quarter as much from", () => {
    const plain = structureType("large-battery-bank");
    const shielded = structureType("whipple-shielded-large-battery-bank");

    expect(shielded.label).toBe("Whipple-shielded large battery bank");
    expect(shielded.components).toEqual([
      { componentId: "large-battery-module", count: 4 },
      { componentId: "large-whipple-cabinet", count: 1 },
    ]);
    expect(shielded.hazardMultipliers).toEqual({
      ...plain.hazardMultipliers,
      micrometeorites: 0.25,
    });
    expect(shielded.power).toEqual(plain.power);
  });

  it("makes the large Whipple-shielded cabinet clearly heavier and dearer than a large cabinet or a Whipple-shielded one", () => {
    const large = launchItem("large-whipple-cabinet");
    for (const other of ["large-battery-cabinet", "whipple-cabinet"]) {
      expect(large.massKilograms).toBeGreaterThan(
        launchItem(other).massKilograms + 100,
      );
      expect(large.priceMillionDollars).toBeGreaterThan(
        launchItem(other).priceMillionDollars + 5,
      );
    }
  });

  it("sells the large Whipple-shielded cabinet only once both Whipple shielding and Large battery banks are unlocked, whichever came first", () => {
    const cabinet = launchItem("large-whipple-cabinet");
    const starting = catalogue.designs
      .filter((design) => design.starting)
      .map(({ id }) => id);

    expect(isOnSale(cabinet, [...starting, "whipple-shielding"])).toBe(false);
    expect(isOnSale(cabinet, [...starting, "large-battery-banks"])).toBe(false);
    expect(
      isOnSale(cabinet, [
        ...starting,
        "large-battery-banks",
        "whipple-shielding",
      ]),
    ).toBe(true);
  });

  it("keeps the plain cabinets on sale beside the shielded ones", () => {
    const everything = catalogue.designs.map(({ id }) => id);
    for (const id of [
      "battery-cabinet",
      "whipple-cabinet",
      "large-battery-cabinet",
      "large-whipple-cabinet",
    ]) {
      expect(isOnSale(launchItem(id), everything)).toBe(true);
    }
  });
});
