import { catalogue } from "../src/catalogue";
import { createCampaign } from "../src/simulation";
import type { CampaignState } from "../src/simulation/campaign";
import { candidate } from "../src/simulation/crew";
import { sealedVault } from "../src/simulation/vault-state";
import { load } from "./arrival-trials";
import { stockOf } from "./try-scenarios/save-editing";

export function check(r: { ok: boolean; message?: string }) {
  if (!r.ok) throw Error(r.message);
}
export function checkpointBuilder(s: CampaignState) {
  function add(structureTypeId: string, count = 1) {
    const t = catalogue.structureTypes.find((t) => t.id === structureTypeId);
    if (!t) throw Error(structureTypeId);
    for (let i = 0; i < count; i++) {
      const n = s.structures.length;
      const position = {
        x: 60 + 22 * (n % 10),
        y: 60 + 22 * Math.floor(n / 10),
      };
      const id = `${structureTypeId}-${i}`;
      const from = s.structures[n - (n % 10 ? 1 : 10)];
      if (from)
        s.cables.push({
          fromStructureId: from.id,
          toStructureId: id,
          start: from.position,
          end: position,
          route: [from.position, position],
          complete: true,
        });
      s.structures.push({
        id,
        structureTypeId,
        position,
        powered: true,
        lit: false,
        storedKilowattHours: t.power.storageKilowattHours,
        conditionPercent: 100,
        dustCoatingPercent: 0,
        recipeId: t.recipes?.[0]?.id,
        batch: undefined,
        plantStop: undefined,
        switchedOff: false,
        growingMinutes: 0,
        observedMinutes: 0,
        arrayId: undefined,
        ...(structureTypeId === "crew-habitat" && {
          vault: {
            ...sealedVault(),
            connectedRequested: true,
            passed: true,
            occupiedBerths: i ? 0 : 12,
          },
        }),
        ...(structureTypeId === "water-recovery-plant" && { purified: true }),
      });
    }
  }
  return add;
}
// A commissioned checkpoint, with no previous supply history or production.
export function livingBase(seed: number, cautious: boolean, expanding = false) {
  const doc = JSON.parse(createCampaign({ seed }).save()) as {
    state: CampaignState;
  };
  const s = doc.state;
  s.reachedMilestoneIds = catalogue.milestones
    .filter(
      (m) => m.actId !== "act-6" && m.actId !== "act-7" && m.actId !== "act-8",
    )
    .map((m) => m.id);
  s.unlockedDesignIds = catalogue.designs.map((d) => d.id);
  s.fundingMillionDollars = expanding ? 6500 : 4000;
  for (const c of s.stockpile.components)
    if (c.componentId === "medical-kit") c.count = expanding ? 50 : 10;
    else if (c.componentId === "spare-component")
      c.count = expanding ? 2000 : 500;
  const robot = s.robots[0];
  if (!robot) throw Error("No Robot");
  while (s.robots.length < 8)
    s.robots.push({ ...robot, id: `robot-${s.robots.length + 1}` });
  s.food = {
    kilograms: 500,
    stores: cautious ? 1 : 0,
    kits: expanding ? 9 : 5,
    nutrients: expanding ? 40 : 10,
  };
  stockOf(s, "water-ice", expanding ? 45000 : 500);
  for (const item of s.lifeSupport)
    item.kilograms = item.stockId === "water" ? 300 : 70;
  s.crew = {
    generations: catalogue.crew.specialisms.map(() => 2),
    bookings: [],
    residents: [],
    stranded: [],
  };
  const add = checkpointBuilder(s);
  add("concentrator-tower", expanding ? 11 : cautious ? 7 : 6);
  add("thermal-store", expanding ? 24 : cautious ? 15 : 12);
  add("buried-habitat");
  s.missionDirector = {
    residence: "habitat",
    habitatId: "buried-habitat-0",
    movedInAtMinute: 0,
  };
  add("crew-habitat", expanding ? 5 : 2);
  add("infirmary", expanding ? 5 : 1);
  add("water-tank", cautious ? 3 : 2);
  add("oxygen-tank", 2);
  add("water-recovery-plant", expanding ? 5 : 2);
  add("carbon-dioxide-processor", expanding ? 5 : 2);
  add("growing-hall", expanding ? 9 : cautious ? 5 : 4);
  add("water-processing-plant", expanding ? 24 : cautious ? 13 : 10);
  add("electrolysis-plant", expanding ? 5 : 2);
  add("cold-trap-ice-line", cautious ? 36 : 28);
  for (let i = 0; i < 2; i++)
    for (const role of catalogue.crew.specialisms) {
      const n = s.crew.residents.length;
      s.crew.residents.push({
        ...candidate(role, i),
        arrivedAtMinute: 0,
        berth: 1 + (n % 24),
        vaultId: "crew-habitat-0",
      });
    }
  if (expanding) {
    add("array-works");
    add("staffed-lab", 2);
    s.deposits = [{ kindId: "metals", position: { x: 150, y: 0 } }];
    stockOf(s, "silicon", 50);
    stockOf(s, "metals", 150);
    const panel = s.stockpile.components.find(
      (c) => c.componentId === "thin-film-solar-panel",
    );
    if (panel) panel.count = 1;
  }
  s.nextStructureNumber = s.structures.length + 1;
  const game = load(JSON.stringify(doc));

  for (const site of s.structures)
    if (site.structureTypeId === "growing-hall") {
      if (expanding && Number(site.id.split("-").at(-1)) >= 4) {
        check(game.switchPlant(site.id, "off"));
        continue;
      }
      check(game.fitCropKit(site.id));
      if (site.id === "growing-hall-0" || site.id === "growing-hall-1")
        check(game.chooseCrop(site.id, "staple", "confirm"));
    }
  if (expanding) expansionPlants(game, "off");
  check(game.setCrewJob("botanist", cautious ? 5 : 4, 1));
  return game;
}

/** Published expansion checkpoint targets. Sample every phase change and landing. */
export function checkExpansion(
  elapsed: number,
  lastImport: number | undefined,
  dawnShare: number | undefined,
) {
  if (elapsed > 121 * 1440) throw Error("Expansion exceeded 121 Earth Days");
  if (lastImport !== undefined)
    throw Error("Supply import at minute " + String(lastImport));
  if (dawnShare !== undefined && dawnShare < 0.2)
    throw Error("Under 20% storage at dawn at minute " + String(elapsed));
}

// These units come online only after the independent supply window.
// Leave room for recovered batches while earning Act 6.
export function expansionPlants(
  game: ReturnType<typeof load>,
  mode: "on" | "off",
) {
  // Save the starting silicon for thin-film panels during the expansion.
  check(game.switchPlant("array-works-0", mode));
  for (let i = 2; i < 5; i++)
    check(game.switchPlant("electrolysis-plant-" + String(i), mode));
  for (let i = 10; i < 24; i++)
    check(game.switchPlant("water-processing-plant-" + String(i), mode));
}
