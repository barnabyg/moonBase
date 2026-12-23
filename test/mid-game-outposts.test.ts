import { expect, it } from "vitest";
import { play, station, crater, heritage } from "./mid-game";

it.each([
  [station, 0, 180, 7140.4, 1401],
  [heritage, 100, 0, 8975.6, 1500],
  [crater, 75, 60, 8055, 1500],
] as const)(
  "Act 4 after 30 Earth Days with %s",
  (route, funding, science, metals, propellant) => {
    expect(play(4, route)).toEqual({
      funding,
      science,
      receipts: [9005, 19039, 29108],
      metals,
      propellant,
    });
  },
);
