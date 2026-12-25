import { expect, it } from "vitest";
import { catalogue } from "../src/catalogue";
import { describeScienceReach, nextDesigns } from "../src/ui/describe";

const starting = catalogue.designs
  .filter((design) => design.starting)
  .map((design) => design.id);
const next = nextDesigns({
  unlockedDesignIds: [...starting, "prefabricated-solar-arrays"],
});

it("offers two alternatives when the balance plus the reward can pay for just one", () => {
  expect(describeScienceReach(next, 15, 5)).toBe(
    "With 20 Science you could afford Dust-sealed solar arrays or Robots.",
  );
});

it("omits hints below the threshold and for Designs already affordable", () => {
  expect(describeScienceReach(next, 14, 5)).toBeUndefined();
  expect(describeScienceReach(next, 20, 5)).toBe(
    "With 25 Science you could afford Large battery banks.",
  );
  expect(describeScienceReach([], 20, 5)).toBeUndefined();
});
