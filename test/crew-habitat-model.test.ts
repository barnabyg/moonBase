import { describe, expect, it } from "vitest";
import { catalogue } from "../src/catalogue";
import { boundsOf, models } from "./model-fixture";

const crewHabitat = catalogue.structureTypes.find(
  ({ id }) => id === "crew-habitat",
);
if (crewHabitat === undefined) {
  throw new Error("expected a Large-scale Crew Habitat");
}
const footprint = crewHabitat.footprintRadiusMetres;

describe("the Large-scale Crew Habitat's model", () => {
  it("is three long vaults joined by a spine, nearly twice as wide as a Habitat, standing within its footprint", () => {
    const model = models.createStructureModel(crewHabitat.id);
    expect(model.group.name).toBe("Large-scale Crew Habitat");
    model.setAssembled(1);

    for (const name of ["Vault 1", "Vault 2", "Vault 3", "Spine"]) {
      expect(model.group.getObjectByName(name)?.visible).toBe(true);
    }
    const box = boundsOf(model.group);
    const corners = [box.min, box.max].flatMap((x) =>
      [box.min, box.max].map((z) => Math.hypot(x.x, z.z)),
    );
    expect(Math.max(...corners)).toBeLessThanOrEqual(footprint);
    expect(box.min.y).toBeCloseTo(0, 1);

    const habitat = models.createStructureModel("habitat");
    habitat.setAssembled(1);
    const habitatBox = boundsOf(habitat.group);
    expect(box.max.x - box.min.x).toBeGreaterThan(
      1.8 * (habitatBox.max.x - habitatBox.min.x),
    );
  });

  it("goes up a vault at a time as it is assembled, with the spine and airlocks last", () => {
    const model = models.createStructureModel(crewHabitat.id);
    const shown = () =>
      ["Vault 1", "Vault 2", "Vault 3", "Spine", "Airlocks"].filter(
        (name) => model.group.getObjectByName(name)?.visible === true,
      );

    model.setAssembled(0.1);
    expect(shown()).toEqual(["Vault 1"]);
    model.setAssembled(0.5);
    expect(shown()).toEqual(["Vault 1", "Vault 2"]);
    model.setAssembled(0.99);
    expect(shown()).toEqual([
      "Vault 1",
      "Vault 2",
      "Vault 3",
      "Spine",
      "Airlocks",
    ]);
  });
});
