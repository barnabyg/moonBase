import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { expect } from "vitest";
import type { Campaign, Snapshot } from "../src/simulation";
import { load } from "./arrival-trials";
import { saveWith, stockOf } from "./try-scenarios/save-editing";
import type { CampaignState } from "../src/simulation/campaign";
import { succeed } from "./reference-campaign";

const day = 1440;
// The two long-game checkpoints and the adjustments below are described in docs/balancing.md.
function prepare(act: 3 | 4) {
  const checkpoint = load(
    gunzipSync(
      readFileSync(
        new URL(`./act-${act}-industry.moonbase.gz`, import.meta.url),
      ),
    ).toString(),
  );
  expect(checkpoint.snapshot().milestones.currentActId).toBe(`act-${act}`);
  const doc = JSON.parse(checkpoint.save()) as { state: CampaignState };
  const state = doc.state;
  if (act === 4) {
    const robot = state.robots[0];
    if (!robot) throw Error("Missing Robot");
    state.robots.push({
      ...robot,
      id: "robot-2",
      conditionPercent: 100,
      activity: { kind: "idle" },
      workOrder: undefined,
    });
  }
  const game = load(JSON.stringify(doc));
  if (act === 4)
    succeed(
      game.planConstruction({
        structureTypeId: "mass-driver",
        position: { x: 66, y: 2 },
      }),
      "Mass driver",
    );
  game.advance(3 * day);
  const ready = load(
    saveWith(game, (s) => {
      s.surveyedLandmarkIds = [
        "old-landing-site",
        "far-crater-rim",
        "lava-tube-skylight",
      ];
      // Both builds lack just the part a Workshop can make.
      const imports = new Map<string, number>([
        [shell, 0],
        ["propellant-cooler", 1],
        [vault, 7],
        ["deep-life-support-core", 1],
        ["airlock", 1],
      ] as const);
      for (const stock of s.stockpile.components)
        stock.count = imports.get(stock.componentId) ?? stock.count;
      if (act === 4) s.science = 1740;
      s.fundingMillionDollars = act === 4 ? 293 : 575;
      stockOf(s, "metals", act === 3 ? 700 : 10000);
      stockOf(s, "propellant", act === 3 ? 108 : 1000);
    }),
  );
  for (const t of ready.snapshot().structures)
    if (t.structureTypeId.includes("propellant-plant") && t.switchedOff)
      succeed(ready.switchPlant(t.id, "on"), "Liquefier");

  return ready.save();
}

export const station = "remote-research-station";
export const crater = "crater-mapping";
export const heritage = "heritage-monitoring";
export const shell = "propellant-tank-shell";
export const vault = "vault-section";
function kg(s: Snapshot, id: string) {
  return s.bulkResources.find((r) => r.resourceId === id)?.kilograms ?? 0;
}
type Route =
  | typeof station
  | typeof crater
  | typeof heritage
  | typeof shell
  | typeof vault
  | "combined"
  | "ignored"
  | "driver"
  | "tanker";
export function play(
  act: 3 | 4,
  route: Route,
  replay: "large advances" | "hourly with reload" = "large advances",
) {
  const hourly = replay === "hourly with reload";
  const save = prepare(act);
  let game = load(save);
  const start = game.snapshot();
  const manifest = [{ itemId: vault, count: 1 }];
  expect(game.setLaunchManifest(manifest)).toMatchObject({
    reason: "over-funding",
  });
  expect(game.setLaunchManifest([{ itemId: vault, count: 5 }])).toMatchObject({
    reason: "over-payload-mass",
  });
  expect(start.researchTask?.rate).toBe(1);
  expect(start.unlockedDesignIds).not.toContain("crew-habitats");
  const all = route === "combined";
  const site = all
    ? station
    : [station, crater, heritage].find((x) => x === route);
  orderAtBase(game, start, route);
  const dispatches = [0, 7 * day, 14 * day];
  const tanker = 24 * day;
  const end = 30 * day;
  const stops = [4 * day, ...dispatches.slice(1), tanker, end];
  let dusk: Snapshot | undefined;
  const events = [];
  for (let t = 0; t < end;) {
    if (site && dispatches.includes(t))
      succeed(game.startExpedition(site), site);
    if (t === 4 * day) checkConstruction(game, route);
    if (all && t === tanker) {
      expect(kg(game.snapshot(), "propellant")).toBe(1011);
      succeed(game.refuelTanker(), "Late tanker");
      expect(game.refuelTanker().ok).toBe(false);
    }
    if (hourly && t === start.lunation.minutesRemaining) {
      dusk = game.snapshot();
      expect(dusk.lunation).toEqual({
        part: "night",
        minutesRemaining: 228 * 60,
      });
    }
    if (
      dusk &&
      t === start.lunation.minutesRemaining + dusk.lunation.minutesRemaining
    ) {
      // The third station load is the only stock change during Night.
      const dawn = game.snapshot();
      expect(kg(dusk, "propellant") - kg(dawn, "propellant")).toBe(400);
      expect(kg(dusk, "metals") - kg(dawn, "metals")).toBeCloseTo(1200);
    }
    const next = stops.find((at) => at > t) ?? end;
    const dt = hourly ? 60 : next - t;
    events.push(...game.advance(dt));
    t += dt;
    if (hourly && t === day) game = load(game.save());
  }

  const s = game.snapshot();
  const receipts = events.flatMap((e) =>
    e.kind === "workshop-unit-completed" ||
    e.kind === "mass-driver-shipment-paid" ||
    e.kind === "outpost-delivered"
      ? [e.atMinute - start.clock.elapsedMinutes]
      : [],
  );
  expect(s.ended).toBeUndefined();
  expect(s.researchTask?.minutesLeft).toBe(
    (start.researchTask?.minutesLeft ?? 0) - end,
  );
  expect(s.researchQueue).toEqual(start.researchQueue);
  expect(s.exports.aboard).toEqual(start.exports.aboard);
  expect(s.exports.sold).toEqual(start.exports.sold);
  expect(s.launchManifest.items).toEqual(start.launchManifest.items);
  expect(s.exports.returnMassKilograms).toBe(act === 3 ? 325 : all ? 310 : 400);
  expect(s.launchManifest.feeMillionDollars).toBe(150);
  const funding = s.fundingMillionDollars - start.fundingMillionDollars;
  const science = s.science - start.science;
  expect(game.setLaunchManifest(manifest).ok).toBe(funding >= 75);
  expect(game.unlockDesign("precision-optics").ok).toBe(science >= 60);
  for (const id of [shell, vault]) {
    const count = (snap: Snapshot) =>
      snap.stockpile.components.find((c) => c.componentId === id)?.count ?? 0;
    expect(count(s) - count(start)).toBe(all || route === id ? 1 : 0);
  }
  return {
    funding,
    science,
    receipts,
    metals: Math.round(kg(s, "metals") * 10) / 10,
    propellant: kg(s, "propellant"),
  };
}

function orderAtBase(game: Campaign, start: Snapshot, route: Route) {
  const all = route === "combined";
  if (route === "tanker") succeed(game.refuelTanker(), "Tanker");
  if (route === "driver" || all) {
    const id = start.massDrivers[0]?.structureId ?? "";
    for (let i = 0; i < 3; i++)
      succeed(game.installMassDriverSection(id), "Section");
    succeed(game.orderMassDriverShipment(id), "Shipment");
  }
  const shops = start.structures.filter(
    (s) => s.structureTypeId === "workshop",
  );
  for (const [i, recipe] of [shell, vault].entries()) {
    if (!all && recipe !== route) continue;
    const shop = shops[i];
    if (!shop) throw Error("Missing Workshop");
    succeed(game.setPlantRecipe(shop.id, recipe, 1), recipe);
    if (shop.switchedOff) succeed(game.switchPlant(shop.id, "on"), "Workshop");
  }
}

function checkConstruction(game: Campaign, route: Route) {
  // Probe separate copies so site work never changes the measured production.
  for (const [structureTypeId, componentId] of [
    ["propellant-tank", shell],
    ["buried-habitat", vault],
  ] as const) {
    const copy = load(game.save());
    const plan = copy.planConstruction({
      structureTypeId,
      position: { x: -18, y: 8 },
    });
    if (!plan.ok) throw Error(plan.message);
    const site = copy
      .snapshot()
      .constructions.find((c) => c.id === plan.constructionId);
    if (!site) throw Error("Missing Construction");
    if (route === "combined" || route === componentId) {
      expect(site.waiting).toBeUndefined();
      expect(site.localComponents).toEqual([{ componentId, count: 1 }]);
    } else {
      expect(site.waiting).toMatchObject({
        reason: "missing-components",
        missing: [{ componentId, count: 1 }],
      });
    }
  }
}
