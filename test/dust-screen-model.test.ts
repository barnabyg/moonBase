import { expect, it } from "vitest";
import { models } from "./model-fixture";

it("adds the same electrodes as a factory screen to the existing model only once", () => {
  const model = models.createStructureModel(
    "dust-sealed-thin-film-solar-array",
  );
  const factory = models.createStructureModel(
    "dust-screened-thin-film-solar-array",
  );
  const count = (m: typeof model) =>
    m.group.getObjectsByProperty("type", "Mesh").length;
  expect(count(model)).toBeLessThan(count(factory));
  model.fitDustScreen?.();
  expect(count(model)).toBe(count(factory));
  model.fitDustScreen?.();
  expect(count(model)).toBe(count(factory));
});
