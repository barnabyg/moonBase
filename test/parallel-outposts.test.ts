import { expect, it } from "vitest";
import { loadCampaign, type Campaign } from "../src/simulation";
import { parallelOutpostsSave } from "./try-scenarios/base";
import { saveWith, stockOf } from "./try-scenarios/save-editing";

const heritage = "heritage-monitoring";
const crater = "crater-mapping";
const day = 1440;

function load(file = parallelOutpostsSave()) {
  const result = loadCampaign(file);
  if (!result.ok) throw Error(result.message);
  return result.campaign;
}

function offer(game: Campaign, id: string) {
  const site = game.snapshot().outposts.find((o) => o.typeId === id);
  if (!site) throw Error("Missing Outpost");
  return site;
}

it("reserves each package once, even with another Rover free", () => {
  const game = load(
    saveWith(load(), (state) => {
      stockOf(state, "metals", 1499);
      stockOf(state, "propellant", 499);
    }),
  );
  expect(game.startExpedition(heritage)).toEqual({ ok: true });
  const before = game.save();
  expect(game.startExpedition(heritage)).toMatchObject({ reason: "under-way" });
  expect(offer(game, crater)).toMatchObject({
    metals: { free: 899, short: 1 },
    propellant: { free: 299, short: 1 },
  });
  expect(game.startExpedition(crater).ok).toBe(false);
  expect(game.save()).toBe(before);
});

it("keeps two sites independent across overlapping deliveries, expiry and a single reserve", () => {
  let game = load();
  const initial = game.snapshot();
  for (let wave = 0; wave < 3; wave++) {
    const [first, second] =
      wave === 1
        ? ([crater, heritage] as const)
        : ([heritage, crater] as const);
    expect(game.startExpedition(first)).toEqual({ ok: true });
    game.advance(day);
    expect(game.startExpedition(second)).toEqual({ ok: true });
    game.advance(day);
    game = load(game.save());
    expect(
      new Set(game.snapshot().expeditions.map((e) => e.roverId)).size,
    ).toBe(2);
    const receipts = game
      .advance(6 * day)
      .filter((e) => e.kind === "outpost-delivered");
    expect(receipts.map((e) => e.label)).toEqual(
      wave === 1
        ? ["Crater mapping Outpost", "Heritage monitoring Outpost"]
        : ["Heritage monitoring Outpost", "Crater mapping Outpost"],
    );
    for (const id of [heritage, crater])
      expect(offer(game, id).delivered).toBe(wave + 1);
    if (wave === 2)
      expect(receipts).toMatchObject([
        { funding: 100, science: 0 },
        { funding: 75, science: 60 },
      ]);
    else
      expect(receipts.every((e) => e.funding === 0 && e.science === 0)).toBe(
        true,
      );
  }
  expect(game.snapshot().fundingMillionDollars).toBe(
    initial.fundingMillionDollars + 175,
  );
  expect(game.snapshot().science).toBe(initial.science + 60);
  expect(game.startExpedition(crater)).toEqual({ ok: true });
  game = load(game.save());
  const paid = game.advance(30 * day).filter((e) => e.kind === "outpost-paid");
  expect(paid).toMatchObject([
    { label: "Heritage monitoring Outpost", funding: 150, science: 0 },
    { label: "Crater mapping Outpost", funding: 75, science: 45 },
  ]);
  expect(game.snapshot().fundingMillionDollars).toBe(
    initial.fundingMillionDollars + 400,
  );
  expect(game.snapshot().science).toBe(initial.science + 105);
  expect(offer(game, heritage).nextPaymentMinute).toBeUndefined();
  expect(offer(game, crater).nextPaymentMinute).toBeDefined();
  game = load(game.save());
  game.advance(30 * day);
  expect(offer(game, crater).nextPaymentMinute).toBeUndefined();
  expect(game.snapshot()).toMatchObject({
    fundingMillionDollars: initial.fundingMillionDollars + 475,
    science: initial.science + 150,
    surveyedLandmarkIds: initial.surveyedLandmarkIds,
    deposits: [],
    observingSites: [],
    exports: { sold: initial.exports.sold },
  });
});
