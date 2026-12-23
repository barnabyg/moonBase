import { expect, it } from "vitest";
import { play, shell, vault } from "./mid-game";

it.each([
  [3, "ignored", [], 1490.8, 450],
  [3, shell, [3600], 962.8, 450],
  [4, shell, [4260], 10262.8, 1500],
  [4, vault, [5700], 10212.8, 1500],
] as const)(
  "Act %i after 30 Earth Days with %s",
  (act, route, receipts, metals, propellant) => {
    expect(play(act, route)).toEqual({
      funding: 0,
      science: 0,
      receipts,
      metals,
      propellant,
    });
  },
);
