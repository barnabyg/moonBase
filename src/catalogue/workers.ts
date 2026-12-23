import type { Catalogue } from "./types";

// What does the work: the Robots, the Machines and the Rover, and the
// Expeditions it goes on.

export const robot: Catalogue["robot"] = {
  description:
    "A humanoid Robot that carries out every Work Order by itself: it fetches Components from the stockpile, drives the Machines into place, assembles and commissions Structures, lays power cable, carries out Maintenance and parks the Machines before Night.",
  walkingSpeedMetresPerHour: 12,
  workingGapMetres: 1,
  cableLayingSpeedMetresPerHour: 6,
  // About five weeks of steady work before it needs to repair itself.
  dustWearPercentPerHour: 0.1,
  // Falling slowly at first, so that a Robot low enough to need repair
  // still gets itself there in hours rather than days.
  performance: { thresholdPercent: 50, exponent: 0.5 },
  selfRepairThresholdPercent: 10,
  selfRepairHours: 3,
  // Enough to keep working, at well under full speed.
  makeshiftRepairPercent: 30,
  conditionFloorPercent: 1,
  // Down the Lander's ladder, one careful rung at a time.
  climbingDownHours: 0.25,
};

export const machineTypes: Catalogue["machineTypes"] = [
  {
    id: "excavator",
    label: "Excavator",
    description:
      "Grades the ground for every Construction's Site Preparation, digs the Regolith for the Structures the regolith printer prints, and digs Regolith into the base's stock when it has nothing else to do.",
    footprintRadiusMetres: 1.6,
    drivingSpeedMetresPerHour: 30,
    activationHours: 0.25,
    // Its tracks and bucket teeth take the worst of the Dust.
    dustWearPercentPerWorkingHour: 0.4,
    dustWearPercentPerDrivingHour: 0.2,
    // Enough to keep its hydraulics and batteries from freezing.
    heaterKilowatts: 0.2,
    coldWearPercentPerNightHour: 0.2,
  },
  {
    id: "regolith-printer",
    label: "Regolith printer",
    description:
      "Prints Structures made of Regolith layer by layer, such as shielding over a Habitat, from Regolith the excavator digs on site.",
    footprintRadiusMetres: 1.8,
    drivingSpeedMetresPerHour: 20,
    activationHours: 0.5,
    dustWearPercentPerWorkingHour: 0.3,
    dustWearPercentPerDrivingHour: 0.2,
    heaterKilowatts: 0.2,
    coldWearPercentPerNightHour: 0.2,
  },
];

// Built to cover ground, so it drives far faster than the Machines and
// wears down less for it.
export const rover: Catalogue["rover"] = {
  label: "Rover",
  fleetLimit: 2,
  description:
    "Carries a Robot off the map on Expeditions, for water ice and, with the Tech Tree, whatever else its Designs offer. The base starts with one. The Rovers Design lets you ship a second.",
  footprintRadiusMetres: 1.5,
  drivingSpeedMetresPerHour: 240,
  dustWearPercentPerDrivingHour: 0.1,
  heaterKilowatts: 0.2,
  coldWearPercentPerNightHour: 0.2,
};

export const expeditions: Catalogue["expeditions"] = {
  resupply: {
    metalsKg: 150,
    propellantKg: 300,
    awayEarthDays: 4,
    periodEarthDays: 30,
  },
  unloadingHours: 1,
  types: [
    // Three Earth Days away for enough ice to make more water than the
    // Mission Director drinks in a Lunation.
    {
      id: "water-ice",
      label: "Water ice",
      description: "Hauls ice from a shadowed crater.",
      awayEarthDays: 3,
      kind: "bulk-resource",
      resourceId: "water-ice",
      kilograms: 200,
    },
    // These two pay less each Earth Day, even sent without a pause, than the
    // one extraction plant makes (7.2 kg of metals and
    // 4.8 kg of silicon an Earth Day, over a Lunation), and a load of metals
    // sells for a fifth of the Launch fee. Their Design comes early, before
    // the second Launch brings the first extraction plant, so they bridge a
    // base to its Plants, and later top it up, even through a Night and with
    // no power, but can't take the place of the Plants, and they cost the
    // base a Robot for six Earth Days: its only one, until a second lands.
    {
      id: "prospecting-metals",
      label: "Prospecting for metals",
      description: "Picks over a richer site than the base's own Regolith.",
      designId: "prospecting-expeditions",
      awayEarthDays: 6,
      kind: "bulk-resource",
      resourceId: "metals",
      kilograms: 30,
      revisit: {
        kilograms: 20,
        bonus: { kind: "components", componentId: "spare-component", count: 2 },
      },
    },
    {
      id: "prospecting-silicon",
      label: "Prospecting for silicon",
      description: "Picks over a richer site than the base's own Regolith.",
      designId: "prospecting-expeditions",
      awayEarthDays: 6,
      kind: "bulk-resource",
      resourceId: "silicon",
      kilograms: 20,
      revisit: { kilograms: 10, bonus: { kind: "science", science: 12 } },
    },
    // 2.5 Science an Earth Day, against about 6 from Research Tasks, so that it
    // adds to research rather than replacing it. Sent without a pause through
    // the whole Campaign it comes to a third of the Science the Tech Tree costs,
    // for a Robot and the Rover gone for good.
    {
      id: "survey",
      label: "Survey",
      description: "Studies the ground far from the base.",
      designId: "survey-expeditions",
      awayEarthDays: 10,
      kind: "science",
      science: 25,
    },
    // The sample price falls with cumulative sales but stays above the
    // price of circuit boards at every step (resources.ts).
    {
      id: "sample-return",
      label: "Sample return",
      description:
        "Gathers rock and Regolith from sites scientists on Earth have asked for, to sell to them.",
      designId: "sample-return",
      awayEarthDays: 8,
      kind: "bulk-resource",
      resourceId: "samples",
      kilograms: 40,
    },
    // Landmarks (ADR-0015, #352): named places beyond the map, each surveyed
    // once, one coming with each stretch of the Campaign. Each pays well above
    // what the same Earth Days of Research Tasks would (about 6 Science an
    // Earth Day late on), as it pays once and takes a Robot and the Rover: the
    // two Science ones 12.5 and 20 an Earth Day. All three together are 550
    // Science, under 3% of what the Tech Tree costs. The old landing site's
    // 15 spare Components would cost $15M and 300 kg on a Launch.
    {
      id: "old-landing-site",
      label: "Old landing site",
      description:
        "Salvages spare Components from a lander that came down long before the base.",
      designId: "survey-expeditions",
      awayEarthDays: 8,
      kind: "landmark",
      reward: { kind: "components", componentId: "spare-component", count: 15 },
    },
    {
      id: "lava-tube-skylight",
      label: "Lava tube skylight",
      description:
        "Studies a lava tube through the hole where its roof fell in.",
      designId: "buried-habitat",
      alsoNeedsDesignIds: ["survey-expeditions"],
      awayEarthDays: 12,
      kind: "landmark",
      reward: { kind: "science", science: 150 },
    },
    {
      id: "far-crater-rim",
      label: "Far crater rim",
      description:
        "Studies the layers laid bare in the rim of a crater far from the base.",
      designId: "cold-trap-mining",
      alsoNeedsDesignIds: ["survey-expeditions"],
      awayEarthDays: 20,
      kind: "landmark",
      reward: { kind: "science", science: 400 },
    },
    {
      kind: "outpost",
      id: "remote-research-station",
      label: "Remote research station",
      description:
        "A robotic Outpost studying the lava tube. No Crew or Field station needed.",
      landmarkId: "lava-tube-skylight",
      designId: "parts-machining",
      alsoNeedsDesignIds: ["propellant-production"],
      awayEarthDays: 6,
      metalsKg: 1200,
      propellantKg: 400,
      commissioning: { science: 180, funding: 0 },
      recurring: { science: 90, funding: 0 },
    },
    {
      kind: "outpost",
      id: "heritage-monitoring",
      label: "Heritage monitoring Outpost",
      description: "Monitor the condition of the old landing site.",
      landmarkId: "old-landing-site",
      designId: "parts-machining",
      alsoNeedsDesignIds: ["propellant-production"],
      awayEarthDays: 6,
      metalsKg: 600,
      propellantKg: 200,
      commissioning: { science: 0, funding: 100 },
      recurring: { science: 0, funding: 150 },
    },
    {
      kind: "outpost",
      id: "crater-mapping",
      label: "Crater mapping Outpost",
      description: "Map the far crater rim for research and navigation.",
      landmarkId: "far-crater-rim",
      designId: "parts-machining",
      alsoNeedsDesignIds: ["propellant-production"],
      awayEarthDays: 6,
      metalsKg: 900,
      propellantKg: 300,
      commissioning: { science: 60, funding: 75 },
      recurring: { science: 45, funding: 75 },
    },
  ],
  // A Survey also finds where the late telescopes do best (ADR-0009, #264): once
  // a telescope's Design is unlocked, the next Survey back finds a site of its
  // kind. On a 1 km map their dark and quiet radii are easy to keep clear
  // anywhere, so a site earns its place by rate: a telescope standing wholly on
  // one works its rounds half as fast again, an infrared telescope 57 Science a
  // Lunation more, an array with one field 44 more, against the Survey's 25. A
  // 40 m circle holds several infrared telescopes; for an array only its own
  // footprint counts, and its fields' work is sped up with it. Its centre is
  // 250 m to 420 m from the Lander, so the whole circle is on the map and well
  // clear of the base, beyond a long cable.
  observingSites: {
    kinds: [
      {
        id: "dark",
        label: "Dark site",
        designId: "infrared-astronomy",
        keptClearOf: "lit",
      },
      {
        id: "radio-quiet",
        label: "Radio-quiet site",
        designId: "radio-astronomy",
        keptClearOf: "plants",
      },
    ],
    radiusMetres: 40,
    roundsFasterBy: 0.5,
    fromLanderMetres: { least: 250, most: 420 },
  },
  // Prospecting also finds where the ground is richer (ADR-0014, #351): the
  // first Expedition back for metals finds the metals Deposit, and the first
  // back for silicon the silicon Deposit. An extraction plant, of either size,
  // standing wholly on one makes half as much again of its resource while it
  // runs for metals and silicon: 0.9 kg of metals an hour, or 0.6 kg of
  // silicon, from the same Regolith and power, so two on a Deposit make what
  // three make elsewhere, and the whole-number ratios still fit. A 25 m circle
  // holds several. Its centre is 120 m to 250 m from the Lander, which is 20 to
  // 42 hours of a Robot's cable at 6 m an hour, and 10 to 21 of walking each
  // way: nearer than an observing site, as Prospecting comes to a young base.
  // The extra metals of one extraction plant, 144 kg in a Daylight, don't pay
  // a Launch fee: metals sell against the Return Mass, not the Plant's rate
  // (docs/balancing.md, "Deposits").
  deposits: {
    kinds: [
      {
        id: "metals",
        label: "Metals Deposit",
        expeditionTypeId: "prospecting-metals",
        resourceId: "metals",
      },
      {
        id: "silicon",
        label: "Silicon Deposit",
        expeditionTypeId: "prospecting-silicon",
        resourceId: "silicon",
      },
    ],
    radiusMetres: 25,
    makesMoreBy: 0.5,
    fromLanderMetres: { least: 120, most: 250 },
    plants: [
      { structureTypeId: "extraction-plant", recipeId: "metals-and-silicon" },
      {
        structureTypeId: "large-extraction-plant",
        recipeId: "metals-and-silicon",
      },
    ],
  },
};
