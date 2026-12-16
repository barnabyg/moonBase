import { catalogue } from "../catalogue";
import {
  cropYield,
  findStructureType,
  type CropMode,
  type Snapshot,
  type StructureSnapshot,
} from "../simulation";
import { setText } from "./dom";
import { formatMoment, plural } from "./format";
import type { ChoiceResult } from "./refusal";
import type { StructureChoices } from "./structure-controls";

const kg = (n: number) => `${Number(n.toFixed(2))} kg`;

export function createCropControls(
  id: string,
  campaign: StructureChoices,
  showResult: (result: ChoiceResult) => void,
) {
  const element = document.createElement("div");
  element.className = "vault-controls";
  const wellbeing = catalogue.crew.wellbeing;
  const benefits = {
    staple: "Highest yield. No variety bonus.",
    fresh: `Store some for +${wellbeing.varietyBonus} wellbeing target for ${wellbeing.varietyDays} Earth Days.`,
    experimental:
      "Store some for 1 crop evidence. Spend in Research Tasks → Staffed projects → Cultivation trials. No variety bonus.",
    science: "No food, nutrients or dietary effect.",
  };
  const stores = document.createElement("div");
  const details = document.createElement("div");
  const recovery = document.createElement("div");
  const plan = document.createElement("div");
  const select = document.createElement("select");
  select.className = "panel-button";
  select.setAttribute("aria-label", "Round to grow");
  for (const mode of ["staple", "fresh", "experimental", "science"])
    select.add(new Option(mode.charAt(0).toUpperCase() + mode.slice(1), mode));
  const selected = () => select.value as CropMode;
  function button(label: string, action: () => ChoiceResult) {
    const control = document.createElement("button");
    control.type = "button";
    control.className = "panel-button";
    control.textContent = label;
    control.addEventListener("click", () => {
      showResult(action());
    });
    return control;
  }
  const fit = button("Fit kit", () => campaign.fitCropKit(id));
  let confirm = false;
  function reset() {
    confirm = false;
    now.textContent = "Change now";
  }
  const now = button("Change now", () => {
    const result = campaign.chooseCrop(
      id,
      selected(),
      confirm ? "confirm" : "now",
    );
    if (!result.ok) {
      confirm = true;
      now.textContent = "Lose round and change";
    } else reset();
    return result;
  });
  const next = button("Next round", () => {
    reset();
    return campaign.chooseCrop(id, selected(), "next");
  });
  select.addEventListener("change", reset);
  element.append(stores, fit, details, select, next, now, plan, recovery);
  return {
    element,
    update({ food }: Snapshot, s: StructureSnapshot) {
      const type = findStructureType(s.structureTypeId);
      if (!type?.growing) return;
      const { crop, harvest } = s;
      fit.hidden = !!crop;
      details.hidden =
        select.hidden =
        next.hidden =
        now.hidden =
        plan.hidden =
          !crop;
      setText(
        stores,
        crop
          ? `Growing ${crop.mode === "science" ? "Science" : crop.mode}${crop.next ? ", then " + crop.next : ""} · ${plural(food.nutrients, "pack")} of nutrients · Harvested locally ${kg(food.harvestedKilograms)}${food.recentVarieties.length ? " · Recent: " + food.recentVarieties.join(", ") : ""} · Crop evidence ${food.cropEvidence}${food.varietyUntil ? " · Dietary variety until " + formatMoment(food.varietyUntil) : ""}`
          : `Science · ${plural(food.kits, "cultivation kit")}. Import a kit and nutrients in Launch manifest under Supplies to grow food.`,
      );
      recovery.hidden = !food.available && !crop;
      const rules = catalogue.food.recovery;
      const bin = food.recovery;
      const status = !crop
        ? "Fit kit to process waste using the building's existing power and water."
        : food.nutrients >= rules.packLimit
          ? "Store full. Sow another crop to resume."
          : !bin.running
            ? "Restore water and power and switch on a fitted building."
            : bin.wasteKg + 1e-9 < rules.batchKg
              ? "Waiting for more Crew meals."
              : plural(bin.running, "processor") + " running.";
      setText(
        recovery,
        `Organic waste ${kg(bin.wasteKg)} / ${rules.wasteCapacityKg} kg · ${kg(bin.overflowKg)} overflow. ${rules.wasteFraction * 100}% of Crew meals. ${rules.batchKg} kg waste yields 1 pack (4 kg) · 1 kg lost. ${bin.minutes}/${rules.batchMinutes} min · Recovered ${plural(bin.packsMade, "pack")} · Stops at ${rules.packLimit} in stock. ${status}`,
      );
      if (!crop) return;
      const mode = selected();
      const dates = s.cropDates;
      const packs = dates?.packs ?? 1;
      const preview =
        mode !== "science" && mode !== crop.mode && dates?.immediate
          ? ` If changed now, harvest ${formatMoment(dates.immediate)}.${s.growingMinutes && dates.queued ? " Next round harvest " + formatMoment(dates.queued) + "." : ""} Assumes a botanist available at sowing and daily, steady supplies, rations and Condition.`
          : "";
      const output =
        mode === "science"
          ? `${type.growing.science} Science in ${type.growing.lengthHours} h`
          : `${cropYield(type.id, mode) * packs} kg food in ${catalogue.food.cropDays} days · ${plural(packs, "pack")} · 1 botanist per day`;
      setText(
        details,
        `${output} · ${type.recipes?.[0]?.inputs[0]?.kilogramsPerHour} kg water/h · ${type.power.daylightDrawKilowatts}/${type.power.nightDrawKilowatts} kW day/Night. ${benefits[mode]}${preview} Next round preserves progress.${mode !== "science" && food.nutrients < packs ? " Need more nutrients for the next sowing. Wait for recovery or import Nutrients under Supplies." : ""}`,
      );
      if (!harvest) {
        setText(plan, "");
        return;
      }
      const { atMinute, needs, before, shortfall, kilograms, lost } = harvest;
      setText(
        plan,
        [
          needs ?? "",
          `If staffed and supplied at current rations and Condition, harvest ${formatMoment(atMinute)}. Before harvest ${kg(before)} food from current stocks. Yield ${kg(kilograms)}, overflow ${kg(lost)}.`,
          shortfall > 0
            ? `Import ${kg(shortfall)} more food or review rations.`
            : "",
          lost > 0 ? "Import a Food store." : "",
        ].join(" "),
      );
    },
  };
}
