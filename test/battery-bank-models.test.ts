import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { findStructureType } from "../src/simulation/construction";
import { models } from "./model-fixture";

/** The box round a complete model, in its own frame. */
function boundsOf(structureTypeId: string): THREE.Box3 {
  const model = models.createStructureModel(structureTypeId);
  model.setAssembled(1);
  model.group.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(model.group, true);
}

const footprint = (id: string) =>
  findStructureType(id)?.footprintRadiusMetres ?? 0;

describe("the Whipple-shielded large battery bank's model", () => {
  it("is drawn as a large battery bank with bumper plates standing clear of it, within its footprint", () => {
    const plain = boundsOf("large-battery-bank");
    const shielded = boundsOf("whipple-shielded-large-battery-bank");

    // Wider and taller than the large bank, by its end and roof plates;
    // the back plate stands within the plinth.
    expect(shielded.max.x).toBeGreaterThan(plain.max.x);
    expect(shielded.max.y).toBeGreaterThan(plain.max.y);
    // Nowhere near as big as a small bank's, which it isn't.
    expect(shielded.max.x).toBeGreaterThan(
      boundsOf("battery-bank").max.x + 0.5,
    );
    const reach = Math.max(
      ...[shielded.min.x, shielded.max.x, shielded.min.z, shielded.max.z].map(
        Math.abs,
      ),
    );
    expect(reach).toBeLessThan(
      footprint("whipple-shielded-large-battery-bank"),
    );
  });
});
