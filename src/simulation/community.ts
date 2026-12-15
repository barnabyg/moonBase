import { facilities, benefit, seats, facility } from "../catalogue/community";
import type { WellbeingFactor } from "./wellbeing";
import type { CampaignState } from "./campaign";

function atHome(p: import("./crew").Resident) {
  return !p.fieldRoverId && !p.visitor;
}
/** All four queues follow the same roster order, so overlapping seats count once. */
export function communityCoverage(
  state: CampaignState,
  staffed: Pick<ReadonlySet<string>, "size" | "has">,
) {
  const people = (state.crew?.residents ?? []).filter(atHome);
  const services = facilities.map((spec) => {
    const rooms = state.structures.filter((s) => s.structureTypeId === spec.id);
    const capacity = rooms.filter((s) => staffed.has(s.id)).length * seats;
    const served = Math.min(people.length, capacity);
    const idle = rooms.find((s) => !staffed.has(s.id));
    const action =
      served === people.length
        ? undefined
        : !idle
          ? "Build " + spec.label + " under Life Support."
          : idle.conditionPercent <= 0
            ? "Prioritise repair in Base."
            : idle.switchedOff
              ? "Switch on in Base."
              : !idle.powered
                ? "Restore power to this room."
                : "Assign one " +
                  spec.specialism +
                  ". Check shift time, reservations and workplace limits.";
    return { ...spec, served, capacity, action };
  });
  const served = (id: string) => services.find((s) => s.id === id)?.served ?? 0;
  const together = Math.min(served("dining-hall"), served("recreation-room"));
  return { population: people.length, services, together };
}

export function roomBenefits(
  state: CampaignState,
  staffed: Pick<ReadonlySet<string>, "size" | "has">,
) {
  const factors = new Map<string, WellbeingFactor[]>();
  if (!staffed.size) return factors;
  for (const site of state.structures) {
    if (!staffed.has(site.id)) continue;
    const room = facility(site.structureTypeId);
    if (!room) continue;
    let available: number = seats;
    for (const p of state.crew?.residents ?? []) {
      if (!atHome(p)) continue;
      const list = factors.get(p.id) ?? [];
      if (list.some((f) => f.label === room.label)) continue;
      list.push({ label: room.label, points: benefit, remedy: "" });
      factors.set(p.id, list);
      if (!--available) break;
    }
  }
  return factors;
}
