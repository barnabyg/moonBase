import type { CampaignState } from "./campaign";
import { hostVisitor } from "./crew";
import { editPlan } from "./crew-risk";
import { flight } from "./crew-forecast";
import { readLaunchManifest } from "./launch-manifest";
import { catalogue } from "../catalogue";
import { MINUTES_PER_EARTH_DAY as day } from "./clock";

export function visitDeadline(arrival: number) {
  return arrival + catalogue.crew.visit.days * day;
}
export function previewVisitor(state: CampaignState, vaultId: string) {
  const draft = { ...state };
  const result = editPlan(draft, (plan) => hostVisitor(plan, vaultId));
  if (!result.ok) return result;
  const guest = draft.crew?.bookings.find((p) => p.visitor);
  if (!guest) throw Error("Missing visitor booking");
  const arrival = state.elapsedMinutes + flight(state).landing;
  return {
    ok: true as const,
    name: guest.name,
    berth: guest.berth,
    arrival,
    deadline: visitDeadline(arrival),
    total: readLaunchManifest(draft).costMillionDollars,
  };
}
