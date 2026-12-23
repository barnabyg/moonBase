import * as THREE from "three";
import { materials, part, setStatusLight } from "./materials";
import type { StructureModel } from "./models";

/** An inclined pair of rails with induction coils and a printed base. */
export function createMassDriverModel(
  groundMaterial?: THREE.Material,
): StructureModel {
  const group = new THREE.Group();
  group.name = "Mass driver";
  group.add(
    part(
      new THREE.BoxGeometry(7, 0.34, 2.6),
      groundMaterial ?? materials.regolith,
      [0, 0.17, 0],
    ),
  );

  const ramp = new THREE.Group();
  ramp.rotation.z = Math.atan(0.3);
  ramp.position.y = 1.8;
  for (const z of [-0.48, 0.48]) {
    ramp.add(
      part(new THREE.BoxGeometry(7, 0.14, 0.16), materials.aluminium, [
        0,
        0,
        z,
      ]),
    );
    for (const x of [-3, 0, 3]) {
      const height = 1.46 + 0.3 * x;
      group.add(
        part(new THREE.BoxGeometry(0.3, height, 0.32), materials.darkMetal, [
          x,
          0.34 + height / 2,
          z,
        ]),
      );
    }
  }
  for (const x of [-2.6, 0, 2.6]) {
    for (const offset of [-0.28, 0, 0.28]) {
      const coil = part(
        new THREE.TorusGeometry(0.56, 0.1, 6, 12),
        offset === 0 ? materials.accent : materials.darkMetal,
        [x + offset, 0, 0],
      );
      coil.rotation.y = Math.PI / 2;
      ramp.add(coil);
    }
  }
  const light = materials.statusOff.clone();
  group.add(
    ramp,
    part(
      new THREE.BoxGeometry(1, 0.8, 0.45),
      materials.aluminium,
      [-2.6, 0.74, 0.95],
    ),
    part(new THREE.SphereGeometry(0.1, 8, 6), light, [-2.6, 1.16, 0.95]),
  );
  return {
    group,
    setAssembled(fraction) {
      group.visible = fraction > 0;
      group.scale.y = Math.max(0.001, fraction);
    },
    setStatusLight: (state) => {
      setStatusLight(light, state);
    },
    setFacing: () => undefined,
    setCharge: () => undefined,
    setLit: () => undefined,
  };
}
