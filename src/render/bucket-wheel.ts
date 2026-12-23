import * as THREE from "three";
import {
  boxAt,
  detailParts,
  materials,
  placed,
  rodGeometry,
} from "./materials";

/** A pair of rims carrying eight open scoops. The axle runs along local x. */
function bucketWheel(): THREE.Group {
  const wheel = new THREE.Group();
  wheel.name = "Bucket wheel";
  const parts = detailParts();
  const sides = [-1, 1];
  parts.add(
    materials.accent,
    ...sides.map((side) =>
      placed(
        new THREE.TorusGeometry(1.4, 0.12, 8, 40),
        [side * 0.32, 0, 0],
        [0, Math.PI / 2, 0],
      ),
    ),
  );
  parts.add(
    materials.darkMetal,
    placed(
      new THREE.CylinderGeometry(0.35, 0.35, 1.1, 16),
      [0, 0, 0],
      [0, 0, Math.PI / 2],
    ),
  );
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    // At the top the mouth opens towards +z, with a steel cutting lip.
    parts.add(
      materials.accent,
      boxAt(0.5, 1.22, 0.15, [0, 0.82, 0]).rotateX(angle),
      boxAt(0.96, 0.44, 0.1, [0, 1.62, -0.27]).rotateX(angle),
      ...sides.map((side) =>
        boxAt(0.09, 0.44, 0.6, [side * 0.44, 1.62, 0]).rotateX(angle),
      ),
    );
    parts.add(
      materials.darkMetal,
      boxAt(0.96, 0.1, 0.62, [0, 1.44, 0]).rotateX(angle),
      boxAt(0.96, 0.09, 0.62, [0, 1.82, 0]).rotateX(angle),
    );
    parts.add(
      materials.aluminium,
      boxAt(1, 0.12, 0.13, [0, 1.84, 0.3]).rotateX(angle),
    );
  }
  wheel.add(...parts.meshes());
  return wheel;
}

/** A raised belt tips into the hopper. The wheel sits outboard of its drive. */
export function addDiggingConveyor(
  line: THREE.Group,
  length: number,
  glow: THREE.Material,
): THREE.Group {
  const driveZ = 1 - length;
  const frame = detailParts();
  frame.add(
    materials.darkMetal,
    boxAt(0.86, 0.2, -driveZ, [0, 2.25, driveZ / 2]),
    boxAt(1.8, 0.24, 2, [0, 0.12, driveZ]),
    boxAt(1.16, 2, 1.25, [0, 1.24, driveZ]),
  );
  for (const side of [-1, 1]) {
    const x = side * 0.47;
    frame.add(
      materials.accent,
      boxAt(0.15, 0.37, -driveZ, [x, 2.25, driveZ / 2]),
    );
    for (const z of [-2, -5, driveZ]) {
      frame.add(materials.darkMetal, boxAt(0.16, 2.1, 0.16, [x, 1.05, z]));
      frame.add(
        materials.accent,
        rodGeometry(
          new THREE.Vector3(x, 0.2, z),
          new THREE.Vector3(x, 2.15, z + 1.1),
          0.08,
          6,
        ),
      );
    }
  }
  frame.add(glow, boxAt(1.2, 0.13, 1.3, [0, 1.15, driveZ]));
  line.add(...frame.meshes());

  const drive = new THREE.Group();
  drive.position.set(0, 1.9, driveZ);
  drive.rotation.y = -Math.PI / 6;
  const wheel = bucketWheel();
  // Leave clearance for the scoops as they pass the side of the belt.
  wheel.position.x = 2.35;
  const axle = detailParts();
  axle.add(
    materials.aluminium,
    placed(
      new THREE.CylinderGeometry(0.21, 0.21, 3, 12),
      [1.5, 0, 0],
      [0, 0, Math.PI / 2],
    ),
  );
  drive.add(...axle.meshes(), wheel);
  line.add(drive);
  return wheel;
}
