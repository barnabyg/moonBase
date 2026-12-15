import {
  projectComplete,
  catalogue,
  type MilestoneCondition,
} from "../catalogue";
import type { CampaignState } from "./campaign";
import type { CrewSupply } from "./crew-supplies";
import { lunationMinutes } from "./lunation";

export const arrivalMinutes = lunationMinutes(catalogue.lunation).lunation;
export const requiredResidents = catalogue.crew.arrivalResidents;

export function longestShift(state: CampaignState) {
  return Math.max(
    0,
    ...(state.crew?.residents
      .filter((p) => !p.visitor)
      .map((p) => p.work?.productiveMinutes ?? 0) ?? []),
  );
}

export function arrivalReached(
  state: CampaignState,
  goal: Extract<MilestoneCondition, { kind: "arrival" }>["goal"],
) {
  const crew = state.crew;
  switch (goal) {
    case "prepare-berth":
      return state.structures.some((s) => s.vault?.passed);
    case "first-crew":
      return !!crew?.residents.some((p) => !p.visitor);
    case "first-shift":
      return !!crew && longestShift(state) >= catalogue.crew.shiftMinutes;
    case "staff-lab":
      return !!crew?.projects?.some((p) => p.workedMinutes > 0);
    case "first-harvest":
      return (state.food?.harvestedKilograms ?? 0) > 0;
    case "first-discovery":
      return !!crew?.projects?.some((p) =>
        catalogue.crew.projects.some(
          (spec) => !spec.repeatable && projectComplete(spec, p),
        ),
      );
    case "recover-water":
      return (crew?.waterRecovery?.returnedKilograms ?? 0) >= 1;
    case "dozen-lunation":
      return crew?.arrival?.minutes === arrivalMinutes;
  }
}

/** Count supplied minutes, not the instant a twelfth passenger lands. */
export function recordArrival(
  state: CampaignState,
  supplies: Map<string, CrewSupply>,
) {
  const crew = state.crew;
  if (!crew || crew.arrival?.minutes === arrivalMinutes) return;
  if (!crew.arrival && crew.residents.length < requiredResidents) return;
  const present = crew.residents.filter(
    (p) => !p.visitor && p.arrivedAtMinute < state.elapsedMinutes,
  ).length;
  if (!crew.arrival && present < requiredResidents) return;
  const clock = (crew.arrival ??= { minutes: 0 });
  const reason = supplyInterruption(state, supplies, present);
  if (reason) {
    if (clock.minutes || !clock.interruption) clock.interruption = reason;
    clock.minutes = 0;
  } else clock.minutes++;
}

export function supplyInterruption(
  state: CampaignState,
  supplies: Map<string, CrewSupply>,
  present: number,
) {
  const crew = state.crew;
  if (!crew) return "No residents";
  let reason: string | undefined;
  if (crew.casualties?.at(-1)?.atMinute === state.elapsedMinutes)
    reason = "Crew death";
  else if (present < requiredResidents)
    reason = `Fewer than ${requiredResidents} residents`;
  else if (crew.halfRations) reason = "Half rations";
  else
    for (const supply of supplies.values()) {
      if (supply.power)
        reason =
          supply.power === "backup" ? "Backup power" : "Vault power lost";
      else if (supply.oxygen < 1 - 1e-8) reason = "Oxygen shortage";
      else if (supply.water < 1 - 1e-8) reason = "Water shortage";
      else if (supply.food < 1 - 1e-8) reason = "Food shortage";
      if (reason) break;
    }
  return reason;
}
