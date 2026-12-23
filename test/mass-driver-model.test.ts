import * as THREE from "three";
import { expect, it, vi } from "vitest";
import { catalogue } from "../src/catalogue";
import { describeStructure, powerRatings } from "../src/ui/describe";

it("shows an inclined mass driver inside its footprint and quotes the operating draw", async () => {
  const type = catalogue.structureTypes.find(({ id }) => id === "mass-driver");
  if (!type) throw new Error("expected a mass driver");
  expect(powerRatings(type, undefined)).toEqual(["draws 20 kW while it runs"]);
  expect(describeStructure(type)).toContain(
    "orbital fabricator pays $200M after 48 powered hours",
  );
  // The renderer falls back to plain colours without a canvas.
  vi.stubGlobal("document", {
    createElement: () => ({ getContext: () => null }),
  });
  try {
    const { createStructureModel } = await import("../src/render/models");
    const model = createStructureModel(type.id);
    expect(model.group.name).toBe("Mass driver");
    model.setAssembled(0.5);
    const half = new THREE.Box3().setFromObject(model.group, true);
    model.setAssembled(1);
    const box = new THREE.Box3().setFromObject(model.group, true);
    expect(box.min.y).toBeCloseTo(0);
    expect(box.max.y).toBeGreaterThan(half.max.y);
    expect(
      Math.hypot(
        Math.max(-box.min.x, box.max.x),
        Math.max(-box.min.z, box.max.z),
      ),
    ).toBeLessThanOrEqual(type.footprintRadiusMetres);
  } finally {
    vi.unstubAllGlobals();
  }
});
