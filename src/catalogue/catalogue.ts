import { crew } from "./crew";
import {
  map,
  lander,
  stockpile,
  landingSite,
  gameSpeeds,
  lunation,
} from "./site";
import { robot, machineTypes, rover, expeditions } from "./workers";
import {
  bulkResources,
  bulkResourceWarningEarthDaysLeft,
  exports,
  digging,
  componentTypes,
  startingStock,
  lifeSupportStocks,
  selfSufficiency,
} from "./resources";
import { structureTypes, structureListGroups } from "./structures";
import { programmeGrantMillionDollars, launch } from "./launch";
import {
  researchQueueLimit,
  researchTasks,
  observingProgramme,
  designCategories,
  designs,
} from "./research";
import {
  habitatPowerWarningHoursLeft,
  nightReserveHours,
  daylightChargeMarginHours,
  radiation,
  solarParticleEvents,
  plumeEjecta,
  maintenance,
  structurePerformance,
  dustCoating,
  machinePerformance,
  cold,
  micrometeorites,
  spareComponentWarningEarthDaysLeft,
} from "./hazards";
import { acts, milestones } from "./milestones";
import type { Catalogue } from "./types";

/**
 * The whole data catalogue, put together from its domains' files in this
 * directory, with its types in `types.ts`.
 */
export const catalogue: Catalogue = {
  version: 142,
  orbitalRefuelling: {
    designId: "propellant-production",
    kilograms: 1000,
    paymentMillionDollars: 300,
    intervalDays: 20,
    durationDays: 5,
  },
  crew,
  food: {
    perResidentDayKilograms: 0.8,
    perVaultKilograms: 600,
    cropDays: 9,
    recovery: {
      wasteFraction: 0.25,
      wasteCapacityKg: 20,
      batchKg: 5,
      batchMinutes: 360,
      packLimit: 12,
    },
    hallMultiplier: 3,
    yields: { staple: 32, fresh: 24, experimental: 12 },
    perStoreKilograms: 300,
  },
  crewVault: { berths: 24, standbyKilowatts: 1, perBerthKilowatts: 0.25 },
  map,
  lander,
  stockpile,
  landingSite,
  gameSpeeds,
  lunation,
  robot,
  machineTypes,
  rover,
  expeditions,
  bulkResources,
  exports,
  digging,
  componentTypes,
  structureTypes,
  structureListGroups,
  startingStock,
  lifeSupportStocks,
  selfSufficiency,
  habitatPowerWarningHoursLeft,
  nightReserveHours,
  daylightChargeMarginHours,
  radiation,
  solarParticleEvents,
  programmeGrantMillionDollars,
  launch,
  researchQueueLimit,
  researchTasks,
  observingProgramme,
  designCategories,
  designs,
  plumeEjecta,
  maintenance,
  structurePerformance,
  dustCoating,
  machinePerformance,
  cold,
  micrometeorites,
  spareComponentWarningEarthDaysLeft,
  bulkResourceWarningEarthDaysLeft,
  acts,
  milestones,
};
