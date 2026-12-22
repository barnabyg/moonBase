import { catalogue, type GroundPosition } from "../../src/catalogue";
import type { Campaign, Snapshot } from "../../src/simulation";
import {
  presenceTargets as targets,
  MINUTES_PER_EARTH_DAY as day,
} from "./settings";
import { check } from "../living-trials";
const tower = "concentrator-tower",
  store = "thermal-store",
  extractor = "large-extraction-plant",
  wheel = "bucket-wheel-digger",
  factory = "integrated-fabrication-plant",
  shop = "workshop",
  vault = "crew-habitat",
  hall = "growing-hall",
  waterPlant = "water-processing-plant",
  electrolyser = "electrolysis-plant",
  works = "array-works",
  grinder = "grinding-line";
// Make up the ice previously collected by the third and fourth Rovers.
const extraIceLines = 8;
const days = (s: Snapshot) => s.clock.elapsedMinutes / day;
function spec(type: string) {
  const item = catalogue.structureTypes.find((t) => t.id === type);
  if (!item) throw Error(type);
  return item;
}
const kg = (s: Snapshot, id: string) =>
  s.bulkResources.find((b) => b.resourceId === id)?.kilograms ?? 0;
const stock = (s: Snapshot, id: string) =>
  s.stockpile.components.find((b) => b.componentId === id)?.count ?? 0;
// Bank the parts for the two Crew discoveries. Their Designs only open
// after residents have run the corresponding staffed projects.
function orders() {
  const plans: string[] = [],
    items: string[] = [];
  function buy(id: string, n: number) {
    for (let i = 0; i < n; i++) items.push(id);
  }
  function build(t: string, n = 1, bank = false) {
    for (let i = 0; i < n; i++) {
      if (!bank) plans.push(t);
      for (const x of spec(t).components) buy(x.componentId, x.count);
    }
  }
  buy("robot", 3);
  buy("rover", catalogue.rover.fleetLimit - 1);
  build(store);
  build(tower);
  build(wheel, 2);
  build(extractor, 2);
  build(factory, 3);
  build(store, 2);
  build(shop, 2);
  buy("robot", 3);
  build(tower);
  build(store, 3);
  build("cold-trap-ice-line", extraIceLines);
  build(electrolyser, 2);
  build(extractor);
  build(wheel);
  build(store);
  build(tower);
  build(shop, 2);
  build(store, 2);
  build(tower);
  build(vault, 4);
  build(shop, 2);
  build("staffed-lab", 2);
  build("dining-hall");
  build("recreation-room");
  build("exercise-room");
  build("infirmary", 5);
  build(electrolyser, 4);
  build(waterPlant, 28);
  build("water-recovery-plant", 5, true);
  build("carbon-dioxide-processor", 5, true);
  buy("water-purifier", 5);
  buy("antenna-tile", 16);
  buy("array-correlator", 1);
  buy("medical-kit", 60);
  buy("crop-kit", 13);
  buy("nutrients", 270);
  for (let i = 0; i < 9; i++) {
    build(tower);
    build(store, 2);
  }
  build(hall, 10);
  build(tower, 3);
  build(store, 7);
  return { plans, items };
}

// Keep the centre clear for traffic and the northern radio sites quiet.
// All placements still have to pass the Campaign's own checks.
function sites() {
  const grid: GroundPosition[] = [];
  for (let y = -230; y < 10; y += 15)
    for (let x = -200; x <= 235; x += 15)
      if (
        Math.hypot(x, y) > 52 &&
        Math.hypot(x - 60, y - 150) > 131 &&
        Math.hypot(x - 36, y - 150) > 131
      )
        grid.push({ x, y });
  return grid.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
}

export function place(
  game: Campaign,
  s: Snapshot,
  t: string,
  grid: GroundPosition[],
) {
  for (const position of grid) {
    if (
      [...s.structures, ...s.constructions].some(
        (x) =>
          Math.hypot(x.position.x - position.x, x.position.y - position.y) <
          spec(x.structureTypeId).footprintRadiusMetres +
            spec(t).footprintRadiusMetres +
            1,
      )
    )
      continue;
    const r = game.planConstruction({ structureTypeId: t, position });
    if (r.ok) return true;
    if (!r.reason.startsWith("overlaps")) throw Error(t + JSON.stringify(r));
  }
  return false;
}

export function industrialise(game: Campaign) {
  const grid = sites(),
    connected = new Set<string>();
  const { plans, items } = orders();
  const totalStructures = plans.length;
  const ledger = { flights: 0, kilograms: 0, cost: 0, sales: 0 };
  // Fill gaps in each payload with later items. Reserve $3B for delays
  // and fly empty inbound when the next purchase needs another sale.
  function flight(s: Snapshot) {
    const order = new Map<string, number>();
    let mass = 0,
      cost = catalogue.launch.feeMillionDollars;
    for (const id of items) {
      const v = catalogue.launch.items.find((i) => i.id === id);
      if (!v) throw Error(id);
      if (mass + v.massKilograms > catalogue.launch.payloadMassLimitKilograms)
        continue;
      if (
        cost + v.priceMillionDollars >
        s.fundingMillionDollars + s.exports.valueAboardMillionDollars - 3000
      )
        break;
      order.set(id, (order.get(id) ?? 0) + 1);
      mass += v.massKilograms;
      cost += v.priceMillionDollars;
    }
    check(
      game.setLaunchManifest(
        [...order].map(([itemId, count]) => ({ itemId, count })),
      ),
    );
    const send = game.sendLander();
    if (!send.ok) {
      if (
        ["cargo-aboard", "robot-aboard", "exports-loading"].includes(
          send.reason,
        )
      )
        return;
      throw Error(send.message);
    }
    ledger.flights++;
    ledger.kilograms += mass;
    ledger.cost += mass ? cost : 0;
    ledger.sales += s.exports.valueAboardMillionDollars;
    for (const [id, n] of order)
      for (let i = 0; i < n; i++) items.splice(items.indexOf(id), 1);
  }
  // Delay residential expansion until exports and ice have accumulated.
  function construct(s: Snapshot) {
    if (
      s.constructions.length ||
      (totalStructures - plans.length >= 25 + extraIceLines && days(s) < 3900)
    )
      return;
    for (const t of plans) {
      if (!spec(t).components.every((x) => stock(s, x.componentId) >= x.count))
        continue;
      if (place(game, s, t, grid)) {
        plans.splice(plans.indexOf(t), 1);
        return;
      }
    }
  }
  function direct(s: Snapshot) {
    const wet =
      s.lifeSupport.find((x) => x.stockId === "water")?.kilograms ?? 0;
    for (const p of s.structures) {
      const t = p.structureTypeId;
      if (t === vault && !connected.has(p.id)) {
        check(game.connectVault(p.id));
        connected.add(p.id);
      }
      if (t === extractor && p.recipeId !== "metals-and-silicon")
        check(game.setPlantRecipe(p.id, "metals-and-silicon"));
      if (t === works && p.recipeId !== "array-masts")
        check(game.setPlantRecipe(p.id, "array-masts"));
      if (!p.plant && !p.recipeId) continue;
      let off = [
        "experiments-lab",
        "infrared-telescope",
        hall,
        "greenhouse",
        "optics-works",
      ].includes(t);
      if (t === works) off = stock(s, "array-mast") >= 12;
      if (t === grinder || t === "optics-works")
        off =
          kg(s, "silicon") < (t === grinder ? 1500 : 3000) ||
          wet < 1300 ||
          kg(s, "water-ice") < (t === grinder ? 5000 : 50000);
      if (p.switchedOff !== off)
        check(game.switchPlant(p.id, off ? "off" : "on"));
    }
    if (kg(s, "water-ice") < 230000) {
      for (
        let i = s.expeditions.length;
        i < Math.min(s.rovers.length, s.robots.length - 2);
        i++
      )
        if (!game.startExpedition().ok) break;
    }
    construct(s);
    if (
      s.lander.state === "landed-free" &&
      !s.exports.toLoad.length &&
      !s.exportLoading &&
      !s.unloading
    ) {
      if (!s.exports.aboard.length) {
        let left = Math.floor(s.exports.returnMassKilograms);
        const products = [];
        for (const resourceId of [
          "precision-optics",
          "circuit-boards",
          "metals",
        ]) {
          const kilograms = Math.min(
            left,
            Math.floor(
              kg(s, resourceId) - (resourceId === "metals" ? 1000 : 0),
            ),
          );
          if (kilograms > 0) {
            products.push({ resourceId, kilograms });
            left -= kilograms;
          }
        }
        if (products.length) {
          check(game.loadExports(products));
          return;
        }
      }
      flight(s);
    }
  }
  let next = days(game.snapshot()) + 100;
  for (;;) {
    const s = game.snapshot();
    if (days(s) >= targets.buildBy || s.ended)
      throw Error(
        JSON.stringify({ days: days(s), plans, items, ledger, ended: s.ended }),
      );
    if (days(s) >= next) {
      console.log(
        days(s),
        ledger,
        s.fundingMillionDollars,
        s.radiationDoseMillisieverts,
        s.structures.length,
        kg(s, "water-ice"),
      );
      next += 100;
    }
    if (
      !items.length &&
      !plans.length &&
      !s.constructions.length &&
      s.fundingMillionDollars >= targets.firstFlightFunding &&
      kg(s, "water-ice") > targets.iceKilograms
    )
      break;
    direct(s);
    game.advance(
      s.lander.state === "landed-free"
        ? 60
        : Math.max(
            1,
            Math.min(
              720,
              (s.lander.legEndsAtMinute ?? 0) - s.clock.elapsedMinutes,
            ),
          ),
    );
  }
  console.log("Industry", ledger);
}
