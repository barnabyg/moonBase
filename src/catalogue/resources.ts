import { solarArrayComponentTypes } from "./solar-arrays";
import type { Catalogue } from "./types";

// What the base keeps and uses up: bulk resources, Exports, Components, its
// starting stock, and what the Mission Director needs to stay alive.

export const assembly = {
  resourceId: "assemblies",
  kilograms: 60,
  host: "array-works",
};

export const bulkResources: Catalogue["bulkResources"] = [
  { id: "regolith", label: "Regolith" },
  { id: "metals", label: "Metals" },
  { id: "silicon", label: "Silicon" },
  { id: "wafers", label: "Wafers" },
  { id: "circuit-boards", label: "Circuit boards" },
  { id: "water-ice", label: "Water ice" },
  { id: "propellant", label: "Propellant" },
  { id: "precision-optics", label: "Precision optics" },
  { id: "samples", label: "Samples" },
  { id: assembly.resourceId, label: "Spacecraft assemblies" },
  { id: "wastewater", label: "Domestic wastewater" },
  { id: "respiration", label: "Exhaled CO₂ (oxygen equivalent)" },
];

// About as long as an Expedition takes to bring more water ice. Regolith
// never shows it while the excavator is free, as digging starts well before.
export const bulkResourceWarningEarthDaysLeft: Catalogue["bulkResourceWarningEarthDaysLeft"] = 3;

// A full Return Mass of wafers sells for $150M, the Launch fee. A vacuum
// fabrication plant, running through the Daylight, makes about that much
// in a Lunation, so it earns back its $65M of Components, the $11M second
// solar array it needs and the Launch that brought them in a Lunation or
// two. But wafers alone pay for a Launch's flight and nothing it brings:
// circuit boards are worth more for their mass.
//
// A full Return Mass of circuit boards sells for $300M, twice what one of
// wafers does: the Launch fee and as much again in what it brings. A
// circuit board plant makes 0.5 kg of them an hour, worth $1.5M, from
// 0.34 kg of wafers that would sell for about $0.5M, so the wafers earn
// nearly three times as much made into circuit boards, for the power and
// time it takes. What limits them is that Plant's rate: 240 kg in a Daylight,
// against the 295 kg three round trips can carry away in a Lunation.
//
// Metals sell for a third of that by the kilogram, so that a full Return Mass,
// at $100M, doesn't pay the Launch fee, and they only fill what the circuit
// boards leave of it. An extraction plant makes 288 kg in a Daylight, with
// metals to spare in any Plant that has the Regolith, so what limits them is
// the Return Mass, a limit no Plant can lift until Act 3. Any dearer and an
// extraction plant alone would earn more than a vacuum fabrication plant does,
// and Act 1 would have no reason to make wafers. The Workshop wants the same
// metals, at 3.6 kg a spare Component.
//
// Propellant is liquid oxygen, sold for what it saves lifting oxygen from Earth.
// It is dearer than metals, so that it takes their place in what circuit boards
// leave of the Return Mass, and it is the same stock the Lander burns to carry
// more: at $1.20M a kilogram, 2 kg burned must carry more than $2.40M of Exports.
export const exports: Catalogue["exports"] = [
  { resourceId: "wafers", priceMillionDollarsPerKilogram: 1.5 },
  { resourceId: "circuit-boards", priceMillionDollarsPerKilogram: 3 },
  { resourceId: "metals", priceMillionDollarsPerKilogram: 1 },
  { resourceId: "propellant", priceMillionDollarsPerKilogram: 1.2 },
  // Twice a circuit board by the kilogram, so that a base with a raised Return
  // Mass has a reason to fill it: a Plant, not the Lander, is the limit. At three
  // times, the long game ended with $118,875M, far past anything it could buy.
  { resourceId: "precision-optics", priceMillionDollarsPerKilogram: 6 },
  // Samples are what sample return brings back, 40 kg at a time, and no Plant
  // makes or uses them. The first are worth the most to those who study them,
  // so the price falls with the kilograms sold: the first 40 kg sell for $50M, a
  // third of the Launch fee, and from 120 kg on 40 kg sell for $20M, below the
  // $30M of Prospecting's metals. Sent without a pause, a Lunation brings about
  // 150 kg, which at the floor sells for about $74M, half a Launch fee, so
  // sample return can't pay for the Launches that carry its samples away. By
  // the kilogram they sell for less than wafers, circuit boards and precision
  // optics, so they fill what those leave of the Return Mass, as metals do.
  {
    resourceId: "samples",
    priceMillionDollarsPerKilogram: 1.25,
    priceFalls: {
      everyKilograms: 40,
      thenMillionDollarsPerKilogram: [1, 0.75, 0.5],
    },
  },
  { resourceId: assembly.resourceId, priceMillionDollarsPerKilogram: 2 },
];

// Digging from one level to the other is about a day's work, wearing the
// excavator down by some 8 percentage points, and an extraction plant
// takes some ten days of Daylight to use that much. Filling the stock
// from empty takes about two.
//
// The excavator is parked through the Night, some 9.5 Earth Days, while
// Plants with stored power to spare go on drawing the stock down, so it is
// topped up first. From just above the refill level that is some 20 hours'
// digging at full Condition; 30 hours leaves time for the drive there and a
// worn excavator. Topping up only when an hour's digging or more short of
// full keeps a Plant from having the Robot out for every few kilograms.
export const digging: Catalogue["digging"] = {
  machineTypeId: "excavator",
  resourceId: "regolith",
  refillBelowKilograms: 1000,
  fullKilograms: 2000,
  kilogramsPerWorkingHour: 50,
  topUpHoursBeforeParking: 30,
  topUpBelowKilograms: 1950,
};

export const componentTypes: Catalogue["componentTypes"] = [
  { id: "solar-panel", label: "Solar panel" },
  { id: "array-mast", label: "Array mast" },
  { id: "battery-module", label: "Battery module" },
  { id: "battery-cabinet", label: "Battery cabinet" },
  { id: "mast-pole", label: "Mast pole" },
  { id: "light-head", label: "Light head" },
  { id: "habitat-core", label: "Habitat core" },
  { id: "habitat-envelope", label: "Habitat envelope" },
  { id: "airlock", label: "Airlock" },
  { id: "pad-panel", label: "Pad panel" },
  { id: "pad-beacon", label: "Pad beacon" },
  { id: "spare-component", label: "Spare Component" },
  { id: "extraction-reactor", label: "Extraction reactor" },
  { id: "oxygen-separator", label: "Oxygen separator" },
  { id: "ice-melter", label: "Ice melter" },
  { id: "water-purifier", label: "Water purifier" },
  { id: "crystal-furnace", label: "Crystal furnace" },
  { id: "wafer-saw", label: "Wafer saw" },
  { id: "circuit-etcher", label: "Circuit etcher" },
  { id: "reflow-oven", label: "Reflow oven" },
  { id: "large-battery-module", label: "Large battery module" },
  { id: "large-battery-cabinet", label: "Large battery cabinet" },
  { id: "sealed-array-mast", label: "Sealed array mast" },
  { id: "screened-solar-panel", label: "Screened solar panel" },
  { id: "whipple-cabinet", label: "Whipple-shielded cabinet" },
  { id: "large-whipple-cabinet", label: "Large Whipple-shielded cabinet" },
  { id: "armoured-habitat-envelope", label: "Armoured habitat envelope" },
  { id: "thin-film-solar-panel", label: "Thin-film solar panel" },
  { id: "tall-mast-pole", label: "Tall mast pole" },
  { id: "prefabricated-array-pack", label: "Prefabricated array pack" },
  { id: "electrolyser-stack", label: "Electrolyser stack" },
  { id: "molten-regolith-cell", label: "Molten regolith cell" },
  { id: "board-assembly-line", label: "Board assembly line" },
  { id: "machine-tool", label: "Machine tool" },
  { id: "casting-furnace", label: "Casting furnace" },
  // Labelled a pad light because the Glossary avoids "floodlight", but
  // saves from version 32 on name it by this id, so the id stays.
  { id: "landing-floodlight", label: "Pad light" },
  { id: "medical-kit", label: "Medical kit" },
  { id: "vault-section", label: "Vault section" },
  { id: "deep-life-support-core", label: "Deep life support core" },
  { id: "heliostat-panel", label: "Heliostat panel" },
  { id: "receiver-tower", label: "Receiver tower" },
  { id: "panel-line", label: "Panel line" },
  { id: "heat-store-core", label: "Heat store core" },
  { id: "thermal-exchanger", label: "Thermal exchanger" },
  { id: "cold-trap-head", label: "Cold-trap head" },
  { id: "ice-haul-line", label: "Ice haul line" },
  { id: "oxygen-liquefier", label: "Oxygen liquefier" },
  { id: "cryogenic-tank", label: "Cryogenic tank" },
  { id: "propellant-reactor", label: "Propellant reactor" },
  { id: "propellant-tank-shell", label: "Propellant tank shell" },
  { id: "bucket-wheel-head", label: "Bucket-wheel head" },
  { id: "regolith-conveyor", label: "Regolith conveyor" },
  { id: "regolith-bin-walls", label: "Regolith bin walls" },
  { id: "propellant-cooler", label: "Propellant cooler" },
  { id: "optical-grinder", label: "Optical grinder" },
  { id: "metrology-bench", label: "Metrology bench" },
  { id: "greenhouse-dome", label: "Greenhouse dome" },
  { id: "growing-rack", label: "Growing rack" },
  { id: "hall-vault-section", label: "Hall vault section" },
  { id: "light-pipe", label: "Light pipe" },
  { id: "cistern-cell", label: "Cistern cell" },
  { id: "water-wall-bladder", label: "Water-wall bladder" },
  { id: "water-tank-shell", label: "Water tank shell" },
  { id: "tank-heater", label: "Tank heater" },
  { id: "oxygen-sphere", label: "Oxygen sphere" },
  { id: "tank-cooler", label: "Tank cooler" },
  { id: "bay-socket", label: "Bay socket" },
  { id: "telescope-optics", label: "Telescope optics" },
  { id: "telescope-mount", label: "Telescope mount" },
  { id: "lab-module", label: "Lab module" },
  { id: "experiment-rack", label: "Experiment rack" },
  { id: "infrared-mirror-segment", label: "Infrared mirror segment" },
  { id: "infrared-camera", label: "Infrared camera" },
  { id: "heavy-telescope-mount", label: "Heavy telescope mount" },
  { id: "antenna-tile", label: "Antenna tile" },
  { id: "array-correlator", label: "Array correlator" },
  { id: "field-receiver", label: "Field receiver" },
  { id: "flag-kit", label: "Flag kit" },
  { id: "memorial-plaque", label: "Memorial plaque" },
  { id: "viewing-area-kit", label: "Viewing area kit" },
  ...solarArrayComponentTypes,
];

export const startingStock: Catalogue["startingStock"] = [
  { componentId: "solar-panel", count: 2 },
  { componentId: "array-mast", count: 1 },
  // Three battery banks, 600 kWh: enough to carry the Habitat, two solar
  // arrays, their own heaters and those of the Machines and the Rover,
  // about 480 kWh in all, through a Night, and two would not be. Nothing
  // that stores more can arrive in time for the Habitat's first Night:
  // the Milestones put the first Research Task, and so the Science for
  // Large battery banks, after the landing pad, whose Components need a
  // Launch, which can't leave until the Mission Director has moved in.
  { componentId: "battery-module", count: 9 },
  { componentId: "battery-cabinet", count: 3 },
  { componentId: "mast-pole", count: 4 },
  { componentId: "light-head", count: 4 },
  // The inflatable Habitat kit.
  { componentId: "habitat-core", count: 1 },
  { componentId: "habitat-envelope", count: 1 },
  { componentId: "airlock", count: 1 },
  // Enough to bring one Structure back from Broken.
  { componentId: "spare-component", count: 6 },
];

// Enough for about 30 Earth Days at a person's daily use; the oxygen runs
// out first.
// The reserve is a fortnight, as a water wall leaves: enough to outlast a Night
// and a Lander's round trip, and to come before the first warning, so that
// nothing warns of a Plant taking what is above it.
// The storage is the base's own, as the Mission Director starts aboard the
// Lander with stock already held. Water's holds a water wall's 300 kg and its
// 49 kg reserve, with room for the Plant to work; oxygen's about four months.
export const lifeSupportStocks: Catalogue["lifeSupportStocks"] = [
  {
    id: "oxygen",
    label: "Oxygen",
    startingKilograms: 25,
    usePerEarthDayKilograms: 0.84,
    warningEarthDaysLeft: [7, 3, 1],
    reserveEarthDays: 14,
    storageLimitKilograms: 100,
  },
  {
    id: "water",
    label: "Water",
    startingKilograms: 108,
    usePerEarthDayKilograms: 3.5,
    warningEarthDaysLeft: [7, 3, 1],
    reserveEarthDays: 14,
    storageLimitKilograms: 400,
  },
];

// A whole Lunation, so that a Night when the Plants stand idle, or the
// time between Expeditions, doesn't take self-sufficiency away.
export const selfSufficiency: Catalogue["selfSufficiency"] = {
  windowLunations: 1,
  recordHours: 6,
};
