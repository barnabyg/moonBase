import {
  catalogue,
  type StructureType,
  type ComponentCount,
} from "../catalogue";
import type { Snapshot, StructureSnapshot } from "../simulation";
import { formatPlant } from "./structure-state";

export function localShare(
  type: StructureType,
  parts: readonly ComponentCount[],
) {
  let local = 0,
    total = 0;
  for (const { componentId, count } of type.components) {
    const mass =
      catalogue.launch.items.find(
        (i) =>
          i.brings.kind === "component" && i.brings.componentId === componentId,
      )?.massKilograms ?? 0;
    const available =
      parts.find((p) => p.componentId === componentId)?.count ?? 0;
    local += Math.min(count, available) * mass;
    total += count * mass;
  }
  return total
    ? `${local} of ${total} kg local (${Math.floor((local * 100) / total)}%). ${total - local} kg imported or unverified.`
    : "";
}

export function fabricationStatus(
  snap: Snapshot,
  s: StructureSnapshot,
  worker: string,
) {
  const count =
    snap.crew.availableLocal.find(
      (p) => p.componentId === "thin-film-solar-panel",
    )?.count ?? 0;
  const state = s.plant?.stoppedFor
    ? (formatPlant(s.plant, s.switchedOff) ?? "Repair the Array works")
    : worker || "Reserve an engineer here or wait for the next shift";
  const hint =
    s.recipeId !== "thin-film-panels" &&
    s.plant?.batch?.recipeId !== "thin-film-panels"
      ? "In Base choose Thin-film solar panels after Materials study and Thin-film solar cells"
      : state;
  return `${hint}. One panel per 6 engineer-hours at full rate and Condition. Supply 4 kW, 24 kg metals and 12 kg silicon. Each replaces an import of 35 kg and $7M. Free local panels · ${count}. Installed so far · ${snap.crew.advancedInstalled}. Build a Solar array with two matching panels and a mast.`;
}
