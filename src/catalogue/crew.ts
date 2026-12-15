export const specialisms = [
  "scientist",
  "engineer",
  "botanist",
  "technician",
  "geologist",
  "medic",
] as const;
export type Specialism = (typeof specialisms)[number];

export const crew = {
  respirationCapacityKilograms: 50,
  wastewaterCapacityKilograms: 200,
  shiftMinutes: 480,
  diagnosisMinutes: 10,
  medicalRemovalFraction: 0.9,
  experiencePercentPerShift: 1,
  maxExperiencePercent: 20,
  laboratoryCapacity: 3,
  projects: [
    {
      id: "sample-analysis",
      label: "Sample analysis",
      question: "What is in the local Regolith?",
      result: "Local mineral profile",
      personDays: 1,
      regolithKilograms: 1,
      science: 10,
      repeatable: false,
      grantMillionDollars: 0,
    },
    {
      id: "thermal-study",
      label: "Thermal study",
      question: "How quickly does a fresh sample lose heat?",
      result: "Cooling measurements",
      personDays: 1,
      regolithKilograms: 2,
      science: 5,
      repeatable: true,
      grantMillionDollars: 1,
    },
    {
      id: "water-recovery",
      label: "Water recovery",
      question: "How much domestic wastewater can we reuse?",
      result: "70% recovery from domestic wastewater",
      personDays: 30,
      wastewaterKilograms: 1,
      science: 10,
      repeatable: false,
      grantMillionDollars: 0,
    },
    {
      id: "advanced-purification",
      label: "Advanced purification",
      question: "Can a second filter reduce water losses?",
      result: "Upgrade individual recovery plants for 90% recovery",
      personDays: 10,
      evidenceKilograms: 1,
      scienceCost: 10,
      science: 0,
      repeatable: false,
      grantMillionDollars: 0,
    },
    {
      id: "oxygen-recovery",
      label: "Carbon dioxide processing",
      question: "How much oxygen can we recover from exhaled gas?",
      result: "Recover 60% of the oxygen equivalent in exhaled gas",
      personDays: 10,
      respirationKilograms: 1,
      science: 10,
      repeatable: false,
      grantMillionDollars: 0,
    },
  ],
  purifiedKilograms: 3.6,
  engineeringBonus: 0.2,
  arrivalResidents: 12,
  teamsResidents: 48,
  nightResidents: 24,
  dawnReserve: 0.2,
  coverage: { food: 1, water: 0.8, oxygen: 0.5 },
  seats: 4,
  halfRationWorkFactor: 0.75,
  care: {
    bedsPerMedic: 2,
    medicsPerInfirmary: 1,
    residentsPerBed: 12,
    coverResidents: 48,
    injuryChancePerHour: 0.005,
    emergencyAirMinutes: 60,
    vaultRecoveryMinutes: 24 * 60,
    treatmentSpeed: 6,
    kitsPerAdmission: 1,
  },
  survivalMinutes: {
    backup: 24 * 60,
    air: 6 * 60,
    waterIncapacity: 24 * 60,
    waterDeath: 3 * 24 * 60,
    foodIncapacity: 5 * 24 * 60,
    foodDeath: 15 * 24 * 60,
  },
  inboundKilograms: 150,
  returnKilograms: 100,
  starterDays: 30,
  reserveDays: 14,
  oxygen: 0.84,
  water: 3.5,
  recruitmentMillionDollars: 20,
  payMillionDollarsPerLunation: 1,
  specialisms,
  starter: specialisms.slice(0, 4),
} as const;

export function projectComplete(
  spec: (typeof crew.projects)[number],
  project: { readonly id: string; readonly workedMinutes: number } | undefined,
) {
  return (
    project?.id === spec.id &&
    project.workedMinutes >= spec.personDays * crew.shiftMinutes
  );
}

export function isStaffedLab(id: string) {
  return id === "staffed-lab" || id === "efficient-lab";
}
