import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { catalogue } from "../src/catalogue";
import { boundsOf, models } from "./model-fixture";

const telescope = catalogue.structureTypes.find(
  (type) => type.id === "telescope",
);
if (telescope === undefined) throw new Error("expected a telescope");
const footprint = telescope.footprintRadiusMetres;

/** How far the model reaches from its centre across the ground. */
function reach(box: THREE.Box3): number {
  return Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z);
}

describe("the telescope's model", () => {
  it("picks out the frame at Night even when idle, without casting light", () => {
    const model = models.createStructureModel(telescope.id);
    model.setAssembled(1);
    model.setStatusLight("off");
    const glowing = () => {
      const parts = new Set<string>();
      model.group.traverseVisible((part) => {
        expect(part).not.toBeInstanceOf(THREE.Light);
        if (
          part instanceof THREE.Mesh &&
          part.geometry instanceof THREE.BufferGeometry &&
          part.material instanceof THREE.MeshStandardMaterial &&
          part.material.emissive.getHex() !== 0
        ) {
          parts.add(part.geometry.type);
        }
      });
      return parts;
    };

    model.setNight?.(true);
    model.setRunning?.(false, 0);
    const idle = glowing();
    expect(idle.has("CylinderGeometry")).toBe(true);
    expect(idle.has("BoxGeometry")).toBe(true);
    expect(idle.has("TorusGeometry")).toBe(true);
    expect(idle.has("SphereGeometry")).toBe(false);
    model.setRunning?.(true, 30);
    expect(glowing()).toEqual(idle);
    model.setNight?.(false);
    expect(glowing().size).toBe(0);
  });

  it("is its own model, standing on the ground within its footprint, stowed pointing up and tilted down to observe", () => {
    const model = models.createStructureModel(telescope.id);
    expect(model.group.name).toBe("Telescope");
    model.setAssembled(1);

    model.setRunning?.(false, 0);
    const stowed = boundsOf(model.group);
    model.setRunning?.(true, 30);
    const observing = boundsOf(model.group);

    for (const box of [stowed, observing]) {
      expect(box.min.y).toBeCloseTo(0, 2);
      expect(reach(box)).toBeLessThanOrEqual(footprint);
    }
    // Pointing at the sky above, it stands taller than when it leans over
    // to observe.
    expect(stowed.max.y).toBeGreaterThan(observing.max.y + 0.1);
  });

  it("goes up a part at a time during Assembly: the pier, then the mount, then the tube", () => {
    const model = models.createStructureModel(telescope.id);
    const heights = [0, 0.3, 0.6, 1].map((fraction) => {
      model.setAssembled(fraction);
      return boundsOf(model.group).max.y;
    });

    for (const [index, height] of heights.entries()) {
      if (index > 0) expect(height).toBeGreaterThan(heights[index - 1] ?? 0);
    }
  });
});
