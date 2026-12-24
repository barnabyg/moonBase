import * as THREE from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { catalogue } from "../src/catalogue";
import { findStructureType } from "../src/simulation/construction";

// The materials draw their textures on a canvas when they load; under Node
// there is none, so they fall back to plain colours, as in a browser that
// can't draw on one.
vi.stubGlobal("document", {
  createElement: () => ({ getContext: () => null }),
});

let models: typeof import("../src/render/models");
let plants: typeof import("../src/render/plant-models");

beforeAll(async () => {
  models = await import("../src/render/models");
  plants = await import("../src/render/plant-models");
});

afterAll(() => {
  vi.unstubAllGlobals();
});

/**
 * The box round everything in a model that shows, in the model's own frame,
 * leaving out any part named `leaveOut`.
 */
function boundsOf(object: THREE.Object3D, leaveOut?: string): THREE.Box3 {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const visit = (child: THREE.Object3D) => {
    if (!child.visible || child.name === leaveOut) return;
    if (child instanceof THREE.Mesh) {
      box.union(new THREE.Box3().setFromObject(child, true));
    }
    child.children.forEach(visit);
  };
  visit(object);
  return box;
}

/** How many of a model's parts there are, by the shape of their geometry. */
function geometryKinds(object: THREE.Object3D): string {
  const kinds: string[] = [];
  object.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      const geometry = child.geometry as THREE.BoxGeometry;
      kinds.push(`${geometry.type}:${JSON.stringify(geometry.parameters)}`);
    }
  });
  return kinds.sort().join();
}

const newStructures = [
  ["concentrator-tower", "Concentrator tower"],
  ["array-works", "Array works"],
  ["thermal-store", "Thermal store"],
  ["cold-trap-ice-line", "Cold-trap ice line"],
  ["propellant-plant", "Propellant plant"],
  ["large-propellant-plant", "Large propellant plant"],
  ["optics-works", "Optics works"],
  ["grinding-line", "Grinding line"],
] as const;

describe.each(newStructures)("the %s's model", (id, name) => {
  const type = findStructureType(id);
  if (type === undefined) throw new Error(`expected a Structure type ${id}`);

  it("is its own, unlike any other Structure's, standing on the ground within its footprint", () => {
    const model = models.createStructureModel(id);
    expect(model.group.name).toBe(name);
    model.setAssembled(1);

    // The cold-trap ice line's haul line runs out beyond its footprint, as
    // scenery: test/plant-models.test.ts checks it.
    const box = boundsOf(model.group, plants.HAUL_LINE_NAME);
    expect(box.min.y).toBeCloseTo(0, 1);
    const reach = Math.hypot(
      Math.max(-box.min.x, box.max.x),
      Math.max(-box.min.z, box.max.z),
    );
    expect(reach).toBeLessThanOrEqual(type.footprintRadiusMetres);

    const own = geometryKinds(model.group);
    for (const other of catalogue.structureTypes) {
      if (other.id === id) continue;
      expect(
        geometryKinds(models.createStructureModel(other.id).group),
      ).not.toBe(own);
    }
  });

  it("rises as it is assembled", () => {
    const model = models.createStructureModel(id);
    model.setAssembled(0.2);
    const part = boundsOf(model.group).max.y;
    model.setAssembled(1);
    expect(boundsOf(model.group).max.y).toBeGreaterThan(part);
  });
});

it("unfolds the solar array and turns the panel to track the sun", () => {
  const model = models.createStructureModel("solar-array");
  const size = () => boundsOf(model.group).getSize(new THREE.Vector3());
  model.setAssembled(0);
  const folded = size();
  model.setAssembled(1);
  const open = size();
  expect(open.y).toBeGreaterThan(folded.y);
  model.setFacing?.(Math.PI / 2);
  const turned = size();
  expect(turned.z).toBeGreaterThan(open.z);
  expect(turned.x).toBeLessThan(open.x);
});

describe("the concentrator tower's mirrors", () => {
  it("turn to follow the sun", () => {
    const model = models.createStructureModel("concentrator-tower");
    model.setAssembled(1);
    const faces = () => {
      const angles: number[] = [];
      model.group.traverse((child) => {
        if (child.name === "" && child instanceof THREE.Group) {
          angles.push(child.rotation.y);
        }
      });
      return angles;
    };
    model.setFacing?.(1.2);
    expect(faces()).toContain(1.2);
  });
});
