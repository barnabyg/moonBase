import type { StructureType } from "../catalogue";
import type { Snapshot } from "../simulation";
import { setText } from "./dom";
import { formatMillionDollars, formatMoment } from "./format";
import type { ChoiceResult } from "./refusal";
import type { StructureChoices } from "./structure-controls";

type Forecast = Snapshot["massDrivers"][number];

const kg = (amount: number) => amount.toLocaleString("en-US") + " kg";

function availability(driver: Forecast, now: number, power: number): string {
  if (driver.shipmentMinutes !== undefined) {
    const reason =
      driver.status === "off"
        ? "switched off"
        : driver.status === "broken"
          ? "Broken"
          : "waiting for spare power";
    return driver.status === "running"
      ? `Shipping · ${power} kW`
      : `Paused · ${reason} · 0 kW`;
  }
  if (driver.cooldownMinutes > 0)
    return "Next order " + formatMoment(now + driver.cooldownMinutes);
  if (driver.status === "busy") return "Another mass driver is shipping.";
  return "Ready for an order";
}

export function createMassDriverControls(
  id: string,
  rules: NonNullable<StructureType["massDriver"]>,
  power: number,
  campaign: StructureChoices,
  show: (result: ChoiceResult) => void,
) {
  const {
    sectionCount,
    sectionKilograms,
    shipmentKilograms,
    productiveHours,
    rewardMillions,
    cooldownEarthDays,
  } = rules;
  const element = document.createElement("div");
  element.className = "mass-driver";
  const installed = document.createElement("p");
  const terms = document.createElement("p");
  terms.textContent = `Orbital fabricator · ${kg(shipmentKilograms)} of metals for ${formatMillionDollars(rewardMillions)} · ${productiveHours} h at ${power} kW · ${cooldownEarthDays} Earth Days between payment and the next order.`;
  const status = document.createElement("p");
  const stock = document.createElement("p");
  const section = document.createElement("button");
  const order = document.createElement("button");
  for (const button of [section, order]) {
    button.type = "button";
    button.className = "panel-button";
  }
  order.textContent = "Order shipment";
  section.onclick = () => {
    section.disabled = true;
    show(campaign.installMassDriverSection(id));
  };
  order.onclick = () => {
    order.disabled = true;
    show(campaign.orderMassDriverShipment(id));
  };
  element.append(installed, terms, status, stock, section, order);
  return {
    element,
    update(driver: Forecast | undefined, now: number) {
      element.hidden = !driver || driver.status === "dismantling";
      if (!driver || element.hidden) return;
      const { sections, freeKilograms, shipmentMinutes } = driver;
      const building = sections < sectionCount;
      setText(
        installed,
        `${sections}/${sectionCount} sections · ${kg(sections * sectionKilograms)} of ${kg(sectionCount * sectionKilograms)} installed`,
      );
      const cost = building ? sectionKilograms : shipmentKilograms;
      const left = freeKilograms - cost;
      const balance = left < 0 ? `${kg(-left)} short` : `${kg(left)} left`;
      setText(stock, `${kg(freeKilograms)} metals free · ${balance}`);
      stock.hidden = shipmentMinutes !== undefined;
      section.hidden = !building;
      section.disabled = left < 0;
      if (building)
        setText(
          section,
          `Confirm section ${sections + 1} · ${kg(sectionKilograms)}`,
        );
      order.hidden = building;
      order.disabled = driver.status !== "ready" || left < 0;
      status.hidden = building;
      if (building) return;
      const remaining = productiveHours * 60 - (shipmentMinutes ?? 0);
      const progress =
        shipmentMinutes === undefined
          ? ""
          : ` · ${Math.floor(remaining / 60)} h ${remaining % 60} min left`;
      setText(status, availability(driver, now, power) + progress);
    },
  };
}
