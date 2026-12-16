import { qualified } from "../simulation";
import { catalogue } from "../catalogue";
import { plural } from "./format";
import type { Snapshot } from "../simulation";
import { medicalRemoval } from "../simulation";
import { setText } from "./dom";

const { care, survivalMinutes: limits } = catalogue.crew;
export const careAdvice = `Engineers and technicians risk injury each working hour (${100 * care.injuryChancePerHour}%). Illness follows ${plural(care.emergencyAirMinutes / 60, "hour")} of emergency air use, ${plural(limits.waterIncapacity / 1440, "day")} of water deficit or ${plural(limits.foodIncapacity / 1440, "day")} of food deficit. Recovery takes ${plural(care.vaultRecoveryMinutes / 60, "hour")} in the vault or ${plural(care.vaultRecoveryMinutes / care.treatmentSpeed / 60, "hour")} in a staffed bed at full supplies.`;
export function medicalPanel() {
  const element = document.createElement("section");
  element.className = "screen__card";
  element.setAttribute("aria-label", "Medical care");
  const title = document.createElement("h3");
  title.className = "screen__section-title";
  title.textContent = "Medical care";
  const beds = document.createElement("p");
  const advice = document.createElement("p");
  const cases = document.createElement("ul");
  const rows: HTMLElement[] = [];
  const risk = document.createElement("p");
  risk.textContent = careAdvice;
  element.append(title, beds, advice, cases, risk);
  function update({ crew }: Snapshot) {
    element.hidden = !crew.residents.length;
    const {
      medics,
      capacity,
      staffedBeds,
      availableBeds,
      requiredBeds,
      supplies,
      patients,
    } = crew.care;
    const sites = crew.jobs.filter((j) => j.clinical);
    setText(
      beds,
      `Medical kits ${supplies} · ${staffedBeds} supplied beds (${availableBeds} free) · ${requiredBeds} needed for ${crew.care.population} residents at one per ${care.residentsPerBed}. On duty: ${medics.join(", ") || "no medic"}.`,
    );
    const actions = [];
    const available = crew.residents.filter(
      (p) => qualified(p, "medic") && p.availability === "available",
    );
    if (available.length)
      actions.push(
        "Available: " + available.map((p) => p.name).join(", ") + ".",
      );
    if (
      patients.length &&
      (crew.halfRations ||
        patients.some((p) => {
          const e = crew.residents.find((r) => r.id === p.id)?.exposure;
          return e?.airShort || e?.waterShort;
        }))
    )
      actions.push("Restore full food, water and oxygen to resume recovery.");
    if (!sites.length) actions.push("Build an infirmary under Life Support.");
    else if (!sites.some((s) => s.ready))
      actions.push("Restore 1 kW to an intact infirmary.");
    if (!crew.residents.some((p) => qualified(p, "medic")))
      actions.push("Book a medic in Launch manifest.");
    else if (!capacity && sites.some((s) => s.ready))
      actions.push(
        "Set Medics to assign to 1. Check limits and wait for a fit medic to finish resting.",
      );
    if (!supplies || staffedBeds < capacity)
      actions.push(
        `Import medical kits, ${care.kitsPerAdmission} per admission.`,
      );
    else if (capacity && !availableBeds)
      actions.push("Wait for a free bed or staff another infirmary.");
    setText(advice, actions.join(" "));
    while (rows.length > patients.length) rows.pop()?.remove();
    patients.forEach((p, i) => {
      const row = (rows[i] ??= document.createElement("li"));
      if (!row.parentElement) cases.append(row);
      const resident = crew.residents.find((r) => r.id === p.id);
      const result =
        resident && medicalRemoval(resident)
          ? "Removed from duty for Radiation Dose. Return to Earth."
          : `Estimated recovery ${p.minutes} min at this rate with full supplies.`;
      setText(
        row,
        p.name +
          " · " +
          p.cause +
          " · " +
          (p.admitted ? "Infirmary" : "Vault recovery") +
          " · " +
          result,
      );
    });
  }
  return { element, update };
}
