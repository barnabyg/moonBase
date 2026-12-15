import type { Campaign, Snapshot } from "../simulation";
import { setText } from "./dom";
import { createResilience } from "./resilience";
import { formatShortDuration } from "./format";

type Forecast = NonNullable<Snapshot["crew"]["forecast"]>;
function expected(forecast: Forecast) {
  const flows = Object.entries(forecast.production).flatMap(
    ([id, { perHour, used, next, largest, withoutLargest }]) => {
      if (!next && !used) return [];
      const batch = next
        ? " Next batch " +
          next.kilograms.toFixed(2) +
          " kg in " +
          time(next.minutes) +
          "."
        : "";
      const loss = largest
        ? " Without " +
          largest +
          ", output falls to " +
          withoutLargest.toFixed(2) +
          " kg/h."
        : "";
      return [
        id +
          " " +
          perHour.toFixed(2) +
          " kg/h made, " +
          used.toFixed(2) +
          " kg/h used by Plants." +
          batch +
          loss,
      ];
    },
  );
  const h = forecast.harvest;
  if (h)
    flows.push(
      "If the next crop finishes in " +
        time(h.minutes) +
        ", keep " +
        rounded(h.kept) +
        " kg (" +
        rounded(h.lost) +
        " kg lost). " +
        (h.shortfall > 0
          ? "Short by " + rounded(h.shortfall) + " kg before harvest."
          : rounded(h.before) + " kg before harvest.") +
        " Without it use the stock-only figures above.",
    );
  return flows.length
    ? " If current power, inputs and staffing hold — " + flows.join(" ")
    : "";
}
function time(minutes: number) {
  return minutes < 60 ? String(minutes) + "m" : formatShortDuration(minutes);
}
function rounded(n: number) {
  return String(Number(n.toFixed(2)));
}
function comparison(
  label: string,
  casePlan: Forecast["plan"],
  vaults: string[],
) {
  const { people, lows, foodDays, networks } = casePlan;
  if (!people) return label + " · no residents.";
  const value = (margin: typeof lows.food, unit = "kg") =>
    rounded(margin.value) + " " + unit + " at +" + time(margin.minutes);
  const power = networks
    .map(
      (n) =>
        "Night " +
        rounded(n.nightDraw) +
        " kW on " +
        n.vaultIds
          .map((id) => "Vault " + String(vaults.indexOf(id) + 1))
          .join(", ") +
        " network · low " +
        value(n.low, "kWh"),
    )
    .join(". ");
  const days =
    foodDays === undefined ? "" : rounded(foodDays) + " days of food";
  return (
    label +
    " · " +
    String(people) +
    " Crew · " +
    days +
    ". Lows — food " +
    value(lows.food) +
    ", oxygen " +
    value(lows.oxygen) +
    ", water " +
    value(lows.water) +
    ". " +
    power +
    "."
  );
}

export function createCrewForecast(
  campaign: Pick<Campaign, "acceptCrewRisk" | "resilience">,
  refuse: (message: string | undefined) => void,
) {
  const element = document.createElement("section");
  const resilience = createResilience(campaign);
  element.setAttribute("aria-label", "Expansion forecast");
  const title = document.createElement("h3");
  title.textContent = "Expansion forecast";
  const risk = document.createElement("p");
  risk.className = "launch-manifest__storage-warning";
  const current = document.createElement("p");
  const plan = document.createElement("p");
  const details = document.createElement("p");
  details.className = "launch-manifest__intro";
  const accept = document.createElement("button");
  accept.type = "button";
  accept.className = "screen__button";
  let retry: (() => void) | undefined;
  let request = "";
  function pending(message: string, apply: () => void) {
    retry = apply;
    request = message;
    element.scrollIntoView({ block: "center" });
  }
  function clear() {
    retry = undefined;
  }
  accept.addEventListener("click", () => {
    const apply = retry;
    clear();
    if (apply) {
      apply();
      return;
    }
    const result = campaign.acceptCrewRisk();
    refuse(result.ok ? undefined : result.message);
  });
  element.append(
    title,
    risk,
    accept,
    current,
    plan,
    details,
    resilience.element,
  );
  function update(snapshot: Snapshot) {
    resilience.update(
      snapshot.clock.elapsedMinutes,
      snapshot.crew.residents.length,
    );
    const forecast = snapshot.crew.forecast;
    const locked = snapshot.launchManifest.locked;
    if (locked || !snapshot.lander.legEndsAtMinute) clear();
    element.hidden = !forecast && !retry;
    accept.hidden =
      !retry &&
      (!forecast?.risk ||
        forecast.accepted ||
        !!snapshot.lander.legEndsAtMinute);
    setText(accept, retry ? "Accept risk and apply edit" : "Accept risk");
    const threat = forecast?.plan.threat;
    risk.hidden = !retry && !threat;
    setText(
      risk,
      retry
        ? request
        : threat
          ? (forecast.accepted ? "Risk accepted. " : "") +
            threat.name +
            " · " +
            threat.kind +
            " shortfall in " +
            time(threat.minutes) +
            ". " +
            (threat.backupMinutes !== undefined
              ? "Backup " + time(threat.backupMinutes) + ". "
              : "") +
            forecast.proposedRelief.action
          : "",
    );
    const vaults = snapshot.structures.filter((s) => s.vault).map((s) => s.id);
    const before = forecast?.current.threat;
    setText(
      current,
      forecast
        ? comparison("Current", forecast.current, vaults) +
            (before
              ? " " +
                before.name +
                " · " +
                before.kind +
                " shortfall in " +
                time(before.minutes) +
                "."
              : "")
        : "",
    );
    setText(
      plan,
      forecast ? comparison("With manifest", forecast.plan, vaults) : "",
    );
    const kept = forecast
      ? Object.entries(forecast.plan.delivery)
          .map(([id, kg]) => rounded(kg) + " kg " + id)
          .join(", ")
      : "";
    setText(
      details,
      forecast
        ? "Through +" +
            time(forecast.horizon) +
            " including dawn. " +
            (locked ? "Locked delivery" : "Assumed delivery") +
            " in " +
            time(forecast.landing) +
            " · keep " +
            kept +
            " · " +
            rounded(forecast.plan.overflow) +
            " kg lost. Stock only, at current Condition and loads. Excludes production, future damage and unbooked flights. " +
            (threat ? "" : forecast.proposedRelief.action) +
            expected(forecast) +
            (forecast.nutrition ? " " + forecast.nutrition.warning : "")
        : "",
    );
  }
  return {
    element,
    update,
    pending,
    clear: () => {
      clear();
      resilience.clear();
    },
  };
}
