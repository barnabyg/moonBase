import type { CampaignState } from "./campaign";
import { catalogue } from "../catalogue";
import type { Passenger } from "./crew";
import {
  partConsumptionKilowatts,
  powerNetworks,
  drawKilowatts,
  supplyOrder,
} from "./power";
import { livesIn } from "./mission-director";
import { readLunation } from "./lunation";
import type { Threat } from "./crew-forecast";
export function occupiedNetworks(
  state: CampaignState,
  staying: Passenger[],
  arriving: Passenger[],
  landing: number,
  horizon: number,
  danger: (
    kind: Threat["kind"],
    person: Pick<Passenger, "name">,
    at: number,
    backupMinutes?: number,
  ) => void,
) {
  const all = [...staying, ...arriving];
  return powerNetworks(state).flatMap((network) => {
    const vaults = network.structures.filter(
      (s) => s.vault && all.some((p) => p.vaultId === s.id),
    );
    if (!vaults.length) return [];
    let stored = network.storedKilowattHours;
    let margin = { value: stored, minutes: 0 };
    let nightDraw = 0;
    for (let start = 0; start < horizon;) {
      const phase = readLunation(
        state.elapsedMinutes + start,
        catalogue.lunation,
      );
      const daylight = phase.part === "daylight";
      const minutes = Math.min(
        phase.minutesRemaining,
        (start < landing ? landing : horizon) - start,
      );
      const people = start < landing ? staying : all;
      const loads = network.structures.map((s) => {
        if (!s.vault) return s;
        const occupiedBerths = people.filter((p) => p.vaultId === s.id).length;
        return { ...s, vault: { ...s.vault, occupiedBerths } };
      });
      const delta = loads.reduce((sum, s, i) => {
        const original = network.structures[i];
        return original && s.vault
          ? sum +
              drawKilowatts(s, daylight, false) -
              drawKilowatts(original, daylight, false)
          : sum;
      }, 0);
      const draw = partConsumptionKilowatts(
        {
          ...network,
          daylightConsumptionKilowatts:
            network.daylightConsumptionKilowatts + delta,
          nightConsumptionKilowatts: network.nightConsumptionKilowatts + delta,
        },
        { daylight, minutes: phase.minutesRemaining },
        stored,
      );
      if (!daylight) nightDraw = draw;
      const generated = daylight ? network.daylightGenerationKilowatts : 0;
      const drain = (draw - generated) / 60;
      let priority = 0;
      for (const s of supplyOrder(state, loads)) {
        const director = livesIn(state, s.id);
        if (!director && !s.vault?.occupiedBerths) continue;
        const person = director
          ? { name: "Mission Director" }
          : people.find((p) => p.vaultId === s.id);
        if (!person) continue;
        priority += drawKilowatts(s, daylight, false);
        const needed = (priority - generated) / 60;
        const lasts =
          s.conditionPercent <= 0
            ? 0
            : needed <= 0 || drain <= 0
              ? Infinity
              : Math.max(0, Math.floor((stored - needed + 1e-9) / drain) + 1);
        if (lasts < minutes)
          danger(
            "power",
            person,
            start + lasts,
            director || s.conditionPercent <= 0
              ? 0
              : (s.vault?.backupMinutes ??
                  catalogue.crew.survivalMinutes.backup),
          );
      }
      const span =
        drain > 0 ? Math.min(minutes, Math.ceil(stored / drain)) : minutes;
      stored = Math.min(
        network.storageCapacityKilowattHours,
        Math.max(0, stored - drain * minutes),
      );
      if (stored < margin.value)
        margin = { value: stored, minutes: start + span };
      start += minutes;
    }
    return [{ vaultIds: vaults.map((s) => s.id), nightDraw, low: margin }];
  });
}
