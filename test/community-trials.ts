import { catalogue } from "../src/catalogue";
import { createCampaign } from "../src/simulation";
import type { CampaignState } from "../src/simulation/campaign";
import { candidate } from "../src/simulation/crew";
import { load } from "./arrival-trials";
import { checkpointBuilder } from "./living-trials";
import { stockOf } from "./try-scenarios/save-editing";

// A commissioned campus with five stocked vaults and no Act 7 history.
export function communityBase(seed: number, population = 100) {
  const doc = JSON.parse(createCampaign({ seed }).save()) as {
    state: CampaignState;
  };
  const s = doc.state;
  s.reachedMilestoneIds = catalogue.milestones
    .filter((m) => m.actId !== "act-7" && m.actId !== "act-8")
    .map((m) => m.id);
  s.unlockedDesignIds = catalogue.designs.map((d) => d.id);
  const add = checkpointBuilder(s);
  add("concentrator-tower", 4);
  add("thermal-store", 6);
  add("buried-habitat");
  s.missionDirector = {
    residence: "habitat",
    habitatId: "buried-habitat-0",
    movedInAtMinute: 0,
  };
  add("crew-habitat", Math.max(5, Math.ceil(population / 20)));
  add("dining-hall");
  add("recreation-room");
  add("exercise-room");
  add("infirmary", 5);
  add("staffed-lab", 2);
  add("array-works");
  add("water-recovery-plant", 4);
  add("carbon-dioxide-processor", 4);
  add("water-tank");
  add("oxygen-tank");
  s.nextStructureNumber = s.structures.length + 1;
  s.fundingMillionDollars = 300;
  s.food = { kilograms: 3500, stores: 2 };
  for (const stock of s.lifeSupport)
    stock.kilograms = stock.stockId === "water" ? 300 : 70;
  stockOf(s, "regolith", 500);
  stockOf(s, "metals", 150);
  stockOf(s, "silicon", 50);
  for (const c of s.stockpile.components) {
    if (c.componentId === "spare-component") c.count = 150;
    if (c.componentId === "medical-kit") c.count = 40;
    if (c.componentId === "thin-film-solar-panel") c.count = 1;
  }
  s.deposits = [{ kindId: "metals", position: { x: 150, y: 0 } }];
  s.crew = {
    generations: catalogue.crew.specialisms.map(() => 0),
    residents: [],
    stranded: [],
    bookings: [],
  };
  const homes = s.structures.filter((t) => t.vault);
  for (let i = 0; i < population; i++) {
    const j = i % catalogue.crew.specialisms.length;
    const role = catalogue.crew.specialisms[j];
    const home = homes[Math.floor(i / 20)];
    if (!role || !home?.vault) throw Error("Missing role or home");
    home.vault.occupiedBerths = 1 + (i % 20);
    const serial = Math.floor(i / catalogue.crew.specialisms.length);
    s.crew.generations[j] = serial + 1;
    s.crew.residents.push({
      ...candidate(role, serial),
      vaultId: home.id,
      berth: home.vault.occupiedBerths,
      arrivedAtMinute: 0,
    });
  }
  return load(JSON.stringify(doc));
}
