import * as THREE from "three";
import { afterAll, vi } from "vitest";

// Stub the canvas before materials load so Node uses the plain-colour fallback.
vi.stubGlobal("document", {
  createElement: () => ({ getContext: () => null }),
});

afterAll(() => {
  vi.unstubAllGlobals();
});

export const models = await import("../src/render/models");

/** Bounds of the visible meshes in the model. */
export function boundsOf(object: THREE.Object3D): THREE.Box3 {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3();
  object.traverseVisible((child) => {
    if (child instanceof THREE.Mesh) {
      box.union(new THREE.Box3().setFromObject(child, true));
    }
  });
  return box;
}
