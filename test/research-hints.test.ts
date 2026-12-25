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

it("shows the remaining gap to either choice and omits affordable Designs", () => {
  expect(describeScienceReach(next, 10, 5)).toBe(
    "With 15 Science you'd still need 5 more for Dust-sealed solar arrays or Robots.",
  );
  expect(describeScienceReach(next, 20, 5)).not.toContain("Robots");
  expect(describeScienceReach([], 20, 5)).toBeUndefined();
});
