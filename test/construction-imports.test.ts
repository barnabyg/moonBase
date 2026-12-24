import { expect, it } from "vitest";
import { findStructureType } from "../src/simulation";
import { constructionOrder } from "../src/ui/construction-imports";
import { scenario } from "./scenario";
import { withFunding } from "./worn";

const bank = findStructureType("battery-bank");
if (!bank) throw new Error("Missing battery bank");

it("keeps unrelated imports and counts stock, cargo and existing orders once", () => {
  const game = scenario();
  game.campaign.setLaunchManifest([
    { itemId: "battery-module", count: 1 },
    { itemId: "water", count: 1 },
  ]);
  const state = game.state;
  const plan = constructionOrder(
    {
      ...state,
      stockpile: {
        ...state.stockpile,
        components: [{ componentId: "battery-module", count: 1 }],
      },
      lander: {
        ...state.lander,
        cargo: [{ componentId: "battery-cabinet", count: 1 }],
      },
    },
    bank,
    0,
  );
  expect(plan.items).toEqual([
    { itemId: "battery-module", count: 2 },
    { itemId: "water", count: 1 },
  ]);
  expect(plan.cost).toBe(state.launchManifest.costMillionDollars + 6);
  expect(plan.reason).toBe("");
});

it("includes the launch fee and refuses a locked manifest", () => {
  const state = withFunding(scenario().campaign, 169).snapshot();
  const empty = { ...state, stockpile: { ...state.stockpile, components: [] } };
  expect(constructionOrder(empty, bank, 0).reason).toBe(
    "Short of funding by $1M.",
  );
  expect(
    constructionOrder(
      { ...empty, launchManifest: { ...state.launchManifest, locked: true } },
      bank,
      0,
    ).reason,
  ).toContain("locked");
});
