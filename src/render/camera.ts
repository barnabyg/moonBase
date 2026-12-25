import * as THREE from "three";
import { MapControls } from "three/addons/controls/MapControls.js";
import type { MapSnapshot } from "../simulation";

// The player's view of the base. Dragging with the left mouse button pans,
// dragging with the right button rotates, and the wheel zooms towards the
// cursor. The camera stays over the map: it can't dip below the ground or
// pass the map's edge, and neither can the point it looks at.

/** Close enough that the 1.8 m Robot fills a good part of the view. */
const CLOSEST_ZOOM_METRES = 4;
/** Far enough to see the whole 1×1 km map. */
const FARTHEST_ZOOM_METRES = 1400;
/** Just short of horizontal, so the camera stays above the ground. */
const LOWEST_VIEW_ANGLE = THREE.MathUtils.degToRad(83);
/** From the bottom of the view to the top. */
export const FIELD_OF_VIEW_DEGREES = 50;
/** Beyond the hills and Earth, so that the camera sees all the scenery. */
export const FAR_PLANE_METRES = 20000;
/**
 * How high above the horizon the top of the view reaches, tilted as low as
 * the camera goes: the sky never shows any higher.
 */
export const HIGHEST_IN_VIEW =
  THREE.MathUtils.degToRad(FIELD_OF_VIEW_DEGREES / 2) -
  (Math.PI / 2 - LOWEST_VIEW_ANGLE);

/**
 * How far off the camera stays when it is brought to something from
 * further away, in metres: near enough to tell one Structure from the next.
 */
export const SHOWN_FROM_METRES = 90;

/**
 * Where to put the camera, and the point on the ground it looks at, to
 * show something on the base map: looking at the ground under it from the
 * same side and as steeply as now, and from as far, or from
 * {@link SHOWN_FROM_METRES} if it is further off than that.
 */
export function viewOf(
  position: THREE.Vector3,
  focus: THREE.Vector3,
  point: THREE.Vector3,
): { readonly position: THREE.Vector3; readonly focus: THREE.Vector3 } {
  const onGround = new THREE.Vector3(point.x, 0, point.z);
  const back = position.clone().sub(focus);
  if (back.length() > SHOWN_FROM_METRES) back.setLength(SHOWN_FROM_METRES);
  return { position: onGround.clone().add(back), focus: onGround };
}

export interface CameraControls {
  /** The point on the ground the camera looks at. */
  readonly focus: THREE.Vector3;
  /** Moves the camera to show a point in the scene, as {@link viewOf} places it. */
  lookAt(point: THREE.Vector3): void;
  /** Applies the player's latest input. Call once a frame, before drawing. */
  update(): void;
}

export function createCameraControls(
  camera: THREE.PerspectiveCamera,
  canvas: HTMLCanvasElement,
  map: MapSnapshot,
  initialFocus: THREE.Vector3,
): CameraControls {
  const controls = new MapControls(camera, canvas);
  controls.target.copy(initialFocus);
  controls.enableDamping = true;
  followGround(camera, canvas, controls);
  controls.zoomToCursor = true;
  controls.minDistance = CLOSEST_ZOOM_METRES;
  controls.maxDistance = FARTHEST_ZOOM_METRES;
  controls.maxPolarAngle = LOWEST_VIEW_ANGLE;
  controls.update();

  const halfWidth = map.widthMetres / 2;
  const halfDepth = map.depthMetres / 2;
  const correction = new THREE.Vector3();

  return {
    focus: controls.target,
    lookAt(point) {
      const view = viewOf(camera.position, controls.target, point);
      controls.target.copy(view.focus);
      camera.position.copy(view.position);
    },
    update() {
      controls.update();
      // Keep the focus on the map's ground by sliding the whole camera back,
      // so that panning stops at the edge without turning the view.
      const { target } = controls;
      correction.set(
        THREE.MathUtils.clamp(target.x, -halfWidth, halfWidth) - target.x,
        -target.y,
        THREE.MathUtils.clamp(target.z, -halfDepth, halfDepth) - target.z,
      );
      if (correction.lengthSq() > 0) {
        target.add(correction);
        camera.position.add(correction);
      }
      // Pull the camera itself back over the map; zoomed far out near an
      // edge, this tips the view to look down more steeply.
      const { position } = camera;
      const overX =
        THREE.MathUtils.clamp(position.x, -halfWidth, halfWidth) - position.x;
      const overZ =
        THREE.MathUtils.clamp(position.z, -halfDepth, halfDepth) - position.z;
      if (overX !== 0 || overZ !== 0) {
        position.x += overX;
        position.z += overZ;
        camera.lookAt(target);
      }
    },
  };
}

/**
 * MapControls pans at a fixed scale across the screen and its damping
 * carries on after release. Instead, translate the view by the difference
 * between the two points on the ground beneath the pointer.
 */
function followGround(
  camera: THREE.PerspectiveCamera,
  canvas: HTMLCanvasElement,
  controls: MapControls,
): void {
  const right = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const shift = new THREE.Vector3();
  let previous: PointerEvent | undefined;

  // MapControls still captures the pointer, handles touch and rotates
  // with a modified left drag. Only replace its plain left-button pan.
  canvas.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 0 || event.pointerType === "touch") return;
      const rotate = event.ctrlKey || event.metaKey || event.shiftKey;
      controls.mouseButtons.LEFT = rotate ? THREE.MOUSE.PAN : null;
      previous = rotate ? undefined : event;
    },
    { capture: true },
  );
  canvas.addEventListener("lostpointercapture", () => {
    previous = undefined;
  });
  canvas.addEventListener("pointermove", (event) => {
    if (previous?.pointerId !== event.pointerId || (event.buttons & 1) === 0)
      return;

    const bounds = canvas.getBoundingClientRect();
    const distance = camera.position.distanceTo(controls.target);
    const scale =
      (2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) /
      bounds.height;
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    forward.crossVectors(camera.up, right);
    const tilt = controls.getPolarAngle();

    // Project a screen offset at the focus distance onto the ground.
    // Towards the horizon a single pixel can span the whole map. Limit
    // perspective magnification there and in the sky to keep drags usable.
    function offset(pointer: PointerEvent, sign: number): void {
      const x = (pointer.clientX - bounds.left - bounds.width / 2) * scale;
      const y = (bounds.top + bounds.height / 2 - pointer.clientY) * scale;
      const factor =
        sign / Math.max(2 / 3, 1 - (y * Math.sin(tilt)) / camera.position.y);
      shift.addScaledVector(right, factor * x);
      shift.addScaledVector(forward, (factor * y) / Math.cos(tilt));
    }

    shift.set(0, 0, 0);
    offset(previous, 1);
    offset(event, -1);
    controls.target.add(shift);
    camera.position.add(shift);
    previous = event;
  });
}
