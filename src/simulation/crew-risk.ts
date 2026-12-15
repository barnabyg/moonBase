import type { CampaignState } from "./campaign";
import { catalogue } from "../catalogue";
import type { GameEvent } from "./events";
import { MINUTES_PER_EARTH_DAY as day } from "./clock";
import { expansionForecast } from "./crew-forecast";
export function watchCrewForecast(state: CampaignState, events: GameEvent[]) {
  const crew = state.crew;
  if (!crew) return;
  // An hourly check bounds cost at high speed. Also check sudden changes and landings immediately.
  if (
    state.elapsedMinutes % 60 &&
    crew.forecastWarning !== undefined &&
    !events.length
  )
    return;
  const forecast = expansionForecast(state);
  if (!forecast?.warning) {
    crew.forecastWarning = "";
    return;
  }
  const { threat, relief, warning } = forecast;
  const nutrition = forecast.nutrition;
  const supplyLevels =
    catalogue.lifeSupportStocks[0]?.warningEarthDaysLeft.map((d) => d * day) ??
    [];
  const rationKey = nutrition
    ? [
        nutrition.names,
        nutrition.fatal,
        supplyLevels.filter((limit) => nutrition.minutes <= limit).length,
      ].join("/")
    : "";
  const levels =
    threat?.kind === "power"
      ? catalogue.habitatPowerWarningHoursLeft.map((h) => h * 60)
      : supplyLevels;
  const tier = levels.filter(
    (limit) => threat && threat.minutes <= limit,
  ).length;
  const last = relief.interveneBy === undefined || relief.interveneBy <= day;
  const crop =
    threat?.kind === "food" &&
    forecast.harvest &&
    forecast.harvest.minutes <= threat.minutes;
  const key =
    (threat ? [threat.name, threat.kind, tier, last, !!crop].join("/") : "") +
    (rationKey ? "|" + rationKey : "");
  if (
    crew.forecastWarning !== key &&
    (rationKey || tier || last || state.lander.trip)
  )
    events.push({
      kind: "crew-warning",
      message: warning,
      atMinute: state.elapsedMinutes,
    });
  crew.forecastWarning = key;
}

export function acceptCrewRisk(state: CampaignState) {
  const risk = expansionForecast(state)?.risk;
  if (state.ended || !state.crew || !risk)
    return {
      ok: false,
      message: "There is no editable passenger risk to accept.",
    } as const;
  state.crew.acceptedRisk = risk;
  return { ok: true } as const;
}

export function riskRefusal(state: CampaignState) {
  if (!state.crew?.bookings.length) return undefined;
  const forecast = expansionForecast(state);
  const threat = forecast?.plan.threat;
  if (!forecast?.risk || forecast.accepted || !threat) return undefined;
  return {
    ok: false,
    reason: "crew-risk",
    message:
      threat.name +
      " faces a " +
      threat.kind +
      " shortfall in " +
      String(threat.minutes) +
      " minutes. Review Crew in Launch manifest and choose Accept risk or revise the plan.",
  } as const;
}

// While away there's no second Send. Preview the edit before committing a new risk.
export function editPlan<T extends { ok: boolean }>(
  state: CampaignState,
  edit: (draft: CampaignState) => T,
  accept = false,
) {
  const draft = {
    ...state,
    crew: state.crew && { ...state.crew, acceptedRisk: undefined },
    structures: state.structures.map((s) =>
      s.vault ? { ...s, vault: { ...s.vault } } : s,
    ),
  };
  const result = edit(draft);
  if (!result.ok) return result;
  if (state.lander.trip) {
    const refusal = riskRefusal(draft);
    if (refusal && !accept) return refusal;
    if (refusal) acceptCrewRisk(draft);
  }
  state.crew = draft.crew;
  state.structures = draft.structures;
  state.launchManifest = draft.launchManifest;
  return result;
}
