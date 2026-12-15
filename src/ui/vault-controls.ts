import { catalogue } from "../catalogue";
import {
  survival,
  BERTHS,
  vaultDrawKilowatts,
  type Snapshot,
  type StructureSnapshot,
} from "../simulation";
import { setText } from "./dom";
import type { ChoiceResult } from "./refusal";
import type { StructureChoices } from "./structure-controls";
import { isHome } from "./structure-state";

function duration(minutes: number) {
  const n = Math.max(0, Math.floor(minutes));
  return [
    n >= 1440 ? String(Math.floor(n / 1440)) + "d" : "",
    n % 1440 >= 60 ? String(Math.floor((n % 1440) / 60)) + "h" : "",
    n % 60 || !n ? String(n % 60) + "m" : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function emergencyReport(snapshot: Snapshot, structure: StructureSnapshot) {
  const { crew, food } = snapshot;
  const half = crew.halfRations;
  const days =
    (food.kilograms /
      (catalogue.food.perResidentDayKilograms * crew.residents.length)) *
    (half ? 2 : 1);
  const backup = structure.vault?.backupMinutes ?? survival.backup;
  const groups = new Map<string, string[]>();
  for (const person of crew.residents) {
    if (person.vaultId !== structure.id) continue;
    const e = person.exposure;
    const water = e?.waterDebt ?? 0;
    const hunger = e?.foodDebt ?? 0;
    const air = survival.air - (e?.airUsed ?? 0);
    const threats = [];
    if (!structure.powered || e?.airShort)
      threats.push({
        minutes:
          air + (structure.conditionPercent > 0 && !e?.airShort ? backup : 0),
        cause: "air",
        fatal: true,
      });
    if (e?.waterShort)
      threats.push({
        minutes:
          (water >= survival.waterIncapacity
            ? survival.waterDeath
            : survival.waterIncapacity) - water,
        cause: "water",
        fatal: water >= survival.waterIncapacity,
      });
    if (half || !food.kilograms) {
      const remaining =
        (hunger >= survival.foodIncapacity
          ? survival.foodDeath
          : survival.foodIncapacity) - hunger;
      threats.push({
        minutes: remaining + Math.min(remaining, (days * survival.day) / 2),
        cause: "food",
        fatal: hunger >= survival.foodIncapacity,
      });
    }
    const first = threats.sort((a, b) => a.minutes - b.minutes)[0];
    const line = [
      person.workFactor === 0 ? "Unable to work" : "",
      first
        ? (first.fatal ? "death" : "unable to work") +
          " in " +
          duration(first.minutes) +
          " (" +
          first.cause +
          ")"
        : "",
      air < survival.air ? "air left " + duration(air) : "",
      hunger ? "food deficit " + duration(hunger) : "",
      water ? "water deficit " + duration(water) : "",
      e?.danger ?? "",
    ]
      .filter(Boolean)
      .join(" / ");
    if (line) {
      const names = groups.get(line) ?? [];
      names.push(person.name);
      groups.set(line, names);
    }
  }
  return [
    "Backup " +
      duration(backup) +
      " / " +
      String(Number(food.kilograms.toFixed(2))) +
      " kg / " +
      String(Number(days.toFixed(2))) +
      " days of food",
    half
      ? "All Crew at 75% work. Full rations heal the deficit one day per day."
      : "Half rations for all Crew double food time at 75% work. Each day adds half a day of deficit.",
    ...Array.from(groups, ([issue, names]) => names.join(", ") + " - " + issue),
  ].join("\n");
}

export function createVaultControls(
  id: string,
  campaign: StructureChoices,
  showResult: (result: ChoiceResult) => void,
) {
  const element = document.createElement("div");
  element.className = "vault-controls";
  const status = document.createElement("div");
  const stores = document.createElement("div");
  const preview = document.createElement("div");
  const selector = document.createElement("select");
  selector.className = "panel-button";
  selector.setAttribute("aria-label", "Trial berths");
  for (let count = 1; count <= BERTHS; count++) {
    selector.add(
      new Option(`${count} ${count === 1 ? "berth" : "berths"}`, String(count)),
    );
  }
  function button(text: string, choose: () => ChoiceResult) {
    const control = document.createElement("button");
    control.type = "button";
    control.className = "panel-button";
    control.textContent = text;
    control.addEventListener("click", () => {
      showResult(choose());
    });
    return control;
  }
  const refill = button("Refill stores", () => campaign.refillVault(id));
  refill.title =
    "Transfer available oxygen and water above the protected reserve.";
  const connect = button("Connect power", () => campaign.connectVault(id));
  const test = button("Test load", () =>
    campaign.testVault(id, Number(selector.value)),
  );
  const stop = button("Stop test", () => campaign.testVault(id, 0));
  const report = document.createElement("div");
  report.className = "vault-emergency";
  let half = false;
  const ration = button("Half rations", () => campaign.setHalfRations(!half));
  element.append(
    status,
    report,
    ration,
    stores,
    preview,
    connect,
    selector,
    test,
    stop,
    refill,
  );

  let refresh: () => void;
  selector.addEventListener("change", () => {
    refresh();
  });
  function update(snapshot: Snapshot, structure: StructureSnapshot) {
    refresh = () => {
      update(snapshot, structure);
    };
    const { vault } = structure;
    if (!vault) return;
    half = snapshot.crew.halfRations;
    report.hidden = ration.hidden = !vault.occupiedBerths;
    if (vault.occupiedBerths) {
      setText(ration, half ? "Full rations" : "Half rations");
      setText(report, emergencyReport(snapshot, structure));
    }
    const network = snapshot.power.networks.find((n) =>
      n.structureIds.includes(id),
    );
    const power = network?.vaultNetwork;
    const testing = vault.trialBerths > 0;
    const active = testing || vault.occupiedBerths > 0;
    const draw = vaultDrawKilowatts(vault.occupiedBerths || vault.trialBerths);
    const mode = active
      ? `${testing ? "Testing" : "Occupied"} · ${draw} kW${structure.powered ? "" : " · no power"}`
      : "Dormant · 0 kW";
    setText(
      status,
      `${vault.occupiedBerths} of ${BERTHS} occupied · ${vault.bookedBerths} booked · ${mode}${vault.passed ? " · Berth check passed" : ""}`,
    );
    const kg = (value: number) =>
      value.toLocaleString("en-GB", { maximumFractionDigits: 2 });
    setText(
      stores,
      `Protected · ${kg(vault.oxygenKilograms)} kg oxygen · ${kg(vault.waterKilograms)} kg water`,
    );
    const broken = structure.conditionPercent <= 0;
    refill.hidden = broken;
    connect.hidden =
      power?.connected === true || vault.connectedRequested || broken;
    stop.hidden = !testing;
    selector.hidden = test.hidden = active || !power?.connected || broken;
    if (testing) selector.value = String(vault.trialBerths);
    if (broken || !network || !power?.connected) {
      setText(
        preview,
        broken
          ? "Repair the Broken vault."
          : vault.connectedRequested
            ? "Waiting for a Robot to connect power. Build a working array or battery if needed."
            : "Connect power, then choose a trial load.",
      );
      return;
    }
    const trial = active ? draw : vaultDrawKilowatts(Number(selector.value));
    const delta = trial - draw;
    const daylight = snapshot.lunation.part === "daylight";
    const hours = daylight ? snapshot.lunation.minutesRemaining / 60 : 0;
    const nightHours = daylight
      ? catalogue.lunation.nightEarthDays * 24
      : snapshot.lunation.minutesRemaining / 60;
    const atDusk = Math.min(
      network.storageCapacityKilowattHours,
      network.storedKilowattHours + (power.daylightSurplus - delta) * hours,
    );
    const margin = atDusk - (power.nightDraw + delta) * nightHours;
    const warning =
      margin < 0 &&
      network.structureIds.some((other) => isHome(snapshot, other))
        ? " Mission Director at risk."
        : "";
    setText(
      preview,
      `${trial} kW · Night ${margin < 0 ? "shortfall" : "reserve"} ${Math.abs(margin).toFixed(1)} kWh at current rates, optional loads off.${warning}${testing ? " Stop when done." : ""}`,
    );
  }
  return { element, update };
}
