import type * as THREE from "three";
import type { KeepClearOf } from "../catalogue";
import type { ObservingSiteSnapshot } from "../simulation";
import {
  createFoundPlaceViews,
  type FoundPlaceViews,
} from "./found-place-views";

// The dark and radio-quiet sites Surveys have found, each a faint disc with a
// bright edge on the ground where it lies: violet for a dark site, green for a
// radio-quiet one, so that the player can see where to build the telescopes.

const COLOURS: Record<KeepClearOf, number> = {
  lit: 0xb48cff,
  plants: 0x6fe0b4,
};

export type ObservingSiteViews = FoundPlaceViews<ObservingSiteSnapshot>;

export function createObservingSiteViews(
  scene: THREE.Scene,
): ObservingSiteViews {
  return createFoundPlaceViews(scene, (site) => COLOURS[site.keptClearOf]);
}
