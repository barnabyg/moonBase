import { expect, it } from "vitest";
import { play } from "./mid-game";

it.each([
  ["ignored", 0, [], 10790.8],
  ["tanker", 300, [], 10737.4],
  ["driver", 200, [2880], 5790.8],
] as const)(
  "Act 4 after 30 Earth Days with %s",
  (route, funding, receipts, metals) => {
    expect(play(4, route)).toEqual({
      funding,
      science: 0,
      receipts,
      metals,
      propellant: 1500,
    });
  },
);

// A tanker pays immediately. Elapsed minutes below are for work finished on advance.
it.each(["large advances", "hourly with reload"] as const)(
  "combining all four activities, %s",
  (replay) => {
    expect(play(4, "combined", replay)).toEqual({
      funding: 500,
      science: 180,
      receipts: [2880, 4260, 5700, 9005, 19039, 29108],
      metals: 1045.8,
      propellant: 420,
    });
  },
);
