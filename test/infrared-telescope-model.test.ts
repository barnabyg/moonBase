import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { catalogue } from "../src/catalogue";
import { boundsOf, models } from "./model-fixture";

const infrared = catalogue.structureTypes.find(
  (type) => type.id === "infrared-telescope",
);
if (infrared === undefined) throw new Error("expected an infrared telescope");

function reach(box: THREE.Box3): number {
  return Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z);
}

describe("the infrared telescope's model", () => {
  it("highlights the telescope, dewar and vent at Night without lighting the site", () => {
    const model = models.createStructureModel(infrared.id);
    model.setAssembled(1);
    model.setStatusLight("off");
    const glowingParts = (name: string) => {
      let count = 0;
      model.group.getObjectByName(name)?.traverseVisible((part) => {
        if (
          part instanceof THREE.Mesh &&
          part.material instanceof THREE.MeshStandardMaterial &&
          part.material.emissive.getHex() !== 0
        ) {
          count++;
        }
      });
      return count;
    };

    model.setNight?.(true);
    for (const observing of [true, false]) {
      model.setRunning?.(observing, 30);
      expect(glowingParts("Telescope")).toBeGreaterThan(0);
      expect(glowingParts("Dewar")).toBe(3);
      expect(model.group.getObjectByProperty("isLight", true)).toBeUndefined();
    }
    model.setNight?.(false);
    expect(glowingParts(model.group.name)).toBe(0);
  });

  it("is its own model, standing on the ground within its footprint, larger than the optical telescope's, stowed and observing", () => {
    const model = models.createStructureModel(infrared.id);
    expect(model.group.name).toBe("Infrared telescope");
    model.setAssembled(1);
    const optical = models.createStructureModel("telescope");
    optical.setAssembled(1);

    model.setRunning?.(false, 0);
    const stowed = boundsOf(model.group);
    model.setRunning?.(true, 30);
    const observing = boundsOf(model.group);

    for (const box of [stowed, observing]) {
      expect(box.min.y).toBeCloseTo(0, 2);
      expect(reach(box)).toBeLessThanOrEqual(infrared.footprintRadiusMetres);
    }
    expect(stowed.max.y).toBeGreaterThan(2 * boundsOf(optical.group).max.y);
  });

  it("goes up a part at a time during Assembly", () => {
    const model = models.createStructureModel(infrared.id);
    const heights = [0, 0.3, 0.6, 1].map((fraction) => {
      model.setAssembled(fraction);
      return boundsOf(model.group).max.y;
    });

    for (const [index, height] of heights.entries()) {
      if (index > 0) expect(height).toBeGreaterThan(heights[index - 1] ?? 0);
    }
  });
});
