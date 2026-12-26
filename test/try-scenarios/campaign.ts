import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { gardenSave } from "./garden";
import { observatorySave } from "./observatory";
import { loadSample } from "../sample-saves";
import { communityBase } from "../community-trials";
import { livingBase } from "../living-trials";
import { catalogue } from "../../src/catalogue";
import { worn } from "../worn";
import { loadCampaign } from "../../src/simulation";
import {
  playReferenceCampaign,
  referenceSteps,
  type PlayStep,
} from "../reference-campaign";
import { keepTheBaseGoing, playLongGame, playOnUntil } from "../long-game";
import { toGameMinutes } from "../scenario";
import {
  addComponents,
  fillStocks,
  freshSaveWith,
  reachEveryMilestoneBut,
  saveWith,
  stockOf,
  unlockEverything,
  type EditableSaveState,
} from "./save-editing";
import type { TryScenario } from "./try-scenario";

/**
 * A step that keeps the Campaign's save as Act 1's last Milestone is reached,
 * playing nothing, so that the play is the same with it as without it.
 */
function keepingAct1sEnd(keep: (save: string) => void): PlayStep {
  return {
    milestoneId: undefined,
    description: "Keep the Campaign as Act 1 ends.",
    play(play) {
      keep(play.campaign.save());
    },
  };
}

/**
 * The reference Campaign's play guide with a step after Act 1's last Milestone
 * that gives `keep` the save as it stands, so that a test that plays the
 * reference Campaign anyway can make the act-2 and act-3 scenarios' saves
 * from it, rather than play it again.
 */
export function referenceStepsKeepingAct1sEnd(
  keep: (save: string) => void,
): readonly PlayStep[] {
  const last = referenceSteps.findLastIndex(
    ({ milestoneId }) => milestoneId !== undefined,
  );
  return [
    ...referenceSteps.slice(0, last + 1),
    keepingAct1sEnd(keep),
    ...referenceSteps.slice(last + 1),
  ];
}

/**
 * The reference Campaign's base as Act 2 opens, the moment the base is
 * self-sufficient in water, from the save `referenceStepsKeepingAct1sEnd`
 * keeps, played on until the Lander is free to fly, with the Design and
 * Funding for a Workshop and more metals to hand, so that Act 2 can be tried
 * without waiting for Science.
 */
export function act2SaveFrom(act1sEnd: string): string {
  const loaded = loadCampaign(act1sEnd);
  if (!loaded.ok) throw new Error(loaded.message);
  const { campaign } = loaded;
  for (let hours = 0; campaign.snapshot().lander.state !== "landed-free";) {
    if (++hours > 30 * 24) throw new Error("The Lander never came back.");
    campaign.advance(60);
  }
  const opened = JSON.parse(campaign.save()) as { state: EditableSaveState };
  // Enough to live on and keep the base repaired while the game is tried.
  fillStocks(opened.state);
  addComponents(opened.state, [
    { componentId: catalogue.maintenance.spareComponentId, count: 40 },
  ]);
  opened.state.science = 400;
  opened.state.fundingMillionDollars = 2500;
  stockOf(opened.state, "metals", 150);
  stockOf(opened.state, "circuit-boards", 60);
  return JSON.stringify(opened, undefined, 2);
}

/**
 * The act-2 scenario's save, played once, as Act 3's is made from it too. It
 * plays Act 1 of the reference Campaign, about 83 Earth Days.
 */
let act2Text: string | undefined;
function act2Save(): string {
  if (act2Text === undefined) {
    let act1sEnd: string | undefined;
    const { failure } = playReferenceCampaign([
      ...referenceSteps.filter(({ milestoneId }) => milestoneId !== undefined),
      keepingAct1sEnd((save) => {
        act1sEnd = save;
      }),
    ]);
    if (act1sEnd === undefined) {
      throw new Error(failure ?? "It never got there.");
    }
    act2Text = act2SaveFrom(act1sEnd);
  }
  return act2Text;
}

/**
 * Act 2's base, from the act-2 scenario's save, with all of Act 2's Milestones
 * reached, so that Act 3 is current, with a propellant plant's Components, the
 * Design for it and enough propellant and Exports to fly a tripled Return Mass.
 */
export function act3SaveFrom(act2: string): string {
  const opened = JSON.parse(act2) as {
    state: EditableSaveState & {
      reachedMilestoneIds: string[];
      unlockedDesignIds: string[];
    };
  };
  opened.state.reachedMilestoneIds.push(
    ...catalogue.milestones
      .filter(
        ({ actId, id }) =>
          actId === "act-2" && !opened.state.reachedMilestoneIds.includes(id),
      )
      .map(({ id }) => id),
  );
  for (const id of [
    "molten-regolith-electrolysis",
    "cold-trap-mining",
    "propellant-production",
  ]) {
    if (!opened.state.unlockedDesignIds.includes(id)) {
      opened.state.unlockedDesignIds.push(id);
    }
  }
  addComponents(opened.state, [
    { componentId: "oxygen-liquefier", count: 2 },
    { componentId: "cryogenic-tank", count: 2 },
  ]);
  opened.state.fundingMillionDollars = 5000;
  stockOf(opened.state, "propellant", 500);
  stockOf(opened.state, "metals", 400);
  stockOf(opened.state, "circuit-boards", 150);
  return JSON.stringify(opened, undefined, 2);
}

/**
 * The long-game play guide's own base on the Earth Day given, reached by playing
 * the guide and left as it stands, so that a stretch of Act 4 can be played from a
 * base that has really played everything before it. It takes minutes.
 */
function longGameSaveOn(earthDay: number): string {
  let save: string | undefined;
  const { failure } = playLongGame([
    ...referenceSteps,
    {
      milestoneId: undefined,
      description: `Keep the base going as the long-game play guide does, until Earth Day ${earthDay}.`,
      play(play) {
        keepTheBaseGoing(play);
        playOnUntil(play, earthDay);
        save = play.campaign.save();
      },
    },
  ]);
  if (save === undefined) throw new Error(failure ?? "It never got there.");
  return save;
}

/** Where `crewHabitatSave` builds the Large-scale Crew Habitat, in view north-west of the Lander. */
export const CREW_HABITAT_SITE = { x: -24, y: 22 } as const;

/**
 * Early in a Campaign with every pre-discovery Design unlocked and every Milestone through Act 4
 * reached except its last, and a Large-scale Crew Habitat built as far as its Commissioning
 * in Daylight from the Components and oxygen and water a save was edited to
 * have, so that Act 4’s last Milestone and its celebration come in a few game-hours. It plays only
 * as far as the Robot's building takes.
 */
export function crewHabitatSave(): string {
  const type = catalogue.structureTypes.find(({ id }) => id === "crew-habitat");
  if (type?.stockedWith === undefined) {
    throw new Error("expected a Large-scale Crew Habitat");
  }
  const { stockedWith } = type;
  const loaded = loadCampaign(
    freshSaveWith((state) => {
      state.fundingMillionDollars = 5000;
      state.unlockedDesignIds = catalogue.designs
        .filter((d) => !d.requiresProjectId)
        .map((d) => d.id);
      state.reachedMilestoneIds = catalogue.milestones
        .filter(
          (m) =>
            m.actId !== "act-5" &&
            m.actId !== "act-6" &&
            m.actId !== "act-7" &&
            m.actId !== "act-8" &&
            m.id !== "crew-habitat-commissioned",
        )
        .map((m) => m.id);
      addComponents(state, type.components);
      // What it is stocked with, and as much again, beyond what its tanks hold.
      for (const stock of state.lifeSupport) {
        const fill = stockedWith.find(
          ({ stockId }) => stockId === stock.stockId,
        );
        if (fill !== undefined) stock.kilograms = 2 * fill.kilograms;
      }
    }),
  );
  if (!loaded.ok) throw new Error(loaded.message);
  const { campaign } = loaded;
  // Planned early enough in a Daylight to be commissioned in it, as its building
  // takes about 9 Earth Days.
  for (
    let hours = 0;
    campaign.snapshot().lunation.part !== "daylight" ||
    campaign.snapshot().lunation.minutesRemaining <
      toGameMinutes({ earthDays: 12 });
    hours++
  ) {
    if (hours > 40 * 24) throw new Error("Daylight never came.");
    campaign.advance(60);
  }
  const array = campaign.planConstruction({
    structureTypeId: "solar-array",
    position: { x: 40, y: 25 },
  });
  if (!array.ok) throw new Error(array.message);
  const planned = campaign.planConstruction({
    structureTypeId: type.id,
    position: CREW_HABITAT_SITE,
  });
  if (!planned.ok) throw new Error(planned.message);
  for (
    let hours = 0;
    campaign
      .snapshot()
      .constructions.find((c) => c.id === planned.constructionId)?.stage !==
    "commissioning";
    hours++
  ) {
    if (hours > 40 * 24) throw new Error("It never came to its Commissioning.");
    campaign.advance(60);
  }
  return campaign.save();
}

/** A connected Crew vault with a separate home for the Director and the Lander ready. */
export function crewLaunchSave(): string {
  const sites = [
    ["solar-array", { x: 40, y: 13 }],
    ["solar-array", { x: 40, y: 1 }],
    ["large-battery-bank", { x: 40, y: 37 }],
    ["large-battery-bank", { x: 52, y: 37 }],
    ["buried-habitat", { x: 10, y: 38 }],
  ] as const;
  const loaded = loadCampaign(crewHabitatSave());
  if (!loaded.ok) throw Error(loaded.message);
  const built = loadCampaign(
    saveWith(loaded.campaign, (state) => {
      addComponents(state, [
        { componentId: catalogue.maintenance.spareComponentId, count: 100 },
      ]);
      addComponents(
        state,
        sites.flatMap(
          ([id]) =>
            catalogue.structureTypes.find((s) => s.id === id)?.components ?? [],
        ),
      );
    }),
  );
  if (!built.ok) throw Error(built.message);
  const { campaign } = built;
  for (const [structureTypeId, position] of sites) {
    const result = campaign.planConstruction({ structureTypeId, position });
    if (!result.ok) throw Error(result.message);
  }
  for (let hours = 0; campaign.snapshot().constructions.length > 0; hours++) {
    if (hours > 720) throw Error("Construction stalled");
    campaign.advance(60);
  }
  const structures = campaign.snapshot().structures;
  const connected = campaign.connectVault(
    structures.find((s) => s.vault)?.id ?? "",
  );
  if (!connected.ok) throw Error(connected.message);
  campaign.advance(1440);
  const moved = campaign.moveMissionDirectorIn(
    structures.find((s) => s.structureTypeId === "buried-habitat")?.id ?? "",
  );
  if (!moved.ok) throw Error(moved.message);
  return campaign.save();
}

/** The four starters at the instant they move in. */
export function crewResidentSave(): string {
  const loaded = loadCampaign(crewLaunchSave());
  if (!loaded.ok) throw Error(loaded.message);
  const { campaign } = loaded;
  const booked = campaign.suggestCrew(
    campaign.snapshot().structures.find((s) => s.vault)?.id ?? "",
  );
  if (!booked.ok) throw Error(booked.message);
  const sent = campaign.sendLander();
  if (!sent.ok) throw Error(sent.message);
  campaign.advance(toGameMinutes({ earthDays: 10 }));
  if (campaign.snapshot().crew.residents.length !== 4)
    throw Error("Crew failed to land.");
  return campaign.save();
}

export function failedVaultSave() {
  const doc = JSON.parse(crewResidentSave()) as {
    state: import("../../src/simulation/campaign").CampaignState;
  };
  const { state } = doc;
  const person = state.crew?.residents[0];
  const good = state.structures.find((s) => s.vault);
  if (!person || !good?.vault) throw Error("Missing vault");
  person.vaultId = "broken";
  person.exposure = { airUsed: 30, foodDebt: 60, waterDebt: 10 };
  good.vault.occupiedBerths--;
  state.structures.push({
    ...good,
    id: "broken",
    position: { x: 80, y: 80 },
    conditionPercent: 0,
    powered: false,
    vault: { ...good.vault, occupiedBerths: 1 },
  });
  return JSON.stringify(doc);
}
export function technicianSave(): string {
  const base = loadCampaign(crewResidentSave());
  if (!base.ok) throw Error(base.message);
  const array = base.campaign
    .snapshot()
    .structures.find((s) => s.structureTypeId === "solar-array");
  if (!array) throw Error("Missing solar array");
  const game = worn(base.campaign, array.id, 60, 10);
  for (let minute = 0; minute < 1000; minute++) {
    game.advance(1);
    if (game.snapshot().robots.some((r) => r.activity.kind === "maintaining"))
      return game.save();
  }
  throw Error("Robot did not reach the array");
}

export function crewJobsSave(): string {
  const base = loadCampaign(crewResidentSave());
  if (!base.ok) throw Error(base.message);
  const loaded = loadCampaign(
    saveWith(base.campaign, (state) => {
      addComponents(state, [
        { componentId: "extraction-reactor", count: 2 },
        { componentId: "oxygen-separator", count: 2 },
      ]);
    }),
  );
  if (!loaded.ok) throw Error(loaded.message);
  const game = loaded.campaign;
  for (const x of [23, 30]) {
    const plan = game.planConstruction({
      structureTypeId: "extraction-plant",
      position: { x, y: 22 },
    });
    if (!plan.ok) throw Error(plan.message);
  }
  for (let hours = 0; hours < 360; hours++) {
    game.advance(60);
    const snap = game.snapshot();
    if (
      snap.lunation.part === "daylight" &&
      snap.structures.filter((s) => s.plant?.running).length === 2
    )
      return game.save();
  }
  throw Error("Need two running extraction plants");
}

export function staffedLabSave(
  base = crewResidentSave(),
  position = { x: 25, y: 22 },
): string {
  const residents = loadCampaign(base);
  if (!residents.ok) throw Error(residents.message);
  const loaded = loadCampaign(
    saveWith(residents.campaign, (s) => {
      s.completedResearchTaskIds = catalogue.researchTasks.map((t) => t.id);
      s.science = 0;
      addComponents(s, [
        { componentId: "vault-section", count: 4 },
        { componentId: "airlock", count: 2 },
      ]);
      stockOf(s, "regolith", 100);
    }),
  );
  if (!loaded.ok) throw Error(loaded.message);
  const game = loaded.campaign;
  const plan = game.planConstruction({
    structureTypeId: "staffed-lab",
    position,
  });
  if (!plan.ok) throw Error(plan.message);
  for (let i = 0; i < 480; i++) {
    game.advance(60);
    if (
      game
        .snapshot()
        .structures.some(
          (s) => s.structureTypeId === "staffed-lab" && s.powered,
        )
    )
      return game.save();
  }
  throw Error("Laboratory failed to open.");
}

export function arrayWorksSave() {
  const doc = JSON.parse(staffedLabSave()) as {
    state: import("../../src/simulation/campaign").CampaignState;
  };
  const s = doc.state;
  for (const part of s.stockpile.components) {
    if (part.componentId === "panel-line") part.count = 2;
    if (["casting-furnace", "thin-film-solar-panel"].includes(part.componentId))
      part.count = 1;
  }
  // The initial ordinary panel uses 2.4 kg. Exactly one advanced panel can follow.
  for (const resource of s.bulkResources)
    if (["metals", "silicon"].includes(resource.resourceId))
      resource.kilograms = resource.resourceId === "silicon" ? 14.4 : 100;
  const result = loadCampaign(JSON.stringify(doc));
  if (!result.ok) throw Error(result.message);
  const game = result.campaign;
  const plan = game.planConstruction({
    structureTypeId: "array-works",
    position: { x: 52, y: 22 },
  });
  if (!plan.ok) throw Error(plan.message);
  for (let i = 0; i < 720; i++) {
    game.advance(60);
    if (
      game
        .snapshot()
        .structures.some(
          (s) => s.structureTypeId === "array-works" && s.plant?.running,
        )
    ) {
      game.setPlantRecipe(plan.constructionId, "array-masts");
      return game.save();
    }
  }
  throw Error("No running Array works");
}
/** One local mast and panel, with the next panel under way. */
export function spacecraftSave() {
  const loaded = loadCampaign(arrayWorksSave());
  if (!loaded.ok) throw Error(loaded.message);
  const game = loaded.campaign;
  const site = game
    .snapshot()
    .structures.find((s) => s.structureTypeId === "array-works");
  if (!site) throw Error("Missing Array works");
  game.advance(36 * 60);
  const recipe = game.setPlantRecipe(site.id, "solar-panels");
  if (!recipe.ok) throw Error(recipe.message);
  game.advance(24 * 60);
  return game.save();
}

export function fabricationSave() {
  const result = loadCampaign(arrayWorksSave());
  if (!result.ok) throw Error(result.message);
  const game = result.campaign;
  const lab = game.snapshot().crew.labs[0]?.id ?? "";
  const works =
    game.snapshot().structures.find((s) => s.structureTypeId === "array-works")
      ?.id ?? "";
  game.advance(60 * 60);
  game.switchPlant(works, "off");
  const project = game.startProject("materials-study", lab);
  if (!project.ok) throw Error(project.message);
  game.setCrewJob("scientist", 1, 1);
  game.advance(1440 * 2);
  return game.save();
}

export function fieldworkSave() {
  const result = loadCampaign(staffedLabSave());
  if (!result.ok) throw Error(result.message);
  const geologist = result.campaign
    .snapshot()
    .crew.candidates.find((p) => p.specialism === "geologist");
  const doc = JSON.parse(result.campaign.save()) as {
    state: import("../../src/simulation/campaign").CampaignState;
  };
  const { state: s } = doc;
  const crew = s.crew;
  const person = crew?.residents.find((p) => p.specialism === "engineer");
  if (!person || !crew || !geologist) throw Error("Missing team");
  Object.assign(person, geologist);
  crew.generations[catalogue.crew.specialisms.indexOf("geologist")] = 1;
  s.deposits = [
    { kindId: "metals", position: { x: 150, y: 0 } },
    { kindId: "silicon", position: { x: -150, y: 0 } },
  ];
  return JSON.stringify(doc);
}
export function stationSave() {
  const loaded = loadCampaign(fieldworkSave());
  if (!loaded.ok) throw Error(loaded.message);
  const game = loaded.campaign;
  const placed = game.planConstruction({
    structureTypeId: "field-station",
    position: { x: 130, y: 0 },
  });
  if (!placed.ok) throw Error(placed.message);
  for (let i = 0; i < 80; i++) {
    game.advance(180);
    if (
      game
        .snapshot()
        .structures.some((s) => s.id === placed.constructionId && s.powered)
    )
      return game.save();
  }
  throw Error("Station unpowered");
}
export function stationFailureSave() {
  const loaded = loadCampaign(stationSave());
  if (!loaded.ok) throw Error(loaded.message);
  const game = loaded.campaign;
  const trip = game.startFieldwork("prospecting-metals", "geologist-0", true);
  if (!trip.ok) throw Error(trip.message);
  game.advance(1440 * 3 + 720);
  const doc = JSON.parse(game.save()) as {
    state: import("../../src/simulation/campaign").CampaignState;
  };
  const s = doc.state.structures.find(
    (s) => s.structureTypeId === "field-station",
  );
  if (!s) throw Error("Station missing");
  s.conditionPercent = 0.0001;
  return JSON.stringify(doc);
}
const labScenario: TryScenario = {
  id: "staffed-lab",
  title:
    "Four residents, a staffed laboratory and every Research Task complete",
  steps: [
    "In Research Tasks, start Sample analysis. It needs a scientist.",
    "Open Crew jobs and assign one scientist. Return to Research Tasks and run at 20x until the mineral profile earns 10 Science.",
    "Unlock Insulated laboratories in the Tech Tree. Build an Insulated laboratory under Science with the spare parts. Repeat Thermal study in either lab for 5 Science and $1M per study.",
  ],
  save: staffedLabSave,
};
export function cropSave(): string {
  const loaded = loadCampaign(crewLaunchSave());
  if (!loaded.ok) throw Error(loaded.message);
  const game = loaded.campaign;
  const vault = game.snapshot().structures.find((s) => s.vault);
  if (!vault || !game.suggestCrew(vault.id).ok) throw Error("Need a crew");
  const order = game.setLaunchManifest([
    { itemId: "crop-kit", count: 1 },
    { itemId: "nutrients", count: 3 },
    { itemId: "food", count: 3 },
  ]);
  if (!order.ok) throw Error(order.message);
  if (!game.sendLander().ok) throw Error("Flight failed");
  game.advance(14400);
  const built = loadCampaign(
    saveWith(game, (state) => {
      addComponents(state, [
        { componentId: "greenhouse-dome", count: 1 },
        { componentId: "growing-rack", count: 2 },
      ]);
      for (const stock of state.lifeSupport) stock.kilograms = 2000;
    }),
  );
  if (!built.ok) throw Error(built.message);
  const plan = built.campaign.planConstruction({
    structureTypeId: "greenhouse",
    position: { x: 23, y: 22 },
  });
  if (!plan.ok) throw Error(plan.message);
  for (let i = 0; i < 360; i++) {
    built.campaign.advance(60);
    if (built.campaign.snapshot().structures.some((s) => s.growingMinutes > 0))
      return built.campaign.save();
  }
  throw Error("Greenhouse stalled");
}
export function failedArrivalSave() {
  const loaded = loadCampaign(crewLaunchSave());
  if (!loaded.ok) throw Error(loaded.message);
  const game = loaded.campaign;
  const home = game.snapshot().structures.find((s) => s.vault)?.id ?? "";
  if (!game.suggestCrew(home).ok || !game.sendLander().ok)
    throw Error("Need a Crew Launch");
  game.advance(14399);
  const broken = worn(game, home, 0);
  broken.advance(1);
  return broken.save();
}
/** Start in the last hour of a long study with both purifiers ready. */
export function waterRecoverySave() {
  const r = loadCampaign(staffedLabSave());
  if (!r.ok) throw Error(r.message);
  const lab = r.campaign.snapshot().crew.labs[0];
  if (!lab || !r.campaign.startProject("water-recovery", lab.id).ok)
    throw Error("Cannot start water recovery");
  const save = JSON.parse(
    saveWith(r.campaign, (s) => {
      addComponents(s, [{ componentId: "water-purifier", count: 2 }]);
      stockOf(s, "wastewater", 199);
      for (const stock of s.lifeSupport)
        stock.kilograms = stock.stockId === "water" ? 250 : 100;
    }),
  ) as {
    state: {
      crew: {
        projects: [{ workedMinutes: number }];
        waterRecovery: { grossKilograms: number };
      };
    };
  };
  save.state.crew.waterRecovery.grossKilograms = 200;
  save.state.crew.projects[0].workedMinutes = 30 * 480 - 60;
  return JSON.stringify(save);
}
/** A stocked Act 4 checkpoint. Both teams start with precisely this same base. */
export function arrivalSave() {
  const base = loadCampaign(crewLaunchSave());
  if (!base.ok) throw Error(base.message);
  const sites = [
    ["staffed-lab", 25, 22],
    ["greenhouse", 24, 6],
    ["large-battery-bank", 64, 37],
    ["water-tank", 51, 23],
    ["water-tank", 51, 14],
    ["oxygen-tank", 51, 4],
    ["oxygen-tank", 60, 4],
  ] as const;
  const ready = loadCampaign(
    saveWith(base.campaign, (s) => {
      addComponents(
        s,
        sites.flatMap(
          ([id]) =>
            catalogue.structureTypes.find((t) => t.id === id)?.components ?? [],
        ),
      );
      addComponents(s, [{ componentId: "water-purifier", count: 2 }]);
      stockOf(s, "regolith", 100);
      s.science = 0;
      s.completedResearchTaskIds = catalogue.researchTasks.map((t) => t.id);
      for (const stock of s.lifeSupport)
        stock.kilograms = stock.stockId === "water" ? 2000 : 500;
    }),
  );
  if (!ready.ok) throw Error(ready.message);
  const game = ready.campaign;
  for (const [structureTypeId, x, y] of sites) {
    const plan = game.planConstruction({ structureTypeId, position: { x, y } });
    if (!plan.ok) throw Error(structureTypeId + " " + plan.message);
  }
  for (let hours = 0; hours < 720; hours++) {
    game.advance(60);
    if (!game.snapshot().constructions.length) return game.save();
  }
  throw Error("Arrival base construction stalled");
}

export function presenceSave() {
  return gunzipSync(
    readFileSync(new URL("../saves/version-65.moonbase.gz", import.meta.url)),
  ).toString("utf8");
}
export function universitySave() {
  const doc = JSON.parse(communityBase(6, 120).save()) as {
    state: import("../../src/simulation/campaign").CampaignState;
  };
  for (const p of doc.state.crew?.residents ?? [])
    if (p.id.endsWith("-0")) p.experienceDays = 1;
  return JSON.stringify(doc);
}
export function landerTradeSave() {
  return saveWith(loadSample("version-42.moonbase"), (state) => {
    state.unlockedDesignIds.push(
      "robots",
      "survey-expeditions",
      "rovers",
      "sample-return",
    );
    stockOf(state, "samples", 40);
    stockOf(state, "circuit-boards", 100);
  });
}

export function coldTrapSave() {
  return saveWith(loadSample("version-42.moonbase"), (state) => {
    state.unlockedDesignIds.push(
      "water-electrolysis",
      "molten-regolith-electrolysis",
      "parts-machining",
    );
    state.science = 600;
    state.fundingMillionDollars = 3150;
  });
}

export const campaignScenarios: readonly TryScenario[] = [
  {
    id: "university",
    title: "120 residents, six mentors and two idle laboratories",
    steps: [
      "Open Crew jobs → Lunar university. Choose botanist, a mentor and a learner. Start course and run at 20x for four game hours.",
      "Teach engineer and medic to two more learners. Then assign all three graduates to the Dining hall, Recreation room and Exercise room. Check 3/3 locally trained specialisms working.",
    ],
    save: universitySave,
  },
  {
    id: "act-8",
    title: "One minute before a permanent presence",
    steps: [
      "Pause and open Crew jobs → Independence. Check 120 residents, three results intervals, spare production and five opening balances.",
      "Save and Load. Advance one minute to earn both final milestones. Choose Carry on and start another undertaking.",
    ],
    save: presenceSave,
  },
  {
    id: "act-7",
    title: "Community with 100 residents and two laboratories",
    steps: [
      "Pause. Open Milestones → Find Crew jobs. Set Botanists to assign and Engineers to assign to 1. Set Medics to assign to 6, including the exercise room.",
      "Expand Community. Expect 48 residents served together and nine treatment beds required. Close and resume play to reach Two programmes.",
      "Open Crew jobs → Community to check both clocks. Choose Half rations in an occupied vault and run a minute. Restore Full rations and watch both clocks restart.",
    ],
    save: () => communityBase(6).save(),
  },
  {
    id: "act-6",
    title: "Living off the Moon with twelve residents",
    steps: [
      "Pause, open Milestones and choose Find Crew jobs. Set Medics to assign to 1.",
      "Close and resume play. Medical cover should be reached and Food for everyone should appear.",
      "Open Crew jobs and expand Sustainable population to see recovery targets, opening stocks and the weakest occupied network.",
    ],
    save: () => livingBase(6, false).save(),
  },
  {
    id: "act-5",
    title: "Arrival with a connected vault, greenhouse and laboratory",
    steps: [
      "Follow Prepare a berth to the vault. Test one berth, run the clock, then stop the test.",
      "Book the starter team. Bring six food packs in total, a cultivation kit and three nutrient packs, select Send the Lander then Send empty and run at 20x until landing.",
      "Start Sample analysis in Research Tasks → Staffed projects. Assign one scientist in Crew jobs, then fit the kit, grow staples and assign one botanist.",
      "After the discovery, start Water recovery. Assign three scientists. Send two more teams with six food packs each. Switch off the greenhouse after the first harvest to save water.",
      "Unlock Water recovery, build its plant and check the 12-resident timer. A minute on half rations resets it. Restore full rations for a Lunation and order oxygen before the Director runs out.",
    ],
    save: arrivalSave,
  },
  {
    id: "crew-rescue",
    title: "A vault broke just before four passengers landed",
    steps: [
      "Pause and open Launch manifest. One passenger can fly. Try relocating Nia to see why the vault needs repair.",
      "Confirm partial evacuation. Run for one Earth Day while the Robot repairs the vault. Pause and relocate each remaining passenger before the transit supplies expire.",
      "Check that three Crew have berths and Nia returns to Earth.",
    ],
    save: failedArrivalSave,
  },
  {
    id: "water-recovery",
    title: "An hour of Water recovery left and two water purifiers",
    steps: [
      "Assign one scientist under Crew jobs. Run at 20x until Water recovery finishes.",
      "Spend 10 Science on Water recovery in the Tech Tree. Build a water recovery plant under Life Support.",
      "Watch Research Tasks for 2.8 kg recovered per powered batch. Switch the plant off to see the backlog grow.",
    ],
    save: waterRecoverySave,
  },
  labScenario,
  {
    id: "fabrication",
    title: "Materials study complete, one imported thin-film solar panel",
    steps: [
      "In Base choose Thin-film solar panels at the Array works. Switch on. Under Crew jobs reserve Esteban Reyes there.",
      "Run at 20x until a thin-film solar panel is ready. Pause. Select Solar array and check the local share before placing it.",
      "Expect 115 of 150 kg local with one new panel and the local mast. Place it, resume and check the commissioned array.",
    ],
    save: fabricationSave,
  },
  {
    id: "spacecraft",
    title: "A running Array works with a local mast and panel",
    steps: [
      "In Crew jobs open Major undertakings and install all three Spacecraft works stages. Reserve Esteban Reyes there.",
      "Run at 20x until an assembly is ready. In Launch manifest under Exports enter 60 kg of spacecraft assemblies. Expect 40 kg left for other Exports.",
      "Send the Lander. Expect one result in Crew jobs only once the Lander reaches Earth.",
    ],
    save: spacecraftSave,
  },
  {
    id: "field-station",
    title: "A geologist under cover as the field station breaks down",
    steps: [
      "In Expeditions note the map return and last safe return. Close and run at 20x until the breakdown.",
      "Choose Manage trip to see the station failure, earlier map return and revised exposure deadline. Run at 20x until the team comes home empty.",
      "Wait for Maintenance, then in Plan fieldwork compare Visit with Extend at Metals Deposit. Extend to bring back two records.",
    ],
    save: stationFailureSave,
  },
  {
    id: "fieldwork",
    title: "Both Deposits found, a resident geologist and an idle laboratory",
    steps: [
      "Open Expeditions → Plan fieldwork. Visit the Metals Deposit.",
      "Run at 20x until field evidence returns. In Research Tasks → Staffed projects start Field geology. Assign a scientist in Crew jobs.",
      "Revisit either Deposit or recall the team while away to see it return empty.",
    ],
    save: fieldworkSave,
  },
  {
    id: "crops",
    title: "Four Crew, one cultivation kit and three rounds of nutrients",
    steps: [
      "Open Greenhouse from Base. Fit kit, then choose Staple and Change now. Confirm losing the Science round.",
      "Under Crew jobs assign one botanist. Check the harvest date in the Greenhouse.",
      "At 20x switch off, confirm the loss and wait an hour of game time. Switch on. Expect a later harvest and 32 kg added after nine days. Organic waste should show one recovered pack.",
    ],
    save: cropSave,
  },
  {
    id: "technician",
    title: "A Robot has just started repairing a solar array",
    steps: [
      "In Crew jobs compare 119 minutes alone with 65 staffed. Assign one technician.",
      "Run for 15 game minutes. During Assisted repair set the technician count to 0. The estimate rises but finished work stays done.",
    ],
    save: technicianSave,
  },
  {
    id: "payroll",
    title: "The Lander is bringing in enough to pay the Crew",
    steps: [
      "Open Launch manifest. Check $3M in arrears and the grace period. A food order protects $154M. New bookings are disabled.",
      "Close and run four game hours until the Lander reaches Earth. Reopen the manifest. Funding is $751M and you can book a specialist.",
    ],
    save: () => loadSample("version-61.moonbase").save(),
  },
  {
    id: "wellbeing",
    title: "Nia has asked to return to Earth",
    steps: [
      "Pause and open Crew jobs → Wellbeing. Check the four people on half rations and Nia’s request.",
      "Open Nia’s Career and check her reduced work rate. Restore Full rations in the Large-scale Crew Habitat and run for a day. All four stay, Nia recovers and her request clears.",
    ],
    save: () => {
      const game = loadSample("version-59.moonbase");
      game.advance(2);
      return game.save();
    },
  },
  {
    id: "garden",
    title: "A supplied growing hall ready for a pressurised garden",
    steps: [
      "Open Crew jobs → Major undertakings. Install the three garden stages. Assign one botanist.",
      "Open Growing hall in Base. Choose Staple, Change now and confirm. Run at 20x until two packs are spent. Switch off and confirm, then switch on again.",
      "Run at 20x until 192 kg is stored. Check Results in Crew jobs. Another retained harvest brings the count to two.",
    ],
    save: () => gardenSave(cropSave()),
  },
  {
    id: "observatory",
    title: "Radio observatory with a quiet array and local panels",
    steps: [
      "Open Crew jobs and expand Major undertakings. Review each stage and install Foundation, Installation, Commissioning and Extension.",
      "Set Scientists to assign to one. Run at 20x. Check the installed extension for 75% local mass and watch the first result arrive.",
    ],
    save: () => observatorySave(crewResidentSave()),
  },
  {
    id: "crew-jobs",
    title: "Two working extraction plants and one engineer",
    steps: [
      "Open Crew jobs on the top bar. Compare oxygen yields and assign one engineer.",
      "Reserve Esteban Reyes for the second extraction plant. Watch him change jobs and rest after 480 minutes worked.",
    ],
    save: crewJobsSave,
  },
  {
    id: "crew-emergency",
    title: "Four Crew and ten days of food",
    steps: [
      "Open the Large-scale Crew Habitat from Base. Check the 32 kg supply and 10 days of food.",
      "Select Half rations. Food lasts 20 days but work drops to 75% and stops after 10 days if you keep this up.",
      "Restore Full rations before that deadline. Import food from Supplies in Launch manifest before stores run out.",
    ],
    save() {
      const doc = JSON.parse(crewResidentSave()) as {
        state: { food: { kilograms: number } };
      };
      doc.state.food.kilograms = 32;
      return JSON.stringify(doc);
    },
  },
  {
    id: "crew-return",
    title: "Four residents and a Lander with 100 kg of metals to load",
    steps: [
      "Open Launch manifest. Under Return to Earth, check that one passenger displaces 100 kg of metals worth $100M.",
      "Under Exports set metals to 0. Go back to Imports and choose Return for Nia Okafor. A second passenger needs propellant.",
      "Close and Send the Lander. Run at 20x until the Lander reaches Earth. Open Launch manifest and book Nia again. There should be three residents and berth 1 should be available for Nia.",
    ],
    save() {
      const residents = loadCampaign(crewResidentSave());
      if (!residents.ok) throw Error(residents.message);
      const loaded = loadCampaign(
        saveWith(residents.campaign, (state) => {
          stockOf(state, "metals", 100);
        }),
      );
      if (!loaded.ok) throw Error(loaded.message);
      const result = loaded.campaign.loadExports([
        { resourceId: "metals", kilograms: 100 },
      ]);
      if (!result.ok) throw Error(result.message);
      return loaded.campaign.save();
    },
  },
  {
    id: "crew-launch",
    title: "A powered Crew vault and a free Lander",
    steps: [
      "Open Launch manifest and book one scientist. Check for 150 kg and remove them.",
      "Choose Suggest four with food. Expect 696 kg and 30 Earth Days of food. Close, select Send the Lander and choose Send empty.",
      "Run at 20x until Earth departure. The manifest locks. Save and load, then run at 20x until landing. Check the Crew vault for four occupants drawing 2 kW.",
    ],
    save: crewLaunchSave,
  },
  {
    id: "cold-trap",
    title:
      "A base with 600 Science, a free Lander and the prerequisites for Cold-trap mining",
    steps: [
      "Open the Tech Tree. Unlock Cold-trap mining under Life Support. Science falls to zero.",
      "Check that Propellant production now needs only Science. In Launch manifest add one Cold-trap head and five Ice haul lines. The imports fill 2,000 kg and cost $3,150M including the flight.",
    ],
    save: coldTrapSave,
  },
  {
    id: "lander-trade",
    title:
      "A free Lander, one Rover, 40 kg of samples and 100 kg of circuit boards",
    steps: [
      "In Launch manifest, add one Rover. Check that Add is disabled. Remove the Rover and add it again.",
      "Close the manifest and choose Send the Lander. Choose Review Exports in the warning. Your Rover order should still be on Imports.",
      "Under Exports, set 100 kg of circuit boards for $300M. Reduce that to 60 kg and add 40 kg of samples for $350M. Send the Lander. It should leave without another warning.",
      "Run at 20x until Earth arrival and check for $350M in sales. After landing, the base has two Rovers and cannot order another.",
    ],
    save: landerTradeSave,
  },
  {
    id: "everything-unlocked",
    title: "An hour into a Campaign with every Design unlocked and $5,000M",
    steps: [
      "Open the Launch manifest. All shows every available import. Select Science to see lab, telescope and antenna parts together.",
      'Type "telescope" in the box. Check that Telescope optics appears under Science.',
      "Press + on one of them: the bars and the box stay in sight, and the rows don't move.",
      "Press Clear to see all Science parts again, then select All to see every category.",
      "Close it. The build menu lists its Structures under the Base panel's groups, from Habitats to Science, and those with 0 beside them are dimmed with a dashed border. Each group's heading number is the sum of the numbers beside its Structures, leaving out dashes and shared spares for Mass drivers. Power counts battery modules only once even when both cabinets are in stock. Fold Power: it stays folded after a reload.",
    ],
    save: () => freshSaveWith(unlockEverything),
  },
  {
    id: "last-milestone",
    title:
      "An hour into a Campaign with every Milestone reached but power storage, the quickest to reach",
    steps: [
      'Look at the status panel\'s Milestones: it says "Act 1" and what the Act asks, then "Now" with Power storage before the first Night and the first two lines of its hint, with no "Next" line as none is left. Press "Show all" under the hint, or Tab to it and press Enter: the whole hint shows, and "Show less" folds it again.',
      "Pick the Battery bank in the build menu, place it on clear ground beside the Lander, and set the game to 20x. In a few real seconds the Robot has built it.",
      'A notification says "Milestone reached: Power storage before the first Night", and another that Act 8: A world of our own begins, the last Act there is.',
      'The panel now says "Act 8: A world of our own" and what it asks, with "Everything this Act asks of you is done." Then "Now" says "Every Milestone reached", with a hint that the Campaign carries on, and still no "Next" line. None of the lines below has moved up.',
      'A "A permanent presence" message opens over everything, as every Milestone is now reached, with the game paused. Press Carry on: the game runs at 20x again.',
      "Leave the game running: it carries on, and nothing ends.",
      'Click the Milestones title to fold it: beside the title it says "every Milestone reached".',
    ],
    save: () =>
      freshSaveWith((state) => {
        reachEveryMilestoneBut(state, "power-storage");
      }),
  },
  {
    id: "act-2",
    title:
      "The start of Act 2, at the reference Campaign's base with $2,500M, 400 Science, 150 kg of metals and 60 kg of circuit boards",
    steps: [
      'Look at the status panel\'s Milestones: it says "Act 2: Independence" and what it asks, then "Now" with Workshop running and its hint, then "Next" with Self-sufficiency in spare Components.',
      "Press Tech Tree and, under Industry, unlock Molten regolith electrolysis, then Parts machining. The new Designs of Act 2 are there too: Array fabrication, Concentrator towers, Thermal storage and Cold-trap mining, each saying what it brings, and for now too dear in Science.",
      "Press Launch manifest. Under Industry, add a machine tool and a casting furnace: the cost bar shows $1,150M with the Launch fee, of $2,500M. Open the Exports tab: Metals are there at $1 a kilogram. Set 60 kg of circuit boards and 40 kg of metals: Return Mass says 100 of 100 kg, and it won't take more.",
      'Press Send the Lander and set the game to 20x. As the Lander reaches Earth a notification says the Exports sold, and "Milestone reached: Metals sold", though the Milestones section still has Workshop running as "Now": Milestones can be reached in any order.',
      'When the Lander is back and unloaded, pick the Workshop in the build menu and place it near the other Plants. Once it is running, a notification says "Milestone reached: Workshop running", "Now" moves on to Self-sufficiency in spare Components, and Self-sufficient has a new chip, Spares.',
      "Leave it running on 20x for about 3 real minutes, a whole Lunation: the Spares chip says whether the Workshop has made as many as repairs have used. If it has, the Milestone is reached and, with the others reached, the Milestones section moves on to Act 3.",
      "Open the Guide: the Structures tab has the Concentrator tower under Power and the Array works under Industry, and Launches and Funding says metals are an Export.",
    ],
    slow: true,
    save: act2Save,
  },
  {
    id: "act-3",
    title:
      "The start of Act 3, with a propellant plant's Components in stock, 500 kg of propellant, 150 kg of circuit boards, 400 kg of metals and $5,000M",
    steps: [
      'Look at the status panel\'s Milestones: it says "Act 3: Scale" and what it asks, then "Now" with First propellant made.',
      'Set the game to 5x. Within a game-minute the Milestone is reached, as propellant is in stock, and "Now" moves on to Oxygen sold as propellant.',
      "Press Launch manifest and open the Exports tab. Return Mass says 0 of 350 kg, as 500 kg of propellant adds 250 kg. Set 150 kg of circuit boards and 150 kg of metals: it says 300 of 350 kg, burning 400 kg of propellant. Try 250 kg of metals: it is refused, naming the Return Mass.",
      'Press Send the Lander. A notification says "Milestone reached: Return Mass tripled", and the status panel shows 100 kg of propellant left.',
      "When the Lander reaches Earth the Funding rises by $600M. When it is back, load the last of the propellant on the Exports tab, and send it again: Oxygen sold as propellant is reached as it reaches Earth, and Now moves on to Moved into a Buried Habitat, the last of Act 3.",
      "Pick the Propellant plant in the build menu and place it on the power network. Once it runs, the propellant in the status panel, shown now against the limit of 450 kg that the Plant brings, rises by about a kilogram a game-hour.",
    ],
    slow: true,
    save: () => act3SaveFrom(act2Save()),
  },
  {
    id: "act-3-buried",
    title:
      "Act 3 on Earth Day 880, at the long-game play guide's own base as it played there, as it sends for a Buried Habitat: 524 mSv behind a water wall, $9,563M and a Buried Habitat unlocked",
    slow: true,
    steps: [
      'Pause the game. The Milestones say "Act 3: Scale", with First propellant made as "Now"; Moved into a Buried Habitat is one of the Act\'s too. Radiation says about "524.1 / 600 mSv", rising 0.25 a day behind the water wall, with the limit about 300 days off, and more with the Solar Particle Events. Funding is about $9,563M, and it is Daylight. The Lander is at Earth, so what is on the Launch manifest now comes on the next Launch.',
      "The goal: move the Mission Director into a Buried Habitat, which cuts the dose rate to 0.015 a day, before the limit. Its parts come to 5,300 kg, and a Launch carries 2,000 kg, so it takes three Launches.",
      "Open the Launch manifest and, under Protection, add 4 vault sections: 2,000 kg, a full Launch. Set the game to 20x.",
      "Each time the Lander is back and unloaded, open the manifest again: 4 more vault sections on the second Launch, then the deep life support core, under Protection, and an airlock, under Life Support, on the third. Press Send the Lander each time and confirm Send empty if prompted.",
      "Once all the parts are in, pick Buried Habitat in the build menu and place it on clear ground, early in a Daylight if you can. The excavator takes about 5 Earth Days to dig it in.",
      'Once it is commissioned and has power, click it on the map, the low mound with a hatch at one end, and press "Move here" in its pop-up. Radiation now says "+0.015 a day", and a notification says "Milestone reached: Moved into a Buried Habitat". The guide moved in on about Earth Day 949, at 550 mSv. If you like, dismantle the old Habitat to get its power back: its water wall first, then its shielding, then the Habitat itself.',
      "The rest of the base is the guide's, with its choices: its array works is switched off, and a solar array it planned waits unbuilt for the array works' Components. Note how soon the limit felt pressing, whether a Buried Habitat came at the cost of propellant, and whether those Earth Days had enough to do or dragged.",
    ],
    save: () => longGameSaveOn(880),
  },
  {
    id: "act-3-moved-in",
    title:
      "Act 3 on Earth Day 960, at the long-game play guide's base just after it moved into a Buried Habitat: 550 mSv, $3,245M and 163 Science",
    slow: true,
    steps: [
      'Pause the game. Living says "in the Buried Habitat", and the old Habitat, its water wall and its shielding are gone. Radiation says about "549.9 / 600 mSv" and "+0.015 a day". Funding is about $3,245M and Science about 163. It is Night, with about a day and a half of it left.',
      'The limit is years off now. Look at what to aim for next: the Milestones\' "Now", First propellant made, and the Tech Tree, where Propellant production is the Design it needs.',
      "Play on at 20x as you would for 15 minutes, about 75 Earth Days. The guide first made propellant on about Earth Day 1,021.",
      "Note whether you knew what to aim for, whether the Funding the Buried Habitat took was felt, and whether those Earth Days had enough to do or dragged.",
    ],
    save: () => longGameSaveOn(960),
  },
  {
    id: "act-4-optics",
    title:
      "Act 4 on Earth Day 1,690, at the long-game play guide's base just after Precision optics was unlocked, with a Greenhouse growing and $16,341M",
    slow: true,
    steps: [
      "Pause the game. Precision optics is unlocked and no optics works is built yet. A Greenhouse stands, and Water is about 396 kg. Funding is about $16,341M.",
      "Open the Launch manifest: the guide has already put an optics works' two optical grinders and metrology bench on it. Keep them or clear them: precision optics sell for $6M a kilogram, twice circuit boards, and an optics works takes 5 kg of water for each kilogram, from the same water as the Greenhouse.",
      "Play on at 20x as you would for 15 minutes, about 75 Earth Days. The guide sold its first precision optics on about Earth Day 1,714.",
      "Note whether water felt like the limit, whether you'd rather it went to optics or to the Greenhouse's Science, and whether those Earth Days had enough to do or dragged.",
    ],
    save: () => longGameSaveOn(1690),
  },
  {
    id: "act-4-late",
    title:
      "Act 4 on Earth Day 2,000, at the long-game play guide's base with an optics works, a grinding line, a Greenhouse and the late science, $3,415M and 2,026 Science",
    slow: true,
    steps: [
      "Pause the game. An optics works, a grinding line, a Greenhouse, an automated experiments lab, an infrared telescope, a radio telescope array with two antenna fields, a water tank and an oxygen tank stand. Water is about 494 of 1,400 kg: the guide switches the optics off below 320 kg, to leave the Greenhouse a Night's water. Funding is about $3,415M and Science about 2,026. In the Tech Tree, Growing halls and Large-scale Crew Habitats are unlocked, and Vault cistern comes last.",
      "Play on at 20x as you would for 15 minutes, about 75 Earth Days.",
      "Note what you spent Funding on, if anything, whether a Greenhouse's Science felt worth its water, and whether those Earth Days had enough to do or dragged.",
    ],
    save: () => longGameSaveOn(2000),
  },
  {
    id: "act-4-halls",
    title:
      "Act 4 on Earth Day 1,875, at the long-game play guide's base just after Growing halls was unlocked, with $9,149M and 201 kg of water",
    slow: true,
    steps: [
      "Pause the game. Growing halls has just been unlocked. The guide has built a third Workshop, three water-processing plants and the late science, and its optics works is switched off, as Water is about 201 kg. Funding is about $9,149M. The Launch manifest holds a grinding line's parts.",
      "Open the Tech Tree and the Guide: a growing hall earns more Science for its water than a Greenhouse, for $5,000M. The guide went on to buy three more water-processing plants, four cold-trap ice lines at $3,000M each and a growing hall, about $18,500M with the rest.",
      "Play on at 20x as you would for 15 to 20 minutes, 75 to 100 Earth Days.",
      "Note whether Funding was worth spending on Science and water, or better left idle, and whether those Earth Days had enough to do or dragged.",
    ],
    save: () => longGameSaveOn(1875),
  },
  {
    id: "act-4-end",
    title:
      "The end of Act 4, on Earth Day 2,850, at the long-game play guide's finished base, with a Large-scale Crew Habitat and a vault cistern, $36,501M and Acts 1–4 complete",
    slow: true,
    steps: [
      'Pause the game. The Milestones say Prepare a berth: the guide commissioned its Large-scale Crew Habitat on about Earth Day 2,438 and its vault cistern on about 2,505. Water is about 4,392 of 4,400 kg. Funding is about $36,501M, and Science about 7,185, with every Act 4 Design unlocked. Radiation says about "581.7 / 600 mSv", with the limit thousands of Earth Days off.',
      "The guide has switched off the Greenhouse, growing hall, infrared telescope and automated experiments lab, with nothing left for Science to buy, and its optics works and grinding line run on the water the tanks hold.",
      "Play on at 20x to Earth Day 3,000, about 30 minutes, or begin Arrival by testing a berth. Note whether there was anything left worth doing with the Funding, and whether those Earth Days had enough to do or dragged. The crew-habitat scenario tries the Large-scale Crew Habitat's commissioning and its celebration.",
    ],
    save: () => longGameSaveOn(2850),
  },
  {
    id: "crew-habitat",
    title:
      "Early in a Campaign with the last Milestone of Act 4 left, and a Large-scale Crew Habitat being commissioned",
    steps: [
      'Pause the game. The Milestones say "Act 4: Permanence", with Large-scale Crew Habitat commissioned as "Now". The Work panel shows the Large-scale Crew Habitat being commissioned. Find it on the map north-west of the Lander: three long white vaults side by side, joined by a lower spine with an airlock at each end.',
      "Click it: the pop-up says it is a Large-scale Crew Habitat. The status panel's Oxygen and Water are lower by the 600 kg and 2,500 kg it was stocked with as its Assembly started.",
      'Set the game to 20x. Within a few real seconds it is commissioned (if Commissioning fails, the Robot tries again), and a "Ready for Crew" message opens over everything, saying the base has moved on to its next phase and that the Campaign goes on. The game speed now shows Pause.',
      'Press "Carry on": the message closes and the game runs at 20x again. A notification says "Milestone reached: Large-scale Crew Habitat commissioned", and Act 5 begins with Prepare a berth. The Base panel has no "Move here" button beside it.',
      "Pause, open Launch manifest and check that food is 0 of 600 kg. Enter 4 projected residents and add one pack of food under Supplies. The forecast should show 10 Earth Days after landing. Add a Food store and check for 900 kg capacity and 132 kg Payload Mass.",
      "Close the manifest. Select the vault in Base, press Connect power and resume the clock to let the Robot lay cable. Choose four berths, check the 2 kW load and Night shortfall, then press Test load. With the clock running, look for Berth check passed. Press Stop test and check Dormant at 0 kW.",
      "Save the game and load the save: the message doesn't open again.",
      "Open the Guide: How it works explains the vault and Arrival, and the Structures tab has the Large-scale Crew Habitat under Life Support, saying what it is stocked with.",
    ],
    save: crewHabitatSave,
  },
];
