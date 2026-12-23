import type { Catalogue } from "./types";

// The Research Tasks, the observing programme and the Tech Tree's Designs.

// From a few hours to two Lunations. The short ones pay more Science an
// hour, but the queue is short, so the player has to come back to keep it
// filled; the long ones run unattended, through a Night, a round trip of the
// Lander or longer. Some are offered only once the Design they study is unlocked. Run back to
// back, they take about thirty Lunations, so research carries on long
// after the base is self-sufficient.
export const researchQueueLimit: Catalogue["researchQueueLimit"] = 3;

export const researchTasks: Catalogue["researchTasks"] = [
  {
    id: "regolith-sample-analysis",
    label: "Regolith sample analysis",
    lengthHours: 6,
    science: 5,
  },
  {
    id: "ice-volatiles-assay",
    label: "Ice volatiles assay",
    lengthHours: 12,
    science: 8,
  },
  {
    id: "radiation-environment-survey",
    label: "Radiation environment survey",
    lengthHours: 24,
    science: 12,
  },
  {
    id: "robot-teamwork-trial",
    label: "Robot teamwork trial",
    lengthHours: 36,
    science: 16,
    requiresDesignId: "robots",
  },
  {
    id: "dust-levitation-study",
    label: "Dust levitation study",
    lengthHours: 48,
    science: 20,
  },
  {
    id: "sintered-block-testing",
    label: "Sintered block testing",
    lengthHours: 48,
    science: 20,
    requiresDesignId: "regolith-sintering",
  },
  {
    id: "dust-adhesion-trial",
    label: "Dust adhesion trial",
    lengthHours: 60,
    science: 25,
    requiresDesignId: "dust-sealed-solar-arrays",
  },
  {
    id: "cryogenic-boil-off-trial",
    label: "Cryogenic boil-off trial",
    lengthHours: 60,
    science: 25,
    requiresDesignId: "bulk-supply-tanks",
  },
  {
    id: "lander-turnaround-study",
    label: "Lander turnaround study",
    lengthHours: 60,
    science: 25,
  },
  {
    id: "seismic-monitoring",
    label: "Seismic monitoring",
    lengthHours: 72,
    science: 30,
  },
  {
    id: "plume-erosion-survey",
    label: "Plume erosion survey",
    lengthHours: 72,
    science: 30,
  },
  {
    id: "water-wall-dosimetry",
    label: "Water-wall dosimetry",
    lengthHours: 72,
    science: 30,
    requiresDesignId: "water-wall-shielding",
  },
  {
    id: "thin-film-cell-ageing-study",
    label: "Thin-film cell ageing study",
    lengthHours: 84,
    science: 35,
    requiresDesignId: "thin-film-solar-cells",
  },
  {
    id: "molten-regolith-assay",
    label: "Molten regolith assay",
    lengthHours: 90,
    science: 40,
    requiresDesignId: "molten-regolith-electrolysis",
  },
  {
    id: "electrolysis-yield-trial",
    label: "Electrolysis yield trial",
    lengthHours: 96,
    science: 45,
    requiresDesignId: "water-electrolysis",
  },
  {
    id: "night-surface-photometry",
    label: "Night surface photometry",
    lengthHours: 108,
    science: 48,
    requiresDesignId: "tall-light-masts",
  },
  {
    id: "hypervelocity-impact-testing",
    label: "Hypervelocity impact testing",
    lengthHours: 120,
    science: 50,
    requiresDesignId: "whipple-shielding",
  },
  {
    id: "thermal-cycling-survey",
    label: "Thermal cycling survey",
    lengthHours: 132,
    science: 52,
  },
  {
    id: "micrometeorite-flux-count",
    label: "Micrometeorite flux count",
    lengthHours: 144,
    science: 55,
  },
  {
    id: "low-frequency-radio-survey",
    label: "Low-frequency radio survey",
    lengthHours: 168,
    science: 60,
  },
  {
    id: "battery-cold-soak-cycling",
    label: "Battery cold-soak cycling",
    lengthHours: 192,
    science: 66,
    requiresDesignId: "large-battery-banks",
  },
  // These four pay back at least what their Designs cost, as the Tech Tree's
  // Science is tight: 120 more with nothing to pay for it put its last Designs
  // out of reach. The Deposit assay survey kept its 80 when Prospecting
  // Expeditions came down to 30 (#249).
  // Their 27 Earth Days come from the Grinding line yield survey, as research
  // already takes up nearly the whole Campaign: 15 for the first two, 5 for
  // the Sample container seal trial, which came with Sample return (#354), and
  // 7 for the Rover fleet trial, which came with Rovers (#355), as long as the
  // Low-frequency radio survey, which pays as much.
  {
    id: "rover-instrument-trial",
    label: "Rover instrument trial",
    lengthHours: 120,
    science: 40,
    requiresDesignId: "survey-expeditions",
  },
  {
    id: "deposit-assay-survey",
    label: "Deposit assay survey",
    lengthHours: 240,
    science: 80,
    requiresDesignId: "prospecting-expeditions",
  },
  {
    id: "sample-container-seal-trial",
    label: "Sample container seal trial",
    lengthHours: 120,
    science: 40,
    requiresDesignId: "sample-return",
  },
  {
    id: "rover-fleet-trial",
    label: "Rover fleet trial",
    lengthHours: 168,
    science: 60,
    requiresDesignId: "rovers",
  },
  {
    id: "deployment-hinge-fatigue-study",
    label: "Deployment hinge fatigue study",
    lengthHours: 192,
    science: 66,
    requiresDesignId: "prefabricated-solar-arrays",
  },
  {
    id: "heat-flow-measurement",
    label: "Heat flow measurement",
    lengthHours: 240,
    science: 80,
  },
  {
    id: "night-landing-trials",
    label: "Night landing trials",
    lengthHours: 240,
    science: 80,
    requiresDesignId: "landing-pad-lights",
  },
  {
    id: "microwave-penetration-trial",
    label: "Microwave penetration trial",
    lengthHours: 288,
    science: 94,
    requiresDesignId: "microwave-sintering",
  },
  // Pays for most of Parts machining, as the Tech Tree is otherwise left a
  // few dozen Science short. Offered only once it is unlocked, and at the rate
  // of the other long tasks.
  {
    id: "machined-part-wear-trial",
    label: "Machined part wear trial",
    lengthHours: 336,
    science: 108,
    requiresDesignId: "parts-machining",
  },
  {
    id: "dust-screen-efficiency-trial",
    label: "Dust screen efficiency trial",
    lengthHours: 336,
    science: 108,
    requiresDesignId: "electrodynamic-dust-screens",
  },
  {
    id: "envelope-wear-audit",
    label: "Envelope wear audit",
    lengthHours: 432,
    science: 135,
    requiresDesignId: "hardened-habitat",
  },
  {
    id: "lunar-wafer-yield-survey",
    label: "Lunar wafer yield survey",
    lengthHours: 480,
    science: 148,
    requiresDesignId: "integrated-fabrication",
  },
  {
    id: "solar-wind-volatiles-survey",
    label: "Solar wind volatiles survey",
    lengthHours: 576,
    science: 172,
  },
  // Act 3's, offered only once Act 2's last Design is unlocked, and Act 4's after
  // them, so that neither shortens the Act before. Each is long and pays little.
  {
    id: "ascent-margin-study",
    label: "Ascent margin study",
    lengthHours: 1920,
    science: 500,
    requiresDesignId: "cold-trap-mining",
  },
  {
    id: "liquefier-boil-off-trial",
    label: "Liquefier boil-off trial",
    lengthHours: 2640,
    science: 650,
    requiresDesignId: "propellant-production",
  },
  {
    id: "propellant-purity-audit",
    label: "Propellant purity audit",
    lengthHours: 3120,
    science: 760,
    requiresDesignId: "propellant-production",
  },
  {
    id: "ascent-load-survey",
    label: "Ascent load survey",
    lengthHours: 4320,
    science: 900,
    requiresDesignId: "large-propellant-production",
  },
  {
    id: "vacuum-figuring-study",
    label: "Vacuum figuring study",
    lengthHours: 6240,
    science: 1050,
    requiresDesignId: "large-propellant-production",
  },
  {
    id: "optical-coating-trial",
    label: "Optical coating trial",
    lengthHours: 7680,
    science: 1150,
    requiresDesignId: "precision-optics",
  },
  {
    id: "long-term-figure-audit",
    label: "Long-term figure audit",
    lengthHours: 9600,
    science: 1350,
    requiresDesignId: "precision-optics",
  },
  {
    id: "grinding-line-yield-survey",
    label: "Grinding line yield survey",
    lengthHours: 13032,
    science: 1900,
    requiresDesignId: "optics-grinding-line",
  },
  // The Greenhouse chain's. Research already fills the Campaign to Earth Day 3,000,
  // so that this takes its 30 Earth Days from the Grinding line yield survey above.
  {
    id: "hall-yield-trial",
    label: "Hall yield trial",
    lengthHours: 720,
    science: 207,
    requiresDesignId: "growing-halls",
  },
  // Pays for most of the Lunar greenhouses Design, at the rate of a short Research
  // Task: with no more than this, the whole tree stays payable, and the guide still
  // finishes research by Earth Day 3,000.
  {
    id: "closed-loop-crop-trial",
    label: "Closed-loop crop trial",
    lengthHours: 336,
    science: 130,
    requiresDesignId: "lunar-greenhouses",
  },
  // Act 2's. So that the reference Campaign's research doesn't change, none is
  // offered sooner than the longest of Act 1's, which it never gets past: each
  // is offered only by a Design it never unlocks, or runs longer. The longest
  // pay about 0.25 Science an hour, less than any before them, and they carry
  // research on to about Earth Day 900.
  {
    id: "panel-line-yield-trial",
    label: "Panel line yield trial",
    lengthHours: 504,
    science: 150,
    requiresDesignId: "array-fabrication",
  },
  {
    id: "heliostat-tracking-trial",
    label: "Heliostat tracking trial",
    lengthHours: 744,
    science: 210,
    requiresDesignId: "concentrator-towers",
  },
  {
    id: "heat-store-cycling-trial",
    label: "Heat store cycling trial",
    lengthHours: 816,
    science: 225,
    requiresDesignId: "thermal-storage",
  },
  {
    id: "cold-trap-core-survey",
    label: "Cold-trap core survey",
    lengthHours: 888,
    science: 245,
    requiresDesignId: "cold-trap-mining",
  },
  {
    id: "polar-volatiles-mapping",
    label: "Polar volatiles mapping",
    lengthHours: 1560,
    science: 410,
  },
  {
    id: "deep-crust-heat-probe",
    label: "Deep crust heat probe",
    lengthHours: 1680,
    science: 430,
  },
  {
    id: "solar-cycle-dosimetry",
    label: "Solar cycle dosimetry",
    lengthHours: 1800,
    science: 455,
  },
  {
    id: "native-metal-census",
    label: "Native metal census",
    lengthHours: 1920,
    science: 480,
  },
  {
    id: "long-baseline-seismology",
    label: "Long-baseline seismology",
    lengthHours: 1980,
    science: 490,
  },
  // A whole Lunation.
  {
    id: "lunar-laser-ranging",
    label: "Lunar laser ranging",
    lengthHours: 708,
    science: 205,
  },
  {
    id: "deep-regolith-core-study",
    label: "Deep regolith core study",
    lengthHours: 960,
    science: 270,
  },
  // Two Lunations.
  {
    id: "buried-vault-dose-survey",
    label: "Buried vault dose survey",
    // Pays for the Buried Habitat's Design, so that the whole Tech Tree stays
    // payable with the same margin as before it.
    lengthHours: 1440,
    science: 400,
    requiresDesignId: "water-wall-shielding",
  },
  {
    id: "long-stay-health-study",
    label: "Long-stay health study",
    lengthHours: 1416,
    science: 380,
  },
];

// A round takes two Earth Days of a telescope's observing at Night and
// earns 6 Science, so one telescope earns some 28 Science a Lunation,
// through its 228 hours of Night: about an eighth of what Research Tasks
// run back to back pay in a Lunation. A second telescope doubles it, for
// its price and its power through the Night. The telescope's Design
// pays for itself in about two Lunations of observing.
export const observingProgramme: Catalogue["observingProgramme"] = {
  label: "Night-sky survey",
  lengthHours: 48,
  science: 6,
};

export const designCategories: Catalogue["designCategories"] = [
  { id: "power", label: "Power" },
  { id: "construction", label: "Construction" },
  { id: "protection", label: "Protection" },
  { id: "life-support", label: "Life Support" },
  { id: "industry", label: "Industry" },
  { id: "mobility", label: "Mobility" },
];

// Everything the base could have before the Tech Tree belongs to a
// starting Design. The rest cost, between them, a little less Science than
// the Research Tasks pay, many of which are offered only once a Design is
// unlocked, so the research list grows with the tree. The cost rises with
// depth: the first Designs past a starting one mostly take a few Earth
// Days of research, those past them a Lunation or so each.
export const designs: Catalogue["designs"] = [
  {
    id: "solar-arrays",
    label: "Solar arrays",
    description:
      "Solar panels on a mast, which generate power in Daylight and nothing at Night.",
    category: "power",
    starting: true,
    scienceCost: 0,
    prerequisiteDesignIds: [],
  },
  {
    id: "battery-banks",
    label: "Battery banks",
    description:
      "Battery modules in a cabinet, which store power in Daylight to use at Night.",
    category: "power",
    starting: true,
    scienceCost: 0,
    prerequisiteDesignIds: [],
  },
  {
    id: "large-battery-banks",
    label: "Large battery banks",
    description:
      "Bigger battery banks, to carry more of the base through the Night.",
    category: "power",
    starting: false,
    scienceCost: 25,
    prerequisiteDesignIds: ["battery-banks"],
  },
  {
    id: "thin-film-solar-cells",
    label: "Thin-film solar cells",
    description:
      "Thin, light solar cells on a flexible backing, so that every solar array shipped from now on generates more for the mass it ships. Arrays and panels the base already has stay as they are.",
    category: "power",
    starting: false,
    scienceCost: 150,
    prerequisiteDesignIds: ["solar-arrays", "vacuum-fabrication"],
  },
  {
    id: "tall-light-masts",
    label: "Tall Light Masts",
    description:
      "A taller Light Mast with two light heads, which lights a far wider circle at Night, drawing a little more than a battery bank stores.",
    category: "power",
    starting: false,
    scienceCost: 150,
    prerequisiteDesignIds: ["light-masts", "large-battery-banks"],
  },
  {
    id: "concentrator-towers",
    label: "Concentrator towers",
    description:
      "A ring of mirrors throwing the sun onto one receiver on a tower, for as much power as a field of solar arrays with far less to clean and repair, and at a far higher price.",
    category: "power",
    starting: false,
    scienceCost: 600,
    prerequisiteDesignIds: [
      "thin-film-solar-cells",
      "dust-sealed-solar-arrays",
    ],
  },
  {
    id: "thermal-storage",
    label: "Thermal storage",
    description:
      "A block of sintered Regolith that takes in heat by day and gives it back by night, storing as much as a row of large battery banks in one Launch, with far less to keep warm and to repair.",
    category: "power",
    starting: false,
    scienceCost: 800,
    prerequisiteDesignIds: ["large-battery-banks", "regolith-sintering"],
  },
  {
    id: "light-masts",
    label: "Light Masts",
    description:
      "Lights on a pole, which switch on by themselves at Night to light up the ground round them.",
    category: "construction",
    starting: true,
    scienceCost: 0,
    prerequisiteDesignIds: [],
  },
  {
    id: "maintenance-spares",
    label: "Maintenance spares",
    description:
      "Spare Components, which the Robot uses up restoring the Condition of what has worn down.",
    category: "construction",
    starting: true,
    scienceCost: 0,
    prerequisiteDesignIds: [],
  },
  {
    id: "decorations",
    label: "Decorations",
    description:
      "A flag pole, a founding memorial, a rock garden and a viewing area for the Mission Director, there for how they look and what they mean rather than for what they do.",
    category: "construction",
    starting: true,
    scienceCost: 0,
    prerequisiteDesignIds: [],
  },
  {
    id: "prefabricated-solar-arrays",
    label: "Prefabricated solar arrays",
    description:
      "Solar arrays put together and tested on Earth, shipped folded on their mast with the best Components unlocked, so that every one shipped from now on goes up in under half the hours. Arrays and Components the base already has stay as they are.",
    category: "construction",
    starting: false,
    scienceCost: 20,
    prerequisiteDesignIds: ["solar-arrays"],
  },
  {
    id: "regolith-sintering",
    label: "Regolith sintering",
    description:
      "Fusing Regolith into a hard slab with heat as it is printed, so that the regolith printer can lay a landing pad with no Components from Earth, from Regolith the excavator digs on site.",
    category: "construction",
    starting: false,
    scienceCost: 40,
    prerequisiteDesignIds: ["regolith-shielding"],
  },
  {
    id: "microwave-sintering",
    label: "Microwave sintering",
    description:
      "Microwaves that fuse each layer of Regolith as the regolith printer lays it, so that it prints shielding over a Habitat in under half the hours.",
    category: "construction",
    starting: false,
    scienceCost: 200,
    prerequisiteDesignIds: ["regolith-sintering"],
  },
  {
    id: "regolith-shielding",
    label: "Regolith shielding",
    description:
      "A shell of Regolith, dug on site by the excavator and printed over a Habitat, which cuts the Radiation Dose inside.",
    category: "protection",
    starting: true,
    scienceCost: 0,
    prerequisiteDesignIds: [],
  },
  {
    id: "dust-sealed-solar-arrays",
    label: "Dust-sealed solar arrays",
    description:
      "Every solar array shipped from now on has its tracking drive and hinges sealed against Dust, so that it wears down more slowly. Arrays and masts the base already has stay as they are.",
    category: "protection",
    starting: false,
    scienceCost: 20,
    prerequisiteDesignIds: ["solar-arrays"],
  },
  {
    id: "electrodynamic-dust-screens",
    label: "Electrodynamic dust screens",
    description:
      "Electrodes woven through the panels of every solar array shipped from now on, which push Dust off the cells, so that it coats them far more slowly. Arrays and panels the base already has stay as they are.",
    category: "protection",
    starting: false,
    scienceCost: 200,
    prerequisiteDesignIds: ["dust-sealed-solar-arrays"],
  },
  {
    id: "whipple-shielding",
    label: "Whipple shielding",
    description:
      "A thin bumper plate standing clear of a battery bank's cabinet, which shatters a Micrometeorite before it strikes, so that it takes a quarter of the wear. Battery banks of either size can be built in a Whipple-shielded cabinet, chosen in the build menu, for more mass and money; plain cabinets stay on sale. Banks the base already has keep the cabinet they were built with.",
    category: "protection",
    starting: false,
    scienceCost: 60,
    prerequisiteDesignIds: ["regolith-shielding", "battery-banks"],
  },
  // Dear, past the water wall, as the end of what can be done about the
  // Radiation Dose. Its Science comes from a Research Task
  // of its own, the Buried vault dose survey.
  {
    id: "buried-habitat",
    label: "Buried Habitat",
    description:
      "A pressure vault sunk in a trench and heaped over with metres of Regolith, which cuts the Radiation Dose inside to under a sixteenth of a water wall's.",
    category: "protection",
    starting: false,
    scienceCost: 400,
    prerequisiteDesignIds: ["water-wall-shielding"],
  },
  // What the Campaign builds towards. It costs little Science, as research is full to Earth Day
  // 3,000: what it takes is Funding, oxygen and water. Needing Growing halls keeps it until
  // about Earth Day 2,000 at the soonest, so that it is what the last hours are for,
  // and gives two dozen Crew the means to grow their food. See "What the last hours are for" in
  // docs/balancing.md.
  {
    id: "crew-habitats",
    label: "Large-scale Crew Habitats",
    description:
      "A pressure vault three times a Buried Habitat's, for two dozen Crew, stocked with a Lunation of their oxygen and water before it is sealed: the base ready for the people who come next.",
    category: "life-support",
    starting: false,
    scienceCost: 100,
    prerequisiteDesignIds: ["buried-habitat", "growing-halls"],
  },
  // The Greenhouse chain's last Design, far more than Research Tasks pay: what they
  // leave comes from Greenhouses and growing halls, so that more of them, and the water
  // they drink, are the way to it. See docs/balancing.md.
  {
    id: "vault-cistern",
    label: "Vault cistern",
    description:
      "Cells of water sunk all round a Buried Habitat's vault, which cut the Radiation Dose inside to a fifth, and must be filled all at once from what the base holds in its tanks.",
    category: "protection",
    starting: false,
    scienceCost: 9000,
    prerequisiteDesignIds: [
      "growing-halls",
      "buried-habitat",
      "bulk-supply-tanks",
    ],
  },
  {
    id: "water-wall-shielding",
    label: "Water-wall shielding",
    description:
      "Bladders of water laid over a Habitat's Regolith shielding, which stop much of the radiation that gets through Regolith.",
    category: "protection",
    starting: false,
    scienceCost: 40,
    prerequisiteDesignIds: ["regolith-shielding"],
  },
  {
    id: "hardened-habitat",
    label: "Hardened Habitat",
    description:
      "An inflatable Habitat with an envelope layered like a Whipple shield, which Micrometeorites and Plume Ejecta wear down far less.",
    category: "protection",
    starting: false,
    scienceCost: 320,
    prerequisiteDesignIds: ["whipple-shielding", "inflatable-habitat"],
  },
  {
    id: "inflatable-habitat",
    label: "Inflatable Habitat",
    description:
      "A Habitat kit with an airlock, which the Mission Director can live in once it is commissioned.",
    category: "life-support",
    starting: true,
    scienceCost: 0,
    prerequisiteDesignIds: [],
  },
  {
    id: "life-support-resupply",
    label: "Life support resupply",
    description: "Oxygen and water in pressurised tanks, shipped from Earth.",
    category: "life-support",
    starting: true,
    scienceCost: 0,
    prerequisiteDesignIds: [],
  },
  {
    id: "water-processing",
    label: "Water processing",
    description:
      "A Plant that melts water ice and purifies it into water for the Mission Director.",
    category: "life-support",
    starting: true,
    scienceCost: 0,
    prerequisiteDesignIds: [],
  },
  {
    id: "water-electrolysis",
    label: "Water electrolysis",
    description:
      "A Plant that melts water ice and splits the water into oxygen with power from the base, far faster than Regolith gives it up.",
    category: "life-support",
    starting: false,
    scienceCost: 60,
    prerequisiteDesignIds: ["water-processing"],
  },
  // Costs what it did as Launch items, and needs what it did: see the storage
  // tanks in docs/balancing.md.
  {
    id: "bulk-supply-tanks",
    label: "Bulk supply tanks",
    description:
      "A water tank and an insulated oxygen sphere with a cooler, shipped empty and cabled to the base, which hold far more than its own tanks and stop what they hold from freezing or boiling off through the Night, built on what Water electrolysis taught about storing oxygen.",
    category: "life-support",
    starting: false,
    scienceCost: 180,
    prerequisiteDesignIds: ["life-support-resupply", "water-electrolysis"],
  },
  // The last of what ties the base to Expeditions, and the dearest Design there
  // is: what it brings is a convenience a base can get by without.
  {
    id: "cold-trap-mining",
    label: "Cold-trap mining",
    description:
      "A heated line out to the shadowed crater, which brings water ice in all through the Daylight, so that a Robot no longer has to go off the map for it.",
    category: "life-support",
    starting: false,
    scienceCost: 1050,
    prerequisiteDesignIds: ["water-electrolysis", "parts-machining"],
  },
  // Act 3's way to spend water for Science. Past Cold-trap mining, as it wants more
  // ice than a base has any other reason to find. It costs what a Greenhouse earns
  // in about two Lunations, as a telescope's Design does, and its own Research Task
  // pays most of that: see the Greenhouse in docs/balancing.md.
  {
    id: "lunar-greenhouses",
    label: "Lunar greenhouses",
    description:
      "A lit dome of growing racks that drinks the base's water and draws its power day and night, and earns Science with every round of growing it completes.",
    category: "life-support",
    starting: false,
    scienceCost: 200,
    prerequisiteDesignIds: ["cold-trap-mining"],
  },
  // The Greenhouse chain, for Science to buy once Act 4's Designs are all had. Past the
  // Optics grinding line, whose mirrors its light pipes are figured on, so that no date
  // before it can move: the guide unlocks the cheapest Design it can, and at this
  // price it would otherwise come before Large propellant production.
  {
    id: "growing-halls",
    label: "Growing halls",
    description:
      "A long pressure vault of growing racks lit by light pipes, dearer than any number of domes and drinking twice what one does, that earns more Science for its water, on a round too long to get through a Night short of water.",
    category: "life-support",
    starting: false,
    scienceCost: 800,
    prerequisiteDesignIds: ["lunar-greenhouses", "optics-grinding-line"],
  },
  {
    id: "regolith-extraction",
    label: "Regolith extraction",
    description: "A Plant that turns Regolith into oxygen, metals and silicon.",
    category: "industry",
    starting: true,
    scienceCost: 0,
    prerequisiteDesignIds: [],
  },
  {
    id: "vacuum-fabrication",
    label: "Vacuum fabrication",
    description:
      "A Plant that grows silicon crystals in the Moon's vacuum and saws them into wafers.",
    category: "industry",
    starting: true,
    scienceCost: 0,
    prerequisiteDesignIds: [],
  },
  {
    id: "circuit-board-fabrication",
    label: "Circuit board fabrication",
    description: "A Plant that etches wafers and metals into circuit boards.",
    category: "industry",
    starting: true,
    scienceCost: 0,
    prerequisiteDesignIds: [],
  },
  {
    id: "molten-regolith-electrolysis",
    label: "Molten regolith electrolysis",
    description:
      "A larger extraction plant that melts Regolith through and splits it by electrolysis, making more oxygen, metals and silicon for each kW.",
    category: "industry",
    starting: false,
    scienceCost: 120,
    prerequisiteDesignIds: ["regolith-extraction"],
  },
  {
    id: "integrated-fabrication",
    label: "Integrated fabrication",
    description:
      "A single Plant that grows wafers and turns them straight into circuit boards, fed with the silicon a large extraction plant makes.",
    category: "industry",
    starting: false,
    scienceCost: 340,
    prerequisiteDesignIds: [
      "molten-regolith-electrolysis",
      "circuit-board-fabrication",
    ],
  },
  // Act 3's Mechanic and Act 4's Export. Each is dear enough to come after what
  // the Act before needs, and is paid for by the Act's own Research Tasks.
  {
    id: "propellant-production",
    label: "Propellant production",
    description:
      "A Plant that makes liquid oxygen from Regolith, for the Lander to burn and carry more, or to sell, and a cooled tank to hold more of it than the Plant can. Opens Orbital refuelling on the Exports tab. With Parts machining, unlocks the mass driver.",
    category: "industry",
    starting: false,
    scienceCost: 500,
    prerequisiteDesignIds: ["molten-regolith-electrolysis", "cold-trap-mining"],
  },
  {
    id: "large-propellant-production",
    label: "Large propellant production",
    description:
      "A bigger propellant plant, for a base that means to fill a tripled Return Mass on every trip.",
    category: "industry",
    starting: false,
    scienceCost: 1200,
    prerequisiteDesignIds: ["propellant-production"],
  },
  // What lets a base keep a large propellant plant fed: the excavator alone digs
  // about what one uses, and only in Daylight. Cheap, so that it comes with Large
  // propellant production and moves no other Design's date: the Science to spare
  // when the Optics grinding line is unlocked covers it.
  {
    id: "continuous-excavation",
    label: "Continuous excavation",
    description:
      "A bucket-wheel digger that digs Regolith by itself, at Night too while it has power, and a bin to hold more Regolith than the heap.",
    category: "industry",
    starting: false,
    scienceCost: 30,
    prerequisiteDesignIds: ["large-propellant-production"],
  },
  {
    id: "precision-optics",
    label: "Precision optics",
    description:
      "A works that figures optical parts in hard vacuum, the most valuable Export the base can make.",
    category: "industry",
    starting: false,
    scienceCost: 1800,
    prerequisiteDesignIds: ["large-propellant-production"],
  },
  {
    id: "optics-grinding-line",
    label: "Optics grinding line",
    description:
      "A longer line that makes precision optics two and a half times as fast.",
    category: "industry",
    starting: false,
    scienceCost: 3100,
    prerequisiteDesignIds: ["precision-optics"],
  },
  // Act 2's Mechanic: the Workshop, so that a growing base can stop spending
  // Payload Mass on spare Components. Casting metal parts follows on from
  // melting Regolith, so it is past Molten regolith electrolysis, in the
  // second rank, at the low end of what that rank costs, as a base that has
  // come this far already feels the pull of spares on every Launch.
  {
    id: "parts-machining",
    label: "Parts machining",
    description:
      "Casting and machining worn parts back into spare Components at the base, from metals the base makes, so that they no longer need a Launch.",
    category: "industry",
    starting: false,
    scienceCost: 150,
    prerequisiteDesignIds: ["molten-regolith-electrolysis"],
  },
  {
    id: "array-fabrication",
    label: "Array fabrication",
    description:
      "Make ordinary solar panels and array masts on the Moon from silicon and metals. Use these parts in Major undertakings. Later, the Spacecraft works can turn your local panels into spacecraft assemblies to sell on Earth. Local parts also save Launches when you build solar arrays.",
    category: "industry",
    starting: false,
    scienceCost: 500,
    prerequisiteDesignIds: ["parts-machining", "vacuum-fabrication"],
  },
  // An Industry Design, as the Plants' are: a Structure that, once
  // commissioned, makes something by itself, here Science from the
  // Night sky. In the first rank, needing only battery banks to carry it
  // through the Night, and leading to nothing else: it adds Science, and
  // the base needs it for nothing.
  {
    id: "optical-telescopes",
    label: "Optical telescopes",
    description:
      "A telescope that observes the sky at Night for the base's standing observing programme, earning a little Science with every round it completes.",
    category: "industry",
    starting: false,
    scienceCost: 60,
    prerequisiteDesignIds: ["battery-banks"],
  },
  // Act 4's way to shorten its long Research Tasks by building and supplying, rather
  // than waiting (ADR-0009). Past Precision optics, so that it comes as the longest
  // of them start. Its price is in Funding, power, water and oxygen rather than
  // Science: 20 is less than the 23 that research alone has to spare when the
  // Optics grinding line is unlocked, so that it moves no Design's date for a player
  // who unlocks it and never builds one. No Research Task pays for it, as research
  // already fills the Campaign to Earth Day 3,000.
  {
    id: "automated-experiments",
    label: "Automated experiments",
    description:
      "An automated experiments lab: a pressure module of experiment racks tended by robotic arms, which makes the Research Task running advance faster while it has its power, water and oxygen, adding the same again for each lab.",
    category: "industry",
    starting: false,
    scienceCost: 20,
    prerequisiteDesignIds: ["precision-optics"],
  },
  // Act 4's second way to earn Science by building and supplying (ADR-0009): an
  // infrared telescope, past Optical telescopes and Precision optics, whose mirror
  // the optics works could figure. Like Automated experiments, its price is in
  // Funding, power and propellant rather than Science: research alone has only 23
  // to spare when the Optics grinding line is unlocked, Automated experiments
  // takes 20 and Radio astronomy 1, so that it moves no Design's date for a player
  // who unlocks it and never builds one. No Research Task pays for it, as research
  // already fills the Campaign to Earth Day 3,000.
  {
    id: "infrared-astronomy",
    label: "Infrared astronomy",
    description:
      "An infrared telescope: a 2 m segmented mirror whose camera is cooled by boiling off the base's propellant. It observes at Night for a survey of its own, paying several times the Night-sky survey, but only far from any light, at the end of a long cable.",
    category: "industry",
    starting: false,
    scienceCost: 2,
    prerequisiteDesignIds: ["optical-telescopes", "precision-optics"],
  },
  {
    id: "water-recovery",
    label: "Water recovery",
    description:
      "Build a water recovery plant under Life Support. With 2 kW it returns 2.8 kg from each 4 kg batch of domestic wastewater in an hour. Optics coolant cannot be recovered.",
    category: "life-support",
    starting: false,
    scienceCost: 10,
    prerequisiteDesignIds: ["crew-habitats"],
    requiresProjectId: "water-recovery",
  },
  {
    id: "oxygen-recovery",
    label: "Carbon dioxide processing",
    description:
      "Build a carbon dioxide processor under Life Support with two oxygen separators. At 3 kW each powered hour returns 0.6 kg of breathable oxygen from 1 kg of oxygen equivalent in Crew breath.",
    category: "life-support",
    starting: false,
    scienceCost: 10,
    prerequisiteDesignIds: ["crew-habitats"],
    requiresProjectId: "oxygen-recovery",
  },
  {
    id: "efficient-labs",
    label: "Insulated laboratories",
    description:
      "Sample analysis measures local mineral content for insulating panels. Build a new insulated laboratory under Science for 0.5 kW day and night. Existing laboratories keep their original draw.",
    category: "industry",
    starting: false,
    scienceCost: 10,
    prerequisiteDesignIds: ["crew-habitats"],
    requiresProjectId: "sample-analysis",
  },
  // Act 4's third (ADR-0009): a radio telescope array, past Optical telescopes and
  // Precision optics as the infrared telescope is. Its price is in Components,
  // cable and the Robot's time rather than Science: 1 is the least a Design may
  // cost, and research alone has nothing left to spare when the Optics grinding
  // line is unlocked once the other two have theirs, so that it moves no Design's
  // date for a player who unlocks it and never builds one. No Research Task pays
  // for it, as research already fills the Campaign to Earth Day 3,000.
  {
    id: "radio-astronomy",
    label: "Radio astronomy",
    description:
      "A radio telescope array: a field of antenna tiles whose signals a correlator combines. It works through Daylight and Night alike for a survey of its own, for a steady draw of power, but only far from any Plant, whose machinery drowns the sky's faint signals, at the end of a long cable.",
    category: "industry",
    starting: false,
    scienceCost: 1,
    prerequisiteDesignIds: ["optical-telescopes", "precision-optics"],
  },
  {
    id: "landing-pads",
    label: "Landing pads",
    description:
      "A paved pad with a beacon, where the Lander lands without blasting Plume Ejecta over the base.",
    category: "mobility",
    starting: true,
    scienceCost: 0,
    prerequisiteDesignIds: [],
  },
  // Only for tidiness, so it is there from the start.
  {
    id: "parking-areas",
    label: "Parking areas",
    description:
      "Graded, marked ground with bays, each with a power socket, where the Robot parks idle Machines and the Rover together, out of the way, to keep warm through the Night.",
    category: "mobility",
    starting: true,
    scienceCost: 0,
    prerequisiteDesignIds: [],
  },
  // Cheap, and needing nothing first, so that the first few Research
  // Tasks pay for a second Robot to share the work.
  {
    id: "robots",
    label: "Robots",
    description:
      "More of the humanoid Robots that carry out the Work Orders, shipped from Earth to share the work.",
    category: "mobility",
    starting: false,
    scienceCost: 20,
    prerequisiteDesignIds: [],
  },
  // Planned as a Rover with a cabin; more Rovers came later, as Rovers
  // (#355), so this Mobility Design lights a landing pad instead.
  {
    id: "survey-expeditions",
    label: "Survey Expeditions",
    description:
      "Instruments for the Rover, so that an Expedition can study a distant site for Science rather than bring anything back.",
    category: "mobility",
    starting: false,
    scienceCost: 40,
    prerequisiteDesignIds: [],
  },
  {
    id: "prospecting-expeditions",
    label: "Prospecting Expeditions",
    description:
      "Assay tools for the Rover, so that an Expedition can bring back metals or silicon from a richer site than the base's own Regolith.",
    category: "mobility",
    starting: false,
    // Cheap, and past only Robots, so that it can be had before the second
    // Launch brings the first extraction plant: it bridges the base to its
    // Plants rather than coming once they already make metals and silicon
    // (#249). Past Robots because an Expedition takes a Robot away for six
    // Earth Days, so it comes with the Design that lets a base ship a second.
    // That Robot comes by Launch, on the second at the soonest, so sending
    // one before it lands leaves the base without a Robot for those days: the
    // player's trade-off.
    scienceCost: 30,
    prerequisiteDesignIds: ["robots"],
  },
  {
    id: "sample-return",
    label: "Sample return",
    description:
      "Sealed sample containers for the Rover, so that an Expedition can bring back samples to sell to scientists on Earth.",
    category: "mobility",
    starting: false,
    // Cheap, and past Survey Expeditions, so that it is in reach by Act 2, when
    // Funding is what holds the base back. The Sample container seal trial pays
    // its 40 back, as Science is full (#354).
    scienceCost: 40,
    prerequisiteDesignIds: ["survey-expeditions"],
  },
  {
    id: "rovers",
    label: "Rovers",
    description:
      "Ship a second Rover from Earth. With two Robots, you can run two Expeditions at once.",
    category: "mobility",
    starting: false,
    // Past both Designs that give a Rover something more to go for, so that
    // there is more than one reason to buy a second. The Rover fleet trial
    // pays its 60 back, as Science is full (#355).
    scienceCost: 60,
    prerequisiteDesignIds: ["survey-expeditions", "prospecting-expeditions"],
  },
  {
    id: "landing-pad-lights",
    label: "Landing pad lights",
    description:
      "Lights round a landing pad's edge, which switch on by themselves at Night, so that the Lander can be seen landing and unloading.",
    category: "mobility",
    starting: false,
    scienceCost: 220,
    prerequisiteDesignIds: ["landing-pads", "tall-light-masts"],
  },
];
