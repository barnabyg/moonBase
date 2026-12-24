import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { catalogue } from "../src/catalogue";
import { boundsOf, models } from "./model-fixture";

const greenhouse = catalogue.structureTypes.find(
  (type) => type.id === "greenhouse",
);
if (greenhouse === undefined) throw new Error("expected a Greenhouse");
const footprint = greenhouse.footprintRadiusMetres;

/** The named part of a model. */
function partOf(model: THREE.Object3D, name: string): THREE.Object3D {
  const found = model.getObjectByName(name);
  if (found === undefined) throw new Error(`expected ${name}`);
  return found;
}

/** The materials of what shows in a model that glow, with how brightly. */
function glowOf(model: THREE.Object3D): number {
  let glow = 0;
  model.traverseVisible((child) => {
    if (
      child instanceof THREE.Mesh &&
      child.material instanceof THREE.MeshStandardMaterial &&
      child.material.emissive.getHex() !== 0
    ) {
      glow += child.material.emissiveIntensity;
    }
  });
  return glow;
}

describe("the Greenhouse's model", () => {
  it("is its own model, a dome standing on the ground within its footprint", () => {
    const model = models.createStructureModel(greenhouse.id);
    model.setAssembled(1);

    expect(model.group.name).toBe("Greenhouse");
    const box = boundsOf(model.group);
    expect(box.min.y).toBeCloseTo(0, 2);
    expect(
      Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z),
    ).toBeLessThanOrEqual(footprint);
    expect(box.max.y).toBeGreaterThan(3);
  });

  it("is visibly lit at Night: its panes, lamps and crop all glow while its lamps are on, and none of them once they are off", () => {
    const model = models.createStructureModel(greenhouse.id);
    model.setAssembled(1);
    expect(glowOf(model.group)).toBe(0);

    model.setLit?.(true);

    const panes = partOf(model.group, "Panes") as THREE.Mesh;
    const material = panes.material as THREE.MeshStandardMaterial;
    expect(material.emissive.getHex()).not.toBe(0);
    expect(material.emissiveIntensity).toBeGreaterThan(0.5);
    // The panes, the three lamps and the six trays of crop.
    expect(glowOf(model.group)).toBeGreaterThan(0.5 + 3);

    model.setLit?.(false);
    expect(glowOf(model.group)).toBe(0);
  });

  it("shines its light from under the top of the dome, as the view places it, and goes up ribs first, then racks, then panes", () => {
    const model = models.createStructureModel(greenhouse.id);
    expect(model.lightHeight).toBeGreaterThan(1);

    model.setAssembled(0.2);
    expect(partOf(model.group, "Ribs").visible).toBe(true);
    expect(partOf(model.group, "Racks").visible).toBe(false);
    expect(partOf(model.group, "Panes").visible).toBe(false);

    model.setAssembled(0.5);
    expect(partOf(model.group, "Racks").visible).toBe(true);
    expect(partOf(model.group, "Panes").visible).toBe(false);

    model.setAssembled(1);
    expect(partOf(model.group, "Panes").visible).toBe(true);
  });
});
