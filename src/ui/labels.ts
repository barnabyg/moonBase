import { catalogue, type ResourceRef } from "../catalogue";
import {
  robotNumber,
  roverNumber,
  type ComponentCount,
  type DrivenSubject,
  type ExportLine,
  type MaintenanceSubject,
  type RobotSnapshot,
  type RoverSnapshot,
  findStructureType,
} from "../simulation";
import { formatKilograms, listInWords } from "./format";

// The names of things in the game, from the data catalogue, and lists of
// them in words, shared by the panels and the notifications.

export function stockLabel(stockId: string): string {
  if (stockId === "food") return "Food";
  return (
    catalogue.lifeSupportStocks.find((stock) => stock.id === stockId)?.label ??
    stockId
  );
}

export function structureLabel(structureTypeId: string): string {
  return findStructureType(structureTypeId)?.label ?? structureTypeId;
}

/** Names a bulk resource or life support stock, for example "Regolith" or "Oxygen". */
export function resourceRefLabel(resource: ResourceRef): string {
  return resource.kind === "bulk-resource"
    ? resourceLabel(resource.resourceId)
    : stockLabel(resource.stockId);
}

export function resourceLabel(resourceId: string): string {
  return (
    catalogue.bulkResources.find((resource) => resource.id === resourceId)
      ?.label ?? resourceId
  );
}

/** Names a Research Task, for example "Seismic monitoring". */
export function researchTaskLabel(researchTaskId: string): string {
  return (
    catalogue.researchTasks.find((task) => task.id === researchTaskId)?.label ??
    researchTaskId
  );
}

/**
 * Lists Exports the way a sentence would, for example "40 kg of wafers and
 * 10 kg of circuit boards".
 */
export function formatExportLines(lines: readonly ExportLine[]): string {
  return listInWords(
    lines.map(
      ({ resourceId, kilograms }) =>
        `${formatKilograms(kilograms)} of ${resourceLabel(resourceId).toLowerCase()}`,
    ),
  );
}

export function componentLabel(componentId: string): string {
  return (
    catalogue.componentTypes.find((type) => type.id === componentId)?.label ??
    componentId
  );
}

/**
 * A Component's name in the middle of a sentence, keeping any term the
 * Glossary capitalises, for example "machine tool" or "spare Component".
 */
export function componentInSentence(componentId: string): string {
  const label = componentLabel(componentId);
  return `${label.charAt(0).toLowerCase()}${label.slice(1)}`;
}

/**
 * Names so many of a Component the way a sentence would, in the plural unless
 * there is one, for example "solar panels" or "array mast".
 */
export function componentsInWords(componentId: string, count: number): string {
  return `${componentLabel(componentId).toLowerCase()}${count === 1 ? "" : "s"}`;
}

/** Lists Components the way a sentence would, for example "2 solar panels and 1 array mast". */
export function formatComponents(counts: readonly ComponentCount[]): string {
  return listInWords(
    counts.map(
      ({ componentId, count }) =>
        `${count} ${componentsInWords(componentId, count)}`,
    ),
  );
}

/**
 * What dismantling a Structure gives back, the way a sentence would, for
 * example "2 spare components"; undefined if it gives nothing back.
 */
export function dismantlingReturn(structureTypeId: string): string | undefined {
  const count =
    findStructureType(structureTypeId)?.dismantlingSpareComponents ?? 0;
  return count === 0
    ? undefined
    : formatComponents([
        { componentId: catalogue.maintenance.spareComponentId, count },
      ]);
}

export function machineLabel(machineTypeId: string): string {
  return (
    catalogue.machineTypes.find((type) => type.id === machineTypeId)?.label ??
    machineTypeId
  );
}

/**
 * Names a Robot, for the Base panel and the notifications: "Robot" while
 * it is the only one, otherwise numbered by its id, for example "Robot 2",
 * so that its name never changes. A Robot whose id has no number is
 * numbered by where it comes in the list.
 */
export function robotLabel(
  robotId: string,
  robots: readonly Pick<RobotSnapshot, "id">[],
): string {
  if (robots.length <= 1) return "Robot";
  const number =
    robotNumber(robotId) ??
    robots.findIndex((robot) => robot.id === robotId) + 1;
  return `Robot ${number}`;
}

/**
 * Names a Rover, for the Base panel, the Expeditions screen and the
 * needs-attention list: "Rover" while it is the only one, otherwise numbered
 * by its id, for example "Rover 2", so that its name never changes. A Rover
 * whose id has no number is numbered by where it comes in the list.
 */
export function roverLabel(
  roverId: string,
  rovers: readonly Pick<RoverSnapshot, "id">[],
): string {
  const { label } = catalogue.rover;
  if (rovers.length <= 1) return label;
  const number =
    roverNumber(roverId) ??
    rovers.findIndex((rover) => rover.id === roverId) + 1;
  return `${label} ${number}`;
}

/** Names a Machine or Rover, for example "Excavator" or "Rover". */
export function drivenLabel(subject: DrivenSubject): string {
  return subject.kind === "machine"
    ? machineLabel(subject.machineTypeId)
    : catalogue.rover.label;
}

/** Names what a Maintenance Work Order is for, for example "Solar array" or "Excavator". */
export function subjectLabel(subject: MaintenanceSubject): string {
  return subject.kind === "structure"
    ? structureLabel(subject.structureTypeId)
    : drivenLabel(subject);
}

export { inSentence } from "../catalogue";
