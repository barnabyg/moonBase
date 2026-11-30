import { catalogue } from "../catalogue";
import {
  findStructureType,
  lunationMinutes,
  type ExpeditionSnapshot,
  type ExpeditionStage,
  type GroundPosition,
  type Snapshot,
} from "../simulation";

// The tracks the Rover's wheels leave on an Expedition (#356), from where it
// set off to the map edge and back to the stockpile. They are only drawn:
// laid from what successive Snapshots show of the Rover, kept here in the
// renderer, never saved and never read by the simulation, so the same seed
// and choices play the same with or without them. They fade over a Lunation
// of game time, the newest the clearest, and a Structure standing over them
// hides them. Nothing here needs WebGL: rover-track-views.ts draws them.

/** A straight stretch of tracks along the ground, and the game-minute the Rover laid it. */
export interface TrackSegment {
  readonly from: GroundPosition;
  readonly to: GroundPosition;
  readonly laidAtMinute: number;
}

/**
 * What shows of a stretch, clear of the Structures over it, and how clear it
 * still is: from 1, just laid, down towards 0, a Lunation old and gone.
 */
export interface TrackPiece {
  readonly from: GroundPosition;
  readonly to: GroundPosition;
  readonly strength: number;
}

/** What of a Snapshot tracks are laid from. */
export type TrackedSnapshot = Pick<
  Snapshot,
  "clock" | "map" | "rovers" | "expedition"
>;

/** What of a Snapshot hides tracks: every Structure standing or planned, as with the Regolith heap, or being dismantled. */
export type TrackCover = Pick<
  Snapshot,
  "structures" | "constructions" | "dismantlings"
>;

/** Ground a Structure stands on, which hides the tracks under it. */
export interface CoveredGround {
  readonly position: GroundPosition;
  readonly radiusMetres: number;
}

export interface RoverTracks {
  /**
   * Lays the tracks the Rover has left since the last Snapshot shown, and
   * forgets those that have faded away. Snapshots may be any time apart: it
   * joins up what it missed in straight lines.
   */
  record(snapshot: TrackedSnapshot): void;
  /** The tracks laid and not yet faded away, the oldest first. */
  segments(): readonly TrackSegment[];
  /** Changes whenever the tracks laid do, so that whoever draws them knows to draw them again. */
  readonly revision: number;
  /** Forgets every track, for a Campaign loaded in place of the last. */
  clear(): void;
}

/** The game-minutes tracks take to fade away: a Lunation, from the data catalogue. */
export const TRACK_FADE_MINUTES = lunationMinutes(catalogue.lunation).lunation;
/**
 * The most stretches kept. A straight drive is a stretch every 50 m, so an
 * Expedition is about twenty, and a Lunation has room for nine at most; past
 * this, with the Rover turning aside all the way, the oldest go first.
 */
export const MOST_TRACK_SEGMENTS = 600;
/** The Rover lays no stretch shorter than this, in metres, however often it is seen. */
const SHORTEST_STRETCH_METRES = 1;
/** A stretch grows no longer than this, in metres, so that tracks fade along their length. */
const LONGEST_STRETCH_METRES = 50;
/** How far off a stretch's line its next step may be, in metres, and still lengthen it. */
const STRAIGHT_WITHIN_METRES = 0.05;
/** A stretch isn't lengthened by tracks laid more than this many game-minutes after it. */
const LENGTHEN_WITHIN_MINUTES = 60;

const STAGES: readonly ExpeditionStage[] = [
  "boarding",
  "driving-out",
  "away",
  "driving-back",
  "unloading",
];

/** A stretch as it is kept, which grows while the Rover drives straight on. */
interface Stretch {
  from: GroundPosition;
  to: GroundPosition;
  laidAtMinute: number;
}

/** How far an Expedition's tracks have been laid. */
interface Trail {
  /** The stage it was last seen at, by its place in the order. */
  stage: number;
  /**
   * Where its tracks reach, or before it sets off, where the Rover stands.
   * Undefined for one first seen already on its way, in a Campaign just
   * loaded, until where it set off from is worked out.
   */
  reach: GroundPosition | undefined;
  /** The stretch its tracks end with, to lengthen while it drives straight on. */
  tip: Stretch | undefined;
  exitPoint: GroundPosition | undefined;
  returnSpot: GroundPosition | undefined;
  /** The game-minute it left the map, once it has. */
  leftAtMinute: number | undefined;
  /** Whether its tracks out reach the map edge, and its tracks back the stockpile. */
  out: boolean;
  back: boolean;
}

/** How clear tracks laid at one game-minute still are at another: from 1 down to 0 over a Lunation. */
export function trackStrength(laidAtMinute: number, nowMinute: number): number {
  return Math.min(
    Math.max(1 - (nowMinute - laidAtMinute) / TRACK_FADE_MINUTES, 0),
    1,
  );
}

/** The ground every Structure in a Snapshot covers: its footprint, standing, planned or being dismantled. */
export function coveredGround(cover: TrackCover): CoveredGround[] {
  return [
    ...cover.structures,
    ...cover.constructions,
    ...cover.dismantlings,
  ].map(({ position, structureTypeId }) => ({
    position,
    radiusMetres:
      findStructureType(structureTypeId)?.footprintRadiusMetres ?? 0,
  }));
}

/**
 * The tracks to draw now: each stretch that hasn't faded away, cut to what
 * lies clear of the covered ground, with how clear it still is.
 */
export function trackPieces(
  segments: readonly TrackSegment[],
  nowMinute: number,
  covered: readonly CoveredGround[],
): TrackPiece[] {
  const pieces: TrackPiece[] = [];
  for (const segment of segments) {
    const strength = trackStrength(segment.laidAtMinute, nowMinute);
    if (strength <= 0) continue;
    for (const [start, end] of clearOf(segment, covered)) {
      pieces.push({
        from: along(segment, start),
        to: along(segment, end),
        strength,
      });
    }
  }
  return pieces;
}

export function createRoverTracks(): RoverTracks {
  let segments: Stretch[] = [];
  const trails = new Map<string, Trail>();
  // Where each Rover stood when last seen at the base, to lay its tracks from.
  const stood = new Map<string, GroundPosition>();
  let revision = 0;
  let fadedAtMinute: number | undefined;

  /** Lays tracks from where a trail reaches to a point, stamped with when the Rover drove them. */
  const lay = (
    trail: Trail,
    to: GroundPosition,
    atMinute: number,
    map: TrackedSnapshot["map"],
  ): void => {
    const from = trail.reach;
    if (from === undefined) {
      trail.reach = to;
      return;
    }
    // Too short to show: wait until it has gone further.
    if (distance(from, to) < SHORTEST_STRETCH_METRES) return;
    trail.reach = to;
    const onMap = cutToMap(from, to, map);
    if (onMap === undefined) {
      trail.tip = undefined;
      return;
    }
    const { tip } = trail;
    if (tip !== undefined && lengthens(tip, onMap, atMinute)) {
      tip.to = onMap.to;
    } else {
      const stretch = { ...onMap, laidAtMinute: atMinute };
      segments.push(stretch);
      trail.tip = stretch;
      if (segments.length > MOST_TRACK_SEGMENTS) {
        segments = segments.slice(segments.length - MOST_TRACK_SEGMENTS);
      }
    }
    revision++;
  };

  /** Lays what is left of the tracks out, to where it left the map, once it has. */
  const layOut = (
    trail: Trail,
    nowMinute: number,
    map: TrackedSnapshot["map"],
  ): void => {
    if (trail.out) return;
    trail.out = true;
    const { exitPoint } = trail;
    if (exitPoint === undefined) return;
    trail.reach ??= setOffPoint(trail, exitPoint, map);
    lay(trail, exitPoint, trail.leftAtMinute ?? nowMinute, map);
    trail.reach = exitPoint;
  };

  /** Lays an Expedition's tracks as far as a Snapshot shows it has got. */
  const follow = (
    trail: Trail,
    expedition: ExpeditionSnapshot,
    rover: GroundPosition,
    nowMinute: number,
    map: TrackedSnapshot["map"],
  ): void => {
    trail.stage = STAGES.indexOf(expedition.stage);
    trail.exitPoint = expedition.exitPoint ?? trail.exitPoint;
    trail.returnSpot = expedition.returnSpot ?? trail.returnSpot;
    if (expedition.returnsAtMinute !== undefined) {
      trail.leftAtMinute = Math.min(
        expedition.returnsAtMinute - expedition.awayMinutes,
        nowMinute,
      );
    }
    switch (expedition.stage) {
      case "boarding":
        // Where the Rover stands until the Robot sets off in it.
        trail.reach = rover;
        stood.set(expedition.roverId, rover);
        return;
      case "driving-out":
        trail.reach ??= setOffPoint(trail, rover, map);
        lay(trail, rover, nowMinute, map);
        return;
      case "away":
        layOut(trail, nowMinute, map);
        return;
      case "driving-back":
        layOut(trail, nowMinute, map);
        lay(trail, rover, nowMinute, map);
        return;
      case "unloading":
        layOut(trail, nowMinute, map);
        if (!trail.back) lay(trail, rover, nowMinute, map);
        trail.back = true;
        return;
    }
  };

  /** Lays the rest of the tracks of an Expedition that is over since it was last seen. */
  const finish = (
    trail: Trail,
    nowMinute: number,
    map: TrackedSnapshot["map"],
  ): void => {
    // Called off before the Robot set off in the Rover: it left none.
    if (trail.exitPoint === undefined) return;
    layOut(trail, nowMinute, map);
    if (!trail.back && trail.returnSpot !== undefined) {
      lay(trail, trail.returnSpot, nowMinute, map);
    }
  };

  return {
    record(snapshot) {
      const nowMinute = snapshot.clock.elapsedMinutes;
      for (const rover of snapshot.rovers) {
        const expedition =
          snapshot.expedition?.roverId === rover.id
            ? snapshot.expedition
            : undefined;
        let trail = trails.get(rover.id);
        // Seen at an earlier stage than the last, it is another Expedition,
        // and the last is over.
        if (
          trail !== undefined &&
          (expedition === undefined ||
            STAGES.indexOf(expedition.stage) < trail.stage)
        ) {
          finish(trail, nowMinute, snapshot.map);
          trails.delete(rover.id);
          trail = undefined;
        }
        if (expedition === undefined) {
          stood.set(rover.id, rover.position);
          continue;
        }
        if (trail === undefined) {
          trail = {
            stage: 0,
            reach: stood.get(rover.id),
            tip: undefined,
            exitPoint: undefined,
            returnSpot: undefined,
            leftAtMinute: undefined,
            out: false,
            back: false,
          };
          trails.set(rover.id, trail);
        }
        follow(trail, expedition, rover.position, nowMinute, snapshot.map);
      }
      if (fadedAtMinute !== nowMinute) {
        fadedAtMinute = nowMinute;
        const left = segments.filter(
          (segment) => trackStrength(segment.laidAtMinute, nowMinute) > 0,
        );
        if (left.length !== segments.length) {
          segments = left;
          revision++;
        }
      }
    },
    segments() {
      return segments;
    },
    get revision() {
      return revision;
    },
    clear() {
      if (segments.length > 0) revision++;
      segments = [];
      trails.clear();
      stood.clear();
      fadedAtMinute = undefined;
    },
  };
}

/**
 * Where a Rover is taken to have set off from when nobody saw it, as in a
 * Campaign just loaded: it drives straight out to the map edge, so from
 * straight in from where it leaves the map, level with where it will stop
 * beside the stockpile on its way back. One that is nearer the edge than that
 * has yet to lay any tracks that are known.
 */
function setOffPoint(
  trail: Trail,
  rover: GroundPosition,
  map: TrackedSnapshot["map"],
): GroundPosition {
  const { exitPoint, returnSpot } = trail;
  if (exitPoint === undefined || returnSpot === undefined) return rover;
  const from =
    Math.abs(exitPoint.x) > map.widthMetres / 2
      ? { x: returnSpot.x, y: exitPoint.y }
      : { x: exitPoint.x, y: returnSpot.y };
  return distance(from, exitPoint) > distance(rover, exitPoint) ? from : rover;
}

/** Whether a stretch laid now runs straight on from a trail's last, and may be added to it. */
function lengthens(
  tip: TrackSegment,
  next: { readonly from: GroundPosition; readonly to: GroundPosition },
  atMinute: number,
): boolean {
  const since = atMinute - tip.laidAtMinute;
  if (since < 0 || since > LENGTHEN_WITHIN_MINUTES) return false;
  if (distance(tip.to, next.from) > 1e-6) return false;
  if (distance(tip.from, next.to) > LONGEST_STRETCH_METRES) return false;
  const length = distance(tip.from, tip.to);
  const ahead = {
    x: (tip.to.x - tip.from.x) / length,
    y: (tip.to.y - tip.from.y) / length,
  };
  const step = { x: next.to.x - tip.to.x, y: next.to.y - tip.to.y };
  return (
    step.x * ahead.x + step.y * ahead.y > 0 &&
    Math.abs(step.x * ahead.y - step.y * ahead.x) <= STRAIGHT_WITHIN_METRES
  );
}

/** The part of a line that lies on the base map, or undefined if none does. */
function cutToMap(
  from: GroundPosition,
  to: GroundPosition,
  map: TrackedSnapshot["map"],
): { from: GroundPosition; to: GroundPosition } | undefined {
  let start = 0;
  let end = 1;
  // Each edge in turn cuts the line down to what is inside it.
  const cut = (delta: number, room: number): boolean => {
    if (delta === 0) return room >= 0;
    const at = room / delta;
    if (delta < 0) start = Math.max(start, at);
    else end = Math.min(end, at);
    return start < end;
  };
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const halfWidth = map.widthMetres / 2;
  const halfDepth = map.depthMetres / 2;
  if (
    !cut(-dx, from.x + halfWidth) ||
    !cut(dx, halfWidth - from.x) ||
    !cut(-dy, from.y + halfDepth) ||
    !cut(dy, halfDepth - from.y)
  ) {
    return undefined;
  }
  const line = { from, to };
  return { from: along(line, start), to: along(line, end) };
}

/**
 * The parts of a stretch that lie clear of all the covered ground, each as
 * the shares of the way along it where it starts and ends.
 */
function clearOf(
  segment: { readonly from: GroundPosition; readonly to: GroundPosition },
  covered: readonly CoveredGround[],
): (readonly [number, number])[] {
  const dx = segment.to.x - segment.from.x;
  const dy = segment.to.y - segment.from.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return [];
  // The shares of the way along it that lie under each circle of ground.
  const hidden: [number, number][] = [];
  for (const { position, radiusMetres } of covered) {
    const fx = segment.from.x - position.x;
    const fy = segment.from.y - position.y;
    const half = fx * dx + fy * dy;
    const root =
      half * half - lengthSquared * (fx * fx + fy * fy - radiusMetres ** 2);
    if (root <= 0) continue;
    const spread = Math.sqrt(root);
    const enters = (-half - spread) / lengthSquared;
    const leaves = (-half + spread) / lengthSquared;
    if (leaves > 0 && enters < 1) hidden.push([enters, leaves]);
  }
  if (hidden.length === 0) return [[0, 1]];
  hidden.sort((one, other) => one[0] - other[0]);
  const clear: (readonly [number, number])[] = [];
  let from = 0;
  for (const [enters, leaves] of hidden) {
    if (enters > from) clear.push([from, Math.min(enters, 1)]);
    from = Math.max(from, leaves);
    if (from >= 1) break;
  }
  if (from < 1) clear.push([from, 1]);
  return clear;
}

/** The point a share of the way along a line. */
function along(
  line: { readonly from: GroundPosition; readonly to: GroundPosition },
  share: number,
): GroundPosition {
  return {
    x: line.from.x + (line.to.x - line.from.x) * share,
    y: line.from.y + (line.to.y - line.from.y) * share,
  };
}

function distance(from: GroundPosition, to: GroundPosition): number {
  return Math.hypot(to.x - from.x, to.y - from.y);
}
