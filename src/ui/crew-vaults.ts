import { catalogue } from "../catalogue";
import {
  survival,
  vaultDrawKilowatts,
  type Campaign,
  type Snapshot,
} from "../simulation";
import { setText } from "./dom";

const amount = (n: number) => Number(n.toFixed(2));
export function crewVaults(campaign: Pick<Campaign, "relocateCrew">) {
  const panel = document.createElement("details");
  panel.className = "screen__card";
  const title = document.createElement("summary");
  title.textContent = "Crew vaults";
  const groups = document.createElement("div");
  groups.className = "vault-networks";
  const controls = document.createElement("div");
  controls.className = "crew-passenger";
  const person = document.createElement("select");
  const destination = document.createElement("select");
  const move = document.createElement("button");
  move.textContent = "Move resident";
  move.type = "button";
  move.className = "panel-button";
  const preview = document.createElement("p");
  const result = document.createElement("p");
  result.setAttribute("role", "status");
  for (const [name, select] of [
    ["Resident to move", person],
    ["Move to", destination],
  ] as const) {
    const label = document.createElement("label");
    select.className = "panel-button";
    select.setAttribute("aria-label", name);
    label.append(name + " ", select);
    controls.append(label);
  }
  controls.append(move);
  panel.append(title, groups, controls, preview, result);
  let last = "";
  let refresh: () => void;
  for (const select of [person, destination])
    select.addEventListener("change", () => {
      setText(result, "");
      refresh();
    });
  move.addEventListener("click", () => {
    const answer = campaign.relocateCrew(person.value, destination.value);
    setText(
      result,
      answer.ok
        ? "Resident moved to " +
            (destination.selectedOptions[0]?.text ?? "a free berth") +
            ". Check the remaining occupants and reserves."
        : answer.message,
    );
  });
  function update(snapshot: Snapshot) {
    const vaults = snapshot.structures.filter((s) => s.vault);
    panel.hidden = !vaults.length;
    if (panel.hidden || !panel.open) return;
    const residents = snapshot.crew.residents;
    const name = (id: string) =>
      "Vault " + String(vaults.findIndex((s) => s.id === id) + 1);
    const key = JSON.stringify([
      vaults.map((s) => s.id),
      residents.map((p) => [p.id, p.vaultId]),
    ]);
    if (key !== last) {
      last = key;
      const selected = person.value;
      person.replaceChildren(
        ...residents.map(
          (p) => new Option(p.name + " · " + name(p.vaultId), p.id),
        ),
      );
      if (residents.some((p) => p.id === selected)) person.value = selected;
      destination.replaceChildren(
        ...vaults.map((s) => new Option(name(s.id), s.id)),
      );
      destination.value =
        vaults.find(
          (s) => s.id !== residents.find((p) => p.id === person.value)?.vaultId,
        )?.id ?? "";
    }
    const lines: string[] = [];
    const networks = snapshot.power.networks;
    for (const [index, n] of networks.entries()) {
      if (!n.vaultNetwork) continue;
      lines.push(
        `Network ${index + 1} · ${amount(n.generationKilowatts)} kW generation · ${amount(n.consumptionKilowatts)} kW demand · ${amount(n.storedKilowattHours)} kWh stored`,
      );
      for (const { id, usable } of n.vaultNetwork.destinations) {
        const home = vaults.find((s) => s.id === id);
        const v = home?.vault;
        if (!v) continue;
        const count = v.occupiedBerths;
        const draw = vaultDrawKilowatts(count || v.trialBerths);
        const mode =
          home.conditionPercent <= 0
            ? "Broken · Prioritise repair"
            : !n.vaultNetwork.connected
              ? "Disconnected · Connect power"
              : !draw
                ? "Dormant"
                : !home.powered
                  ? "No power · Restore power"
                  : v.trialBerths
                    ? "Testing"
                    : "Powered";
        lines.push(
          `${name(id)} · ${count} occupied · ${v.bookedBerths} booked · ${usable} usable spare · ${mode} · ${home.conditionPercent <= 0 ? 0 : draw} kW`,
          `Protected · ${amount(v.oxygenKilograms)} kg oxygen · ${amount(v.waterKilograms)} kg water · ${Math.floor(v.backupMinutes ?? survival.backup)} min backup`,
        );
      }
    }
    setText(groups, lines.join("\n"));
    controls.hidden = !residents.length || vaults.length < 2;
    refresh = () => {
      const p = residents.find((r) => r.id === person.value);
      const id = destination.value;
      const v = vaults.find((s) => s.id === id)?.vault;
      const room = networks
        .find((n) => n.structureIds.includes(id))
        ?.vaultNetwork?.destinations.find((d) => d.id === id);
      if (!p || !v || !room || p.vaultId === id) {
        move.disabled = true;
        setText(
          preview,
          !p
            ? "Book residents in Launch manifest."
            : vaults.length < 2
              ? "Commission a second Large-scale Crew Habitat and connect power."
              : "Choose a different vault.",
        );
        return;
      }
      const refusal = room.transfers.includes(p.vaultId)
        ? undefined
        : room.refusal;
      move.disabled = !!refusal;
      const count = v.occupiedBerths + 1;
      setText(
        preview,
        refusal ??
          `${name(id)} → ${count} occupied · ${vaultDrawKilowatts(count)} kW · ${vaultDrawKilowatts(count + v.bookedBerths)} kW including bookings. Daily demand · ${amount(count * catalogue.crew.oxygen)} kg oxygen · ${amount(count * catalogue.crew.water)} kg water. Move one resident at a time. Reserves stay in each vault.`,
      );
    };
    refresh();
  }
  return { panel, update };
}
