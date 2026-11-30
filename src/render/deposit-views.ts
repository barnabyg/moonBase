import type * as THREE from "three";
import type { DepositSnapshot } from "../simulation";
import {
  createFoundPlaceViews,
  type FoundPlaceViews,
} from "./found-place-views";

// The Deposits Prospecting has found, each a faint disc with a bright edge on
// the ground where it lies: amber for a metals Deposit, blue for a silicon one,
// so that the player can see where to build the extraction plants. They are
// drawn as observing sites are, in colours of their own.

/** The colour of a Deposit, by the bulk resource a Plant on it makes more of. */
const COLOURS: Readonly<Record<string, number>> = {
  metals: 0xffb454,
  silicon: 0x5cb8ff,
};

/** For a Deposit of a resource with no colour of its own yet. */
const OTHER_COLOUR = 0xe8e0c8;

export type DepositViews = FoundPlaceViews<DepositSnapshot>;

export function createDepositViews(scene: THREE.Scene): DepositViews {
  return createFoundPlaceViews(
    scene,
    (deposit) => COLOURS[deposit.resourceId] ?? OTHER_COLOUR,
  );
}
