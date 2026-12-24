import { MINUTES_PER_EARTH_DAY as day } from "./clock";
import type { ExpeditionState } from "./expeditions";
import type { CampaignState } from "./campaign";
import { distance, footprintRadius, type PlacementCheck } from "./construction";
import type { GroundPosition } from "../catalogue";
import { nearestPoweredStructure } from "./power";
import { depositKind } from "./deposits";

const reach = 40;

export function stationPlacement(
  state: CampaignState,
  position: GroundPosition,
): PlacementCheck {
  const deposit = state.deposits.find(
    (d) => distance(d.position, position) <= reach,
  );
  if (!deposit)
    return {
      ok: false,
      reason: "outside-station-reach",
      message:
        "Send a Survey first. Place a field station within 40 m of a known Deposit centre.",
    };
  const source = nearestPoweredStructure(state, position);
  const cable = source
    ? String(
        Math.ceil(
          distance(position, source.position) -
            footprintRadius(source.structureTypeId) -
            footprintRadius("field-station"),
        ),
      ) + " m cable minimum"
    : "Build a power source first";
  return {
    ok: true,
    position,
    stationPreview:
      (depositKind(deposit.kindId)?.label ?? deposit.kindId) +
      " in reach (40 m). " +
      cable +
      ". 1 kW day and night. Regolith cover, 1 vault section, 1 airlock. 1 spare Component per extended visit.",
  };
}

export function needsStation(e: ExpeditionState, minute: number) {
  return (
    !!e.stationId &&
    !e.recalled &&
    e.stage !== "driving-back" &&
    e.stage !== "unloading" &&
    minute < (shelterWindow(e)?.end ?? Infinity)
  );
}

export function nearbyStations(
  state: Pick<CampaignState, "deposits" | "structures">,
  kindId: string,
) {
  const deposit = state.deposits.find((d) => d.kindId === kindId);
  return state.structures.filter(
    (s) =>
      s.structureTypeId === "field-station" &&
      deposit &&
      distance(s.position, deposit.position) <= reach,
  );
}

export function stationFor(state: CampaignState, kindId: string) {
  const stations = nearbyStations(state, kindId);
  const station = stations.find(
    (s) =>
      s.powered &&
      s.conditionPercent > 0 &&
      !state.dismantlings.some((d) => d.id === s.id),
  );
  return station
    ? { id: station.id, message: "Station ready." }
    : {
        id: undefined,
        message: stations.length
          ? "Repair the field station or restore its power."
          : "Build a field station under Science within 40 m of this Deposit.",
      };
}

// The original visit spends one day working between equal drives. A station
// gives the team a second working day with the Rover parked.
export function shelterWindow(e: ExpeditionState) {
  return e.stationId ? fieldWindow(e) : undefined;
}

export function recallMapMinute(e: ExpeditionState, now: number) {
  const window = fieldWindow(e);
  if (!window || !e.returnsAtMinute || !e.awayMinutes) return;
  const elapsed = now - (e.returnsAtMinute - e.awayMinutes);
  return Math.min(e.returnsAtMinute, now + Math.min(elapsed, window.drive));
}

export function fieldWindow(e: ExpeditionState) {
  if (e.recalled || e.stage !== "away" || !e.returnsAtMinute || !e.awayMinutes)
    return;
  const work = e.stationId ? 2 * day : day;
  const drive = Math.floor((e.awayMinutes - work) / 2);
  const start = e.returnsAtMinute - e.awayMinutes + drive;
  return { start, end: start + work, drive };
}

export function sheltered(
  state: CampaignState,
  roverId: string,
  minute: number,
) {
  const e = state.expeditions.find((j) => j.roverId === roverId);
  const window = e && shelterWindow(e);
  return !!window && minute >= window.start && minute < window.end;
}
