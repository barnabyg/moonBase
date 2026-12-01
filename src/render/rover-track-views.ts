import * as THREE from "three";
import type { Frame } from "./interpolation";
import { ROVER_WHEEL_AT } from "./rover-model";
import {
  coveredGround,
  createRoverTracks,
  MOST_TRACK_SEGMENTS,
  trackPieces,
  type TrackCover,
  type TrackPiece,
} from "./rover-tracks";

// Draws the tracks the Rover leaves on an Expedition (#356), which
// rover-tracks.ts lays from the Snapshots: a dark rut under each side's
// wheels, fainter as they fade. They are one mesh whose buffers are made
// once and written again only when the tracks, the Structures over them or
// their fading change, so a frame in which none does costs nothing but one
// draw. The base map is flat, as the simulation treats it, so they lie flat
// on it, and a crater's rim stands over them as it does over the Rover's
// wheels.

/** How wide a wheel's rut is, in metres: as wide as the Rover's tyres. */
const RUT_WIDTH_METRES = 0.28;
/** How far above the ground the ruts lie, in metres, below the zones and cables drawn on it. */
const RUT_HEIGHT_METRES = 0.02;
/**
 * How much of the ground's light tracks just laid take away, from 0, none,
 * to 1, all of it. A rut is black and part clear, so it only ever darkens the
 * ground under it: in shadow and at Night it is as dark as the ground is.
 */
const DARKEST = 0.6;
/**
 * Tracks fade too slowly to see from one game-minute to the next, so they
 * are drawn again for it only this often: 720 times a Lunation.
 */
const FADE_STEP_MINUTES = 59;
/** The most pieces drawn: a Structure over a stretch cuts it in two. */
const MOST_PIECES = MOST_TRACK_SEGMENTS * 2;
const RUTS = 2;
const CORNERS = 4;

export interface RoverTrackViews {
  /** Lays the tracks the frame shows, and draws those that haven't faded and aren't under a Structure. */
  update(frame: Frame): void;
  /** How many pieces of track are drawn, for anything that reads the page rather than the picture. */
  readonly drawn: number;
  /** Forgets every track, for a Campaign loaded in place of the last. */
  clear(): void;
}

/**
 * Writes the ruts of each piece of track into a mesh's buffers, two to a
 * piece, either side of its line under the Rover's wheels, each a flat
 * four-cornered strip with its strength as how dark it is. Returns how many
 * pieces it wrote, which is no more than the buffers hold.
 */
export function writeRuts(
  pieces: readonly TrackPiece[],
  positions: Float32Array,
  colours: Float32Array,
): number {
  const count = Math.min(
    pieces.length,
    Math.floor(positions.length / (RUTS * CORNERS * 3)),
  );
  let corner = 0;
  for (let index = 0; index < count; index++) {
    const piece = pieces[index];
    if (piece === undefined) continue;
    const { from, to, strength } = piece;
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    // Across the way it drove, on the ground (x east, y north).
    const acrossX = -(to.y - from.y) / length;
    const acrossY = (to.x - from.x) / length;
    for (let rut = 0; rut < RUTS; rut++) {
      const side = rut === 0 ? -1 : 1;
      // Its near edge and its far one where the piece starts, then where it ends.
      for (let at = 0; at < CORNERS; at++) {
        const end = at < 2 ? from : to;
        const edge = at % 2 === 0 ? -1 : 1;
        const out = side * ROVER_WHEEL_AT + (edge * RUT_WIDTH_METRES) / 2;
        // Onto the scene: x east, z south.
        positions[corner * 3] = end.x + acrossX * out;
        positions[corner * 3 + 1] = RUT_HEIGHT_METRES;
        positions[corner * 3 + 2] = -(end.y + acrossY * out);
        // Black, which the buffer starts as, and only as clear as it is faded.
        colours[corner * 4 + 3] = strength * DARKEST;
        corner++;
      }
    }
  }
  return count;
}

export function createRoverTrackViews(scene: THREE.Scene): RoverTrackViews {
  const tracks = createRoverTracks();
  const corners = MOST_PIECES * RUTS * CORNERS;
  const positionValues = new Float32Array(corners * 3);
  const colourValues = new Float32Array(corners * 4);
  const positions = new THREE.BufferAttribute(positionValues, 3);
  const colours = new THREE.BufferAttribute(colourValues, 4);
  positions.setUsage(THREE.DynamicDrawUsage);
  colours.setUsage(THREE.DynamicDrawUsage);
  // Two triangles to a rut, the same for every rut there could be.
  const indices = new Uint16Array(MOST_PIECES * RUTS * 6);
  for (let rut = 0; rut < MOST_PIECES * RUTS; rut++) {
    const first = rut * CORNERS;
    indices.set(
      [first, first + 1, first + 2, first + 2, first + 1, first + 3],
      rut * 6,
    );
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", positions);
  geometry.setAttribute("color", colours);
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      // Drawn just over the ground from however far off, where the depth
      // buffer can't tell two centimetres.
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    }),
  );
  mesh.name = "Rover tracks";
  // They run right across the map, so are always in view, or nearly.
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);

  // What the mesh was last written for: the tracks laid, how far they had
  // faded, and the ground the Structures covered.
  let written = { revision: -1, fadeStep: -1, covered: Number.NaN };
  let drawn = 0;

  return {
    update(frame) {
      const { current } = frame;
      // The Rover is drawn between the last game-minute and this one, so its
      // tracks reach to where it was at the last, behind it.
      tracks.record(frame.previous ?? current);
      const nowMinute = current.clock.elapsedMinutes;
      const next = {
        revision: tracks.revision,
        fadeStep: Math.floor(nowMinute / FADE_STEP_MINUTES),
        covered: tracks.segments().length === 0 ? 0 : coverSum(current),
      };
      if (
        next.revision === written.revision &&
        next.fadeStep === written.fadeStep &&
        next.covered === written.covered
      ) {
        return;
      }
      written = next;
      drawn = writeRuts(
        trackPieces(tracks.segments(), nowMinute, coveredGround(current)),
        positionValues,
        colourValues,
      );
      positions.needsUpdate = true;
      colours.needsUpdate = true;
      geometry.setDrawRange(0, drawn * RUTS * 6);
      mesh.visible = drawn > 0;
    },
    get drawn() {
      return drawn;
    },
    clear() {
      tracks.clear();
    },
  };
}

/**
 * A number that changes when the Structures standing, planned or being
 * dismantled do, cheap enough to work out every frame: tracks are cut to
 * what lies clear of them only when it changes.
 */
function coverSum(cover: TrackCover): number {
  let sum = 0;
  let place = 1;
  for (const footings of [
    cover.structures,
    cover.constructions,
    cover.dismantlings,
  ]) {
    for (const { position } of footings) {
      sum += (position.x * 31 + position.y * 17 + 1) * place;
      place++;
    }
  }
  return sum;
}
