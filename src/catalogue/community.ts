import type { Specialism } from "./crew";

export const facilities = [
  { id: "dining-hall", label: "Dining hall", specialism: "botanist" },
  { id: "recreation-room", label: "Recreation room", specialism: "engineer" },
  {
    id: "communications-room",
    label: "Communications room",
    specialism: "engineer",
  },
  { id: "exercise-room", label: "Exercise room", specialism: "medic" },
] as const satisfies readonly {
  id: string;
  label: string;
  specialism: Specialism;
}[];
export const seats = 48;
export const benefit = 5;
const byId = new Map<string, (typeof facilities)[number]>(
  facilities.map((f) => [f.id, f]),
);
export function facility(id: string) {
  return byId.get(id);
}
