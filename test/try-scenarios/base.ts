import { catalogue } from "../../src/catalogue";
import {
  createCampaign,
  loadCampaign,
  type Campaign,
} from "../../src/simulation";
import { loadSample } from "../sample-saves";
import { changed, worn } from "../worn";
import { REFERENCE_SEED } from "../reference-campaign";
import { toGameMinutes } from "../scenario";
import {
  addComponents,
  fillStocks,
  freshSaveWith,
  saveWith,
  stockOf,
} from "./save-editing";
import type { TryScenario } from "./try-scenario";
import { findStructureType } from "../../src/simulation/construction";

/**
 * Early in a Campaign with a Workshop running, on a second solar array and a
 * battery bank full of charge, a few batches' metals in stock, the Workshop's
 * Design unlocked and the Components of a second in stock. It plays only as
 * far as the Robot's building takes, on a save edited to have what it needs.
 */
export function workshopBaseSave(): string {
  const workshop = catalogue.structureTypes.find(({ id }) => id === "workshop");
  const array = catalogue.structureTypes.find(({ id }) => id === "solar-array");
  const loaded = loadCampaign(
    freshSaveWith((state) => {
      state.unlockedDesignIds.push(
        "molten-regolith-electrolysis",
        workshop?.designId ?? "",
      );
      addComponents(state, [
        ...(array?.components ?? []),
        ...(workshop?.components ?? []),
        ...(workshop?.components ?? []),
      ]);
      stockOf(state, "metals", 12);
    }),
  );
  if (!loaded.ok) throw new Error(loaded.message);
  const { campaign } = loaded;
  for (const [structureTypeId, position] of [
    ["solar-array", { x: 40, y: 25 }],
    ["battery-bank", { x: 40, y: 35 }],
    ["solar-array", { x: 50, y: 35 }],
    ["workshop", { x: 50, y: 25 }],
  ] as const) {
    const planned = campaign.planConstruction({ structureTypeId, position });
    if (!planned.ok) throw new Error(planned.message);
  }
  const isReady = () => {
    const { constructions, structures } = campaign.snapshot();
    return (
      constructions.length === 0 &&
      structures.some(
        (structure) =>
          structure.structureTypeId === "workshop" &&
          structure.plant?.running === true,
      )
    );
  };
  for (let minutes = 0; !isReady(); minutes += 10) {
    if (minutes > toGameMinutes({ earthDays: 6 })) {
      throw new Error("The Workshop never started.");
    }
    campaign.advance(10);
  }
  return campaign.save();
}

/** Where `buriedHabitatBase` puts what can be lived in, in view north of the Lander. */
export const buriedHabitatSites = {
  waterWalledHabitat: { x: -14, y: 30 },
  bareHabitat: { x: 2, y: 34 },
  buriedHabitat: { x: -18, y: 8 },
} as const;

/**
 * A base with everything a Mission Director could live in commissioned and
 * powered, on enough battery banks to carry them all through a Night: a
 * water-walled Habitat, a bare Habitat and a Buried Habitat, the Mission
 * Director still aboard the Lander. It plays only as far as the Robot's
 * building takes, on a save edited to have what it needs.
 */
export function buriedHabitatBase(): Campaign {
  const typeOf = (id: string) => findStructureType(id);
  const loaded = loadCampaign(
    freshSaveWith((state) => {
      state.unlockedDesignIds.push(
        "water-wall-shielding",
        "large-battery-banks",
        "buried-habitat",
      );
      addComponents(
        state,
        [
          "habitat",
          "water-wall",
          "buried-habitat",
          "large-battery-bank",
          "large-battery-bank",
          "solar-array",
        ].flatMap((id) => typeOf(id)?.components ?? []),
      );
      // Water for the water wall, and to live on and keep the base repaired
      // while the game is tried.
      for (const stock of state.lifeSupport) stock.kilograms = 2000;
      addComponents(state, [
        { componentId: catalogue.maintenance.spareComponentId, count: 60 },
      ]);
    }),
  );
  if (!loaded.ok) throw new Error(loaded.message);
  const { campaign } = loaded;
  const sites = buriedHabitatSites;
  const build = (
    plans: readonly (readonly [string, { x: number; y: number }])[],
  ) => {
    for (const [structureTypeId, position] of plans) {
      const planned = campaign.planConstruction({ structureTypeId, position });
      if (!planned.ok) throw new Error(planned.message);
    }
    for (let hours = 0; campaign.snapshot().constructions.length > 0; hours++) {
      if (hours > 40 * 24) throw new Error("The base was never finished.");
      campaign.advance(60);
    }
  };
  build([
    ["solar-array", { x: 36, y: 22 }],
    ["solar-array", { x: 36, y: 12 }],
    ["battery-bank", { x: 40, y: 34 }],
    ["large-battery-bank", { x: 48, y: 33 }],
    ["large-battery-bank", { x: 55, y: 33 }],
    ["habitat", sites.waterWalledHabitat],
    ["habitat", sites.bareHabitat],
    ["buried-habitat", sites.buriedHabitat],
  ]);
  build([["regolith-shielding", sites.waterWalledHabitat]]);
  build([["water-wall", sites.waterWalledHabitat]]);
  return campaign;
}

/**
 * The base above in Daylight, with its batteries charged and no Solar Particle
 * Event announced, and the Mission Director living behind the water wall with
 * a dose near where a long Campaign has it, as they come to move.
 */
function buriedHabitatSave(): string {
  const campaign = buriedHabitatBase();
  for (let hours = 0; ; hours++) {
    const { lunation, power } = campaign.snapshot();
    const charged = power.networks.every(
      (network) =>
        network.storedKilowattHours >= network.storageCapacityKilowattHours - 1,
    );
    if (
      lunation.part === "daylight" &&
      charged &&
      campaign.snapshot().solarParticleEvent === undefined
    ) {
      break;
    }
    if (hours > 40 * 24) throw new Error("It never charged in Daylight.");
    campaign.advance(60);
  }
  const home = campaign
    .snapshot()
    .structures.find(
      ({ position }) =>
        position.x === buriedHabitatSites.waterWalledHabitat.x &&
        position.y === buriedHabitatSites.waterWalledHabitat.y,
    );
  const moved = campaign.moveMissionDirectorIn(home?.id ?? "");
  if (!moved.ok) throw new Error(moved.message);
  return saveWith(campaign, (state) => {
    fillStocks(state);
    state.radiationDoseMillisieverts = 568;
  });
}

/** Where `splitNetworkSave` builds the base, in view north-east of the Lander. */
export const SPLIT_NETWORK_SITES = {
  solarArray: { x: 20, y: 12 },
  firstBattery: { x: 30, y: 25 },
  habitat: { x: 40, y: 40 },
  secondBattery: { x: 52, y: 52 },
  thirdBattery: { x: 8, y: 26 },
} as const;

/**
 * The starting base, with the Mission Director moved in, but with the
 * Habitat and one battery bank on a network of their own, and the solar
 * array and the other two battery banks on another: as a save holds it after
 * dismantling a battery bank the Habitat was cabled through, before
 * dismantling joined up the cables it went with. Built in Daylight, then its
 * cable from the first battery bank to the Habitat taken out of the save.
 */
export function splitNetworkSave(): string {
  const campaign = createCampaign({ seed: REFERENCE_SEED });
  const sites = SPLIT_NETWORK_SITES;
  for (const [structureTypeId, position] of [
    ["solar-array", sites.solarArray],
    ["battery-bank", sites.firstBattery],
    ["habitat", sites.habitat],
    ["battery-bank", sites.secondBattery],
    ["battery-bank", sites.thirdBattery],
  ] as const) {
    const planned = campaign.planConstruction({ structureTypeId, position });
    if (!planned.ok) throw new Error(planned.message);
  }
  for (let hours = 0; campaign.snapshot().constructions.length > 0; hours++) {
    if (hours > 40 * 24) throw new Error("The base was never finished.");
    campaign.advance(60);
  }
  const habitat = campaign
    .snapshot()
    .structures.find(({ structureTypeId }) => structureTypeId === "habitat");
  const moved = campaign.moveMissionDirectorIn(habitat?.id ?? "");
  if (!moved.ok) throw new Error(moved.message);
  const save = JSON.parse(campaign.save()) as {
    state: { cables: { toStructureId: string }[] };
  };
  save.state.cables = save.state.cables.filter(
    ({ toStructureId }) => toStructureId !== habitat?.id,
  );
  return JSON.stringify(save, undefined, 2);
}

/** Enough imported parts to finish a Buried Habitat with one local section. */
export function industrySave(): string {
  const base = loadCampaign(workshopBaseSave());
  if (!base.ok) throw new Error(base.message);
  const tank = findStructureType("propellant-tank")?.components ?? [];
  const loaded = loadCampaign(
    saveWith(base.campaign, (state) => {
      state.unlockedDesignIds.push("propellant-production", "buried-habitat");
      addComponents(state, [
        ...tank,
        ...tank,
        { componentId: "propellant-cooler", count: 1 },
        { componentId: "vault-section", count: 7 },
        { componentId: "deep-life-support-core", count: 1 },
        { componentId: "airlock", count: 1 },
        { componentId: catalogue.maintenance.spareComponentId, count: 30 },
      ]);
      fillStocks(state);
    }),
  );
  if (!loaded.ok) throw new Error(loaded.message);
  const { campaign } = loaded;
  for (const position of [
    { x: 60, y: 25 },
    { x: 60, y: 35 },
  ]) {
    const plan = campaign.planConstruction({
      structureTypeId: "propellant-tank",
      position,
    });
    if (!plan.ok) throw new Error(plan.message);
  }
  for (let hours = 0; campaign.snapshot().constructions.length; hours++) {
    if (hours > 72) throw new Error("The tanks were never finished.");
    campaign.advance(60);
  }
  return saveWith(campaign, (state) => {
    stockOf(state, "propellant", 1200);
    stockOf(state, "metals", 3000);
  });
}

export function outpostSave(): string {
  return freshSaveWith((state) => {
    state.unlockedDesignIds.push(
      "parts-machining",
      "propellant-production",
      "survey-expeditions",
      "buried-habitat",
    );
    state.surveyedLandmarkIds.push("lava-tube-skylight");
    stockOf(state, "metals", 3600);
    stockOf(state, "propellant", 1200);
    fillStocks(state);
  });
}

/** One day of coverage left and a newly maintained Rover. */
export function resupplySave() {
  const game = loadSample("version-68.moonbase");
  const events = game.advance(toGameMinutes({ hours: 24 }));
  const delivery = events.find((e) => e.kind === "outpost-delivered");
  if (!delivery) throw Error("Missing commissioning receipt");
  game.advance(
    delivery.atMinute + 29 * 1440 - game.snapshot().clock.elapsedMinutes,
  );
  return saveWith(worn(game, "rover-1", 100), (state) => {
    stockOf(state, "metals", 150);
    stockOf(state, "propellant", 300);
    fillStocks(state);
  });
}

/** Two Rovers with stock for both builds and one supply run. */
export function parallelOutpostsSave(): string {
  const save = freshSaveWith((state) => {
    state.unlockedDesignIds.push(
      "parts-machining",
      "propellant-production",
      "survey-expeditions",
      "cold-trap-mining",
    );
    state.surveyedLandmarkIds.push("old-landing-site", "far-crater-rim");
    stockOf(state, "metals", 4650);
    stockOf(state, "propellant", 1800);
    fillStocks(state);
  });
  const loaded = loadCampaign(save);
  if (!loaded.ok) throw Error(loaded.message);
  return changed(loaded.campaign, (state) => {
    const [rover] = state.rovers;
    const [robot] = state.robots;
    if (!rover || !robot) throw Error("Missing starting fleet");
    state.rovers.push({ ...rover, id: "rover-2" });
    state.robots.push({ ...robot, id: "robot-2" });
  }).save();
}

/** A cabled mass driver with enough Daylight and power for one delivery. */
export function massDriverSave(): string {
  const plans = [
    ["solar-array", { x: 40, y: 25 }],
    ["solar-array", { x: 40, y: 35 }],
    ["solar-array", { x: 50, y: 35 }],
    ["mass-driver", { x: 50, y: 25 }],
  ] as const;
  const loaded = loadCampaign(
    freshSaveWith((state) => {
      state.unlockedDesignIds.push("parts-machining", "propellant-production");
      for (const [type] of plans) {
        addComponents(state, findStructureType(type)?.components ?? []);
      }
      stockOf(state, "metals", 5_500);
    }),
  );
  if (!loaded.ok) throw new Error(loaded.message);
  const { campaign } = loaded;
  for (const [structureTypeId, position] of plans) {
    const planned = campaign.planConstruction({ structureTypeId, position });
    if (!planned.ok) throw new Error(planned.message);
  }
  for (
    let minutes = 0;
    campaign.snapshot().constructions.length > 0;
    minutes += 10
  ) {
    if (minutes > toGameMinutes({ earthDays: 6 }))
      throw new Error("The mass driver never finished Construction.");
    campaign.advance(10);
  }
  return campaign.save();
}

export const baseScenarios: readonly TryScenario[] = [
  {
    id: "power-upgrades",
    title: "Two older solar arrays and parts for a shielded large battery bank",
    steps: [
      "Open Build → Power. Of the four battery banks, only the plain small one and the Whipple-shielded large one have all their parts.",
      "Plan the Whipple-shielded large battery bank near the Workshop. Select one solar array and order a dust screen for one spare Component. Leave the other array alone.",
      "Run at 20x until the Robot finishes both jobs. Save and load. Check the large bank is shielded, the original bank is plain and only the chosen array has a screen.",
    ],
    save() {
      const base = loadCampaign(workshopBaseSave());
      if (!base.ok) throw new Error(base.message);
      return saveWith(base.campaign, (state) => {
        state.unlockedDesignIds.push(
          "large-battery-banks",
          "whipple-shielding",
          "dust-sealed-solar-arrays",
          "electrodynamic-dust-screens",
        );
        addComponents(state, [
          ...(findStructureType("whipple-shielded-large-battery-bank")
            ?.components ?? []),
          { componentId: catalogue.maintenance.spareComponentId, count: 1 },
        ]);
      });
    },
  },
  {
    id: "mass-driver",
    title:
      "A mass driver with 5,500 kg of metals ready for installation and shipping",
    steps: [
      "In Base find the Mass driver. Confirm the three 1,500 kg sections one by one. Click its name and choose Dismantle once to see the warning, then close without confirming.",
      "Order a shipment. Switch off and check that progress stops. Save and Load, then switch on.",
      "Run at 20x until the orbital fabricator pays $200M. Check that the next order opens 10 Earth Days later.",
    ],
    save: massDriverSave,
  },
  {
    id: "parallel-outposts",
    title: "Two Rovers ready for heritage monitoring and crater mapping",
    steps: [
      "In Expeditions send a Foundation load to each site. Save and reload with both trips under way. Check Manage trips for both loads.",
      "After both return, repeat for Installation and Commissioning. Look for $100M from heritage monitoring and $75M and 60 Science from crater mapping.",
      "Resupply only crater mapping. After 30 days heritage monitoring falls idle and crater mapping continues for another 30 days.",
    ],
    save: parallelOutpostsSave,
  },
  {
    id: "resupply",
    title: "One day of research station coverage left and one resupply load",
    steps: [
      "In Expeditions check the next result, then resupply the Remote research station. Save and load while the Rover is away.",
      "Run at 20x until the 90 Science receipt. In Manage trip, check that the station is idle with supplies in transit. Run at 20x until unloading and check the next result is due 30 Earth Days later.",
    ],
    save: resupplySave,
  },
  {
    id: "outposts",
    title:
      "Surveyed lava tube skylight and three loads for the Remote research station",
    steps: [
      "Open Expeditions and choose Build Outpost at the skylight. Save and reload during the first trip.",
      "Run at 20x until the Foundation receipt. Send Installation, then Deploy remote research station. Look for 180 Science only on the final return.",
    ],
    save: outpostSave,
  },
  {
    id: "industry",
    title:
      "A Workshop, 3,000 kg of metals, two full propellant tanks and seven imported vault sections",
    steps: [
      "Open Launch manifest and choose the Orbital refuelling tab. Confirm once for $300M. Check that 200 kg of propellant remain.",
      "In Base, order one vault section at the Workshop. Let the spare Component finish, then check that the Workshop takes 650 kg of metals. Save and reload during production.",
      "Run at 20x through Night. The Workshop finishes the eighth section after Daylight returns. Plan a Buried Habitat with the seven imported sections and one local section. Order a tank shell to build another tank with the spare cooler.",
    ],
    save: industrySave,
  },
  {
    id: "workshop",
    title:
      "Early in a Campaign with a Workshop running on two solar arrays and a battery bank, with metals for two more batches and the Components of a second Workshop in stock",
    steps: [
      'Look at the Base panel\'s Structures: the Workshop says "running" and how long this batch has left, and hovering over that says "making 1 spare Component every 24 hours from 3.6 kg of metals". Look at the status panel\'s Stock: Spares says how many are in stock and "rising" so many a day.',
      "Click the Workshop on the map, to the north-east of the Lander: the pop-up says the same, with its recipe. Close it.",
      'Press "Switch off" beside it: it says this is its last batch, and Spares now says how long they last and that the Workshop is switched off. Press "Switch on": it says "rising" again.',
      'Set the game to 20x. About every 12 real seconds a batch finishes: Spares goes up by one, and Metals in Bulk resources down by 3.6 kg as the next starts. After two more, there is too little: the Workshop says "waiting for Metals" with how much there is, and Spares says how long they last.',
      "Open the Guide: the Structures tab has the Workshop, with its figures, and Repairs and Maintenance says it can make spares. Open the Launch manifest: a machine tool and a casting furnace are under Industry, and spare Components say a Workshop makes them.",
    ],
    save: workshopBaseSave,
  },
  {
    id: "buried-habitat",
    title:
      "A base with the Mission Director behind a water wall at 568 mSv, a Buried Habitat commissioned to move to, and a bare Habitat beside it",
    steps: [
      'Pause the game. Look at the status panel: Living says "in the Inflatable Habitat" and Radiation says "568.0 / 600 mSv" and "+0.1 a day, limit in", about 200 days. The Base panel shows the Buried Habitat as "buried" and the bare Habitat as "unshielded", each with a "Move here" button.',
      'Click the low mound west of the Lander, with a hatch at its east end: the pop-up says "Buried Habitat", Shielding "buried under the Regolith" and Dose rate "0.015 mSv a day". With it open, pick Regolith shielding in the build menu and move it over the mound: it says a Buried Habitat "needs no shielding over it". Press Esc.',
      'Click the bare Habitat beside it: the pop-up\'s Dose rate says "30.00 mSv a day", and warns that moving here raises it and how soon the limit would come. Close it.',
      'Press "Move here" beside the Buried Habitat. Set the game going: a suited figure walks across to its hatch, which lights up with a flag above. Living says "in the Buried Habitat", Radiation stays at 568.0 and now says "+0.015 a day", with a limit years away. The old Habitat now shows a "Move here" button.',
      'Set the game to 20x and wait for a notification that a Solar Particle Event is under way: Radiation says "+0.1 a day" while it lasts, then "+0.015 a day" again.',
      'Click the old Inflatable Habitat\'s name in the Base panel and press "Dismantle" in its pop-up: it says its Regolith shielding must go first. Dismantle the water wall, then the shielding, then the Habitat, each as the last goes, each from its own pop-up. Press "Dismantle" in the Buried Habitat\'s pop-up: it says to move them first.',
      "Open the Guide: Keeping the Mission Director alive says what a Buried Habitat is for, and the Structures tab has it under Protection. Open the Launch manifest: the vault section and deep life support core are under Protection.",
    ],
    save: buriedHabitatSave,
  },
  {
    id: "split-network",
    title:
      "The starting base with the Mission Director moved in, but with the Habitat and one battery bank on a network of their own, apart from the solar array and the other battery banks",
    steps: [
      'Pause the game. Look at the status panel\'s Power: Stored says about "337 / 600 kWh" for the whole base, and the Habitat line below it says how little of that the Habitat can draw on, about "112 / 200 kWh", and "own network, lasts 3d 17h". The Mission Director\'s Living line says the Habitat\'s "power fails in" the same time.',
      'Click the Power title to fold it: beside the title it says the power to spare, how full the base\'s battery banks are, and "Habitat 56%".',
      "Open it again and set the game to 20x: the Habitat line falls while the base's solar array keeps the other battery banks full, and the warnings that Habitat power will fail come as it runs down.",
    ],
    save: splitNetworkSave,
  },
];
