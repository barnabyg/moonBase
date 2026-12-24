import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { catalogue } from "../src/catalogue";
import { boundsOf, models } from "./model-fixture";

const array = catalogue.structureTypes.find(
  (type) => type.id === "radio-telescope-array",
);
if (array === undefined) throw new Error("expected a radio telescope array");

function meshesOf(object: THREE.Object3D): number {
  let count = 0;
  object.traverseVisible((child) => {
    if (child instanceof THREE.Mesh) count++;
  });
  return count;
}

describe("the radio telescope array's model", () => {
  it("is its own model, a low field standing on the ground within its footprint", () => {
    const model = models.createStructureModel(array.id);
    expect(model.group.name).toBe("Radio telescope array");
    model.setAssembled(1);

    const box = boundsOf(model.group);

    expect(box.min.y).toBeCloseTo(0, 2);
    expect(box.max.y).toBeLessThan(2);
    expect(
      Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z),
    ).toBeLessThanOrEqual(array.footprintRadiusMetres);
  });

  it("lays out its tiles a few at a time during Assembly", () => {
    const model = models.createStructureModel(array.id);
    const shown = [0, 0.3, 0.6, 1].map((fraction) => {
      model.setAssembled(fraction);
      return meshesOf(model.group);
    });

    for (const [index, count] of shown.entries()) {
      if (index > 0) expect(count).toBeGreaterThan(shown[index - 1] ?? 0);
    }
  });
});

describe("an antenna field's model", () => {
  const field = catalogue.structureTypes.find(
    (type) => type.id === "antenna-field",
  );
  if (field === undefined) throw new Error("expected an antenna field");

  it("is its own model, the array's square of tiles with a smaller cabinet, within its footprint", () => {
    const model = models.createStructureModel(field.id);
    expect(model.group.name).toBe("Antenna field");
    model.setAssembled(1);

    const box = boundsOf(model.group);

    expect(box.min.y).toBeCloseTo(0, 2);
    expect(box.max.y).toBeLessThan(2);
    expect(
      Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z),
    ).toBeLessThanOrEqual(field.footprintRadiusMetres);
  });
});
