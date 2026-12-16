import type { Specialism } from "./crew";
import type { ComponentCount } from "./types";
import { assembly } from "./resources";
export const gardenPacks = 2;
export const panel = { componentId: "solar-panel", count: 1 };
const spare = { componentId: "spare-component", count: 1 };
const workMinutes = 240;

export const spacecraftWorks: Definition = {
  kilowatts: 4,
  workMinutes,
  kind: "works",
  host: assembly.host,
  label: "Spacecraft works",
  specialism: "engineer",
  details: `Run Solar panels (4 kW). One local solar panel + ${workMinutes / 60} engineer-hours → ${assembly.kilograms} kg assembly. Load in Launch manifest → Exports. Each delivery to Earth earns $120M.`,
  stages: [
    [{ componentId: "array-mast", count: 1 }, spare],
    [panel, spare],
    [{ componentId: "spare-component", count: 2 }],
    [panel, spare],
  ],
};

export type Kind = "observatory" | "works" | "garden";
export interface Definition {
  kilowatts?: number;
  workMinutes: number;
  kind: Kind;
  host: string;
  label: string;
  specialism: Specialism;
  details: string;
  stages: [
    ComponentCount[],
    ComponentCount[],
    ComponentCount[],
    ComponentCount[],
  ];
}
const surveyMinutes = 240;
export const observatory: Definition = {
  workMinutes: surveyMinutes,
  kind: "observatory",
  host: "radio-telescope-array",
  label: "Radio observatory",
  specialism: "scientist",
  details: `Keep the array and all antenna fields clear of active Plants within 120 m. Each ${surveyMinutes} scientist-minutes completes a survey round.`,
  stages: [
    [{ componentId: "array-mast", count: 4 }],
    [{ componentId: "antenna-tile", count: 16 }],
    [{ componentId: "array-correlator", count: 1 }],
    [{ componentId: "solar-panel", count: 4 }],
  ],
};
export const definitions: Definition[] = [
  observatory,
  spacecraftWorks,
  {
    workMinutes: 0,
    kind: "garden",
    host: "growing-hall",
    label: "Pressurised garden",
    specialism: "botanist",
    details: `Cover Night at 3.5 kW, daylight at 1 kW and 2 kg water/h. Fit a cultivation kit. Keep an occupied Crew vault powered with oxygen. Sow with ${gardenPacks} nutrient packs for double food in 9 days.`,
    stages: [
      [{ componentId: "hall-vault-section", count: 4 }],
      [{ componentId: "light-pipe", count: 6 }],
      [{ componentId: "airlock", count: 1 }],
      [{ componentId: "solar-panel", count: 4 }],
    ],
  },
];
