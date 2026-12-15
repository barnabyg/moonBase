import { communitySave } from "./try-scenarios/community";
import { vaults } from "./try-scenarios/vaults";
import { sustainability } from "./try-scenarios/sustainability";
import { parallelResearchSave } from "./try-scenarios/parallel-research";
import { oxygenScenario } from "./try-scenarios/oxygen";
import { purificationScenario } from "./try-scenarios/purification";
import { medicalScenario } from "./try-scenarios/medical-care";
import { baseScenarios } from "./try-scenarios/base";
import { campaignScenarios } from "./try-scenarios/campaign";
import { crowdedScenarios } from "./try-scenarios/crowded";
import { decorationsScenarios } from "./try-scenarios/decorations";
import { lateGameScenarios } from "./try-scenarios/late-game";
import { scienceScenarios } from "./try-scenarios/science";
import { storesScenarios } from "./try-scenarios/stores";
import type { TryScenario } from "./try-scenarios/try-scenario";

// What `npm run try` can start the game in, so that a change can be tried by
// hand without playing up to it (see docs/trying-things.md). A scenario may
// play the Campaign through the simulation interface, or edit the save's text
// to get there faster: this is a way to look at something, not a test of the
// game's balance.
//
// Each group of scenarios, with what it builds, is in its own file under
// try-scenarios/, and save-editing.ts has what they share for editing a save.

export type { TryScenario } from "./try-scenarios/try-scenario";
export {
  freshSaveWith,
  type EditableSaveState,
} from "./try-scenarios/save-editing";
export {
  act2SaveFrom,
  act3SaveFrom,
  CREW_HABITAT_SITE,
  crewHabitatSave,
  referenceStepsKeepingAct1sEnd,
} from "./try-scenarios/campaign";
export {
  buriedHabitatBase,
  buriedHabitatSites,
  SPLIT_NETWORK_SITES,
  splitNetworkSave,
} from "./try-scenarios/base";
export {
  fullStoreSave,
  opticsBaseSave,
  propellantTanksSave,
  regolithDiggerSave,
  storageTanksSave,
} from "./try-scenarios/stores";
export { decorationsSave } from "./try-scenarios/decorations";
export {
  EXPERIMENTS_LAB_TASK,
  experimentsLabSave,
  greenhouseSave,
  INFRARED_TELESCOPE_SITES,
  infraredTelescopeSave,
  observingSitesSave,
  RADIO_TELESCOPE_ARRAY_SITES,
  radioTelescopeArraySave,
} from "./try-scenarios/science";
export { LATE_GAME_SCIENCE } from "./try-scenarios/late-game";

export const tryScenarios: readonly TryScenario[] = [
  vaults,
  sustainability,
  ...campaignScenarios,
  purificationScenario,
  oxygenScenario,
  {
    id: "parallel-research",
    title: "Two scientists, two laboratories and an active Research queue",
    steps: [
      "In Research Tasks → Staffed projects start Sample analysis at 25, 22 m and Thermal study at 25, 38 m.",
      "Assign two scientists. The first project takes four hours and the second waits. Under Workplace limits and priorities set both laboratory limits to 1. Each now takes eight hours.",
      "Run a minute to record Two programmes. Set one limit to 0. Only that project pauses. The Task queue keeps running.",
    ],
    save: parallelResearchSave,
  },
  medicalScenario,
  {
    id: "community",
    title: "Two full vaults and two community rooms",
    steps: [
      "In Crew jobs assign one botanist and one engineer. Open Community to see 48/48 served by dining and recreation.",
      "In Base switch the recreation room off. Run a minute to see 0/48 served by both. Switch it on and run another minute to restore 48/48.",
    ],
    save: communitySave,
  },
  ...baseScenarios,
  ...storesScenarios,
  ...decorationsScenarios,
  ...scienceScenarios,
  ...lateGameScenarios,
  ...crowdedScenarios,
];
