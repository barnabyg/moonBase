import type { CampaignState } from "./campaign";
import { MINUTES_PER_EARTH_DAY } from "./clock";
import {
  findStructureType,
  isBroken,
  type StructureState,
} from "./construction";
import { isDueToBeDismantled } from "./dismantling";
import { freeMetals } from "./workshop";
import { addBulk } from "./bulk-resources";
import type { GameEvent } from "./events";

export interface DriverShipment {
  structureId: string;
  productiveMinutes: number;
}

export type DriverResult =
  | { readonly ok: false; readonly message: string }
  | {
      readonly ok: true;
      readonly event: Extract<
        GameEvent,
        {
          kind:
            "mass-driver-section-installed" | "mass-driver-shipment-ordered";
        }
      >;
    };

// The fabricator deals with the whole base. Dismantling a rail cannot reset its schedule.
function cooldown(state: CampaignState, days: number) {
  return state.driverPaidAt === undefined
    ? 0
    : Math.max(
        0,
        state.driverPaidAt +
          days * MINUTES_PER_EARTH_DAY -
          state.elapsedMinutes,
      );
}

function driverStatus(
  state: CampaignState,
  structure: StructureState,
  complete: boolean,
  cooldownMinutes: number,
) {
  if (isDueToBeDismantled(state, structure.id)) return "dismantling";
  if (!complete) return "incomplete";
  if (cooldownMinutes > 0) return "cooldown";
  if (!state.driverShipment) return "ready";
  if (state.driverShipment.structureId !== structure.id) return "busy";
  if (isBroken(structure)) return "broken";
  if (structure.switchedOff) return "off";
  return structure.powered ? "running" : "power";
}

export function readMassDrivers(state: CampaignState) {
  return state.structures.flatMap((structure) => {
    const spec = findStructureType(structure.structureTypeId)?.massDriver;
    if (!spec) return [];
    const sections = structure.driverSections ?? 0;
    const cooldownMinutes = cooldown(state, spec.cooldownEarthDays);
    return [
      {
        structureId: structure.id,
        sections,
        freeKilograms: freeMetals(state),
        shipmentMinutes:
          state.driverShipment?.structureId === structure.id
            ? state.driverShipment.productiveMinutes
            : undefined,
        cooldownMinutes,
        status: driverStatus(
          state,
          structure,
          sections === spec.sectionCount,
          cooldownMinutes,
        ),
      },
    ] as const;
  });
}

export function commitMetals(
  state: CampaignState,
  structureId: string,
  action: "section" | "shipment",
): DriverResult {
  const structure = state.structures.find((s) => s.id === structureId);
  const spec =
    structure && findStructureType(structure.structureTypeId)?.massDriver;
  if (!structure || !spec || isDueToBeDismantled(state, structureId))
    return {
      ok: false,
      message:
        "Choose a commissioned Mass driver that is not being dismantled.",
    };
  const sections = structure.driverSections ?? 0;
  if (action === "section" && sections >= spec.sectionCount)
    return { ok: false, message: "All sections are installed." };
  if (
    action === "shipment" &&
    driverStatus(
      state,
      structure,
      sections === spec.sectionCount,
      cooldown(state, spec.cooldownEarthDays),
    ) !== "ready"
  )
    return {
      ok: false,
      message: "The Mass driver or the orbital fabricator is not ready.",
    };
  const kilograms =
    action === "section" ? spec.sectionKilograms : spec.shipmentKilograms;
  const free = freeMetals(state);
  if (free < kilograms)
    return {
      ok: false,
      message: `Short by ${kilograms - free} kg of free metals.`,
    };
  addBulk(state, "metals", -kilograms);
  const atMinute = state.elapsedMinutes;
  if (action === "section") {
    structure.driverSections = sections + 1;
    return {
      ok: true,
      event: {
        kind: "mass-driver-section-installed",
        structureId,
        atMinute,
        sections: sections + 1,
      },
    };
  }
  structure.powered = false;
  state.driverShipment = { structureId, productiveMinutes: 0 };
  return {
    ok: true,
    event: {
      kind: "mass-driver-shipment-ordered",
      structureId,
      atMinute,
      kilograms,
    },
  };
}

export function runDriver(state: CampaignState, events: GameEvent[]) {
  const order = state.driverShipment;
  if (!order) return;
  const structure = state.structures.find((s) => s.id === order.structureId);
  if (!structure?.powered) return;
  const spec = findStructureType(structure.structureTypeId)?.massDriver;
  if (!spec || ++order.productiveMinutes < spec.productiveHours * 60) return;
  state.fundingMillionDollars += spec.rewardMillions;
  state.driverPaidAt = state.elapsedMinutes;
  state.driverShipment = undefined;
  structure.powered = false;
  events.push({
    kind: "mass-driver-shipment-paid",
    atMinute: state.elapsedMinutes,
    structureId: structure.id,
    earnedMillionDollars: spec.rewardMillions,
  });
}

export function validDrivers(state: CampaignState) {
  const order = state.driverShipment;
  if (
    state.driverPaidAt !== undefined &&
    state.driverPaidAt > state.elapsedMinutes
  )
    return false;
  let matched = false;
  for (const structure of state.structures) {
    const spec = findStructureType(structure.structureTypeId)?.massDriver;
    if (
      structure.driverSections !== undefined &&
      (!spec || structure.driverSections > spec.sectionCount)
    )
      return false;
    if (!order || order.structureId !== structure.id) continue;
    if (
      matched ||
      !spec ||
      structure.driverSections !== spec.sectionCount ||
      isDueToBeDismantled(state, structure.id) ||
      order.productiveMinutes >= spec.productiveHours * 60 ||
      order.productiveMinutes >
        state.elapsedMinutes -
          (state.driverPaidAt === undefined
            ? 0
            : state.driverPaidAt +
              spec.cooldownEarthDays * MINUTES_PER_EARTH_DAY)
    )
      return false;
    matched = true;
  }
  return !order || matched;
}
