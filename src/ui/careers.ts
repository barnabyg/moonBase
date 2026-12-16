import { wellbeingDetail } from "./wellbeing";
import { catalogue } from "../catalogue";
import {
  bonusPercent,
  medicalRemoval,
  removalDose,
  type Snapshot,
} from "../simulation";
import { setText } from "./dom";
import { formatMoment } from "./format";

type Crew = Snapshot["crew"];
type Person = Crew["candidates"][number];

export function careerCard() {
  const element = document.createElement("details");
  element.className = "crew-career";
  const summary = document.createElement("summary");
  const rate = document.createElement("p");
  const wellbeing = document.createElement("p");
  const dose = document.createElement("p");
  const advice = document.createElement("p");
  const history = document.createElement("ol");
  element.append(summary, rate, wellbeing, dose, advice, history);
  let previous = "";
  function update(
    p: Person,
    status: string,
    resident?: Crew["residents"][number],
    half = false,
    landing?: number,
  ) {
    const events = p.history ?? [];
    const key = JSON.stringify(events);
    if (key !== previous) {
      previous = key;
      history.replaceChildren(
        ...events.map((e) => {
          const row = document.createElement("li");
          row.textContent = formatMoment(e.atMinute) + " · " + e.event;
          return row;
        }),
      );
    }
    const current = p.doseMillisieverts ?? 0;
    const limit = catalogue.radiation.doseLimitMillisieverts;
    // Never show a removal or fatal threshold before it is reached.
    function reading(decimals: 0 | 1) {
      const scale = 10 ** decimals;
      if (current > 0 && current < 1 / scale) return "<" + String(1 / scale);
      return (Math.floor(current * scale) / scale).toFixed(decimals);
    }
    setText(summary, "Career · " + p.name + " · " + reading(0) + " mSv");
    const rules = catalogue.crew;
    const ration = half ? rules.halfRationWorkFactor : 1;
    const modifier =
      resident?.workFactor === 0
        ? " · off duty (0%)"
        : resident
          ? " · " +
            String(100 + bonusPercent(p)) +
            "% × " +
            String(100 * ration) +
            "% ration factor × " +
            String(100 * resident.wellbeing.workFactor) +
            "% wellbeing factor = " +
            String(Number((resident.workFactor * 100).toFixed(2))) +
            "% work rate"
          : "";
    setText(
      rate,
      [
        [p.specialism, ...(p.qualifications ?? [])].join(", "),
        status,
        String(p.work?.productiveMinutes ?? 0) + " productive min",
        String(p.experienceDays) + " completed shifts",
        "+" +
          String(bonusPercent(p)) +
          "% experience (" +
          String(rules.maxExperiencePercent) +
          "% cap)" +
          modifier,
      ].join(" · "),
    );
    wellbeing.hidden = !resident;
    setText(wellbeing, resident ? wellbeingDetail(resident.wellbeing) : "");
    const forecast = resident?.radiation;
    setText(
      dose,
      [
        "Radiation Dose " + reading(1) + " / " + String(limit) + " mSv",
        forecast &&
          forecast.shielding +
            " · " +
            String(Number(forecast.millisievertsPerEarthDay.toFixed(4))) +
            " mSv/day",
        forecast && "Limit " + formatMoment(forecast.limitAtMinute),
        forecast &&
          "Last safe return · send by " +
            formatMoment(forecast.lastSafeReturnAtMinute),
      ]
        .filter(Boolean)
        .join(" · "),
    );
    const e = p.exposure;
    setText(
      advice,
      [
        resident &&
          "Forecast assumes the rest of this shift, then shelter and announced Solar Particle Events.",
        medicalRemoval(p)
          ? resident
            ? landing !== undefined &&
              forecast &&
              landing > forecast.lastSafeReturnAtMinute
              ? "Off duty permanently. The Lander cannot return in time at this dose rate."
              : landing !== undefined
                ? "Off duty permanently. Choose Return under Imports at landing."
                : "Off duty permanently. Choose Return under Imports and send the Lander."
            : "No further lunar duty."
          : resident
            ? "Medical removal at " + String(removalDose) + " mSv."
            : "",
        e?.danger,
        e?.foodDebt
          ? "Food deficit " + String(Math.ceil(e.foodDebt)) + " min"
          : "",
        e?.waterDebt
          ? "Water deficit " + String(Math.ceil(e.waterDebt)) + " min"
          : "",
        e?.airUsed
          ? "Emergency air used " + String(Math.ceil(e.airUsed)) + " min"
          : "",
        resident && !medicalRemoval(p) && !resident.workFactor
          ? p.treatment
            ? "Off duty from " +
              p.treatment.cause +
              ". See Medical care in Crew jobs."
            : "Restore full supplies to recover."
          : "",
      ]
        .filter(Boolean)
        .join(" · "),
    );
  }
  return { element, update };
}
