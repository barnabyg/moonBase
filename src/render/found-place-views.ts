import * as THREE from "three";
import type { GroundPosition } from "../catalogue";
import { toScene } from "./interpolation";
import { createZone } from "./placement-preview";

// The places Expeditions have found, each a faint disc with a bright edge on the
// ground where it lies, so that the player can see where to build: the observing
// sites Surveys find and the Deposits Prospecting finds are drawn the same way,
// each kind in a colour of its own.

/** What is drawn of a found place: one of each kind at most. */
export interface FoundPlace {
  readonly kindId: string;
  readonly label: string;
  readonly position: GroundPosition;
  readonly radiusMetres: number;
}

export interface FoundPlaceViews<Place extends FoundPlace> {
  /** Draws every place found, adding any new since the last frame. */
  update(places: readonly Place[]): void;
  /** Where a place of the kind is drawn, if one has been found. */
  positionOf(kindId: string): THREE.Vector3 | undefined;
  /** How far its circle reaches, if one has been found. */
  radiusOf(kindId: string): number | undefined;
  /** Forgets every place, for a Campaign loaded in place of the last. */
  clear(): void;
}

export function createFoundPlaceViews<Place extends FoundPlace>(
  scene: THREE.Scene,
  colourOf: (place: Place) => number,
): FoundPlaceViews<Place> {
  const drawn = new Map<
    string,
    { zone: THREE.Group; position: THREE.Vector3; radiusMetres: number }
  >();
  const materials = (color: number) =>
    [
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
      }),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      }),
    ] as const;
  return {
    update(places) {
      for (const place of places) {
        if (drawn.has(place.kindId)) continue;
        const [fill, edge] = materials(colourOf(place));
        const zone = createZone(place.label, fill, edge);
        const position = toScene(place.position);
        zone.position.copy(position);
        zone.scale.setScalar(place.radiusMetres);
        zone.visible = true;
        scene.add(zone);
        drawn.set(place.kindId, {
          zone,
          position,
          radiusMetres: place.radiusMetres,
        });
      }
    },
    positionOf(kindId) {
      return drawn.get(kindId)?.position.clone();
    },
    radiusOf(kindId) {
      return drawn.get(kindId)?.radiusMetres;
    },
    clear() {
      for (const { zone } of drawn.values()) scene.remove(zone);
      drawn.clear();
    },
  };
}
