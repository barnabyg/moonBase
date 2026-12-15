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
  shiftMinutes: 480,
  engineeringBonus: 0.2,
  seats: 4,
  inboundKilograms: 150,
  starterDays: 30,
  reserveDays: 14,
  oxygen: 0.84,
  water: 3.5,
  recruitmentMillionDollars: 20,
  payMillionDollarsPerLunation: 1,
  specialisms,
  starter: specialisms.slice(0, 4),
} as const;
