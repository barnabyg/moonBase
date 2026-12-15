import { catalogue } from "../catalogue";
import type { CampaignState } from "./campaign";
import { isBroken } from "./construction";
import { isDueToBeDismantled } from "./dismantling";
import { readLunation } from "./lunation";
import { type PowerNetwork, hasPowerSource, powerNetworks } from "./power";
import { kilogramsAboveReserve } from "./life-support-reserve";
import { BERTHS, sealedVault, vaultDrawKilowatts } from "./vault-state";
export { BERTHS, vaultDrawKilowatts } from "./vault-state";

/** Live network including any current vault load, with discretionary Plants and Night loads off. */
export function vaultNetwork(state: CampaignState, network: PowerNetwork) {
  return {
    connected: hasPowerSource(network),
    destinations: network.structures.flatMap((s) => {
      const v = s.vault;
      if (!v) return [];
      const committed = v.occupiedBerths + v.bookedBerths;
      const supply = powerForVault(state, network, s.id, true);
      const reason = isDueToBeDismantled(state, s.id)
        ? unavailable
        : isBroken(s)
          ? broken
          : !hasPowerSource(network)
            ? disconnected
            : committed === BERTHS
              ? "This vault is full. Choose another vault."
              : undefined;
      let usable = 0;
      while (
        !reason &&
        committed + usable < BERTHS &&
        vaultDrawKilowatts(committed + usable + 1) <= supply + 1e-9
      )
        usable++;
      // A move on this circuit can still fit if vacating the source frees enough power.
      const transfers =
        !reason && !usable
          ? network.structures
              .filter(
                (source) =>
                  source.id !== s.id &&
                  source.vault?.occupiedBerths &&
                  powerForVault(state, network, s.id, true, source.id) + 1e-9 >=
                    vaultDrawKilowatts(committed + 1),
              )
              .map((source) => source.id)
          : [];
      return [
        {
          id: s.id,
          usable,
          transfers,
          refusal: reason ?? (usable ? undefined : shortfall),
        },
      ];
    }),
    daylightSurplus:
      network.daylightGenerationKilowatts -
      network.daylightConsumptionKilowatts,
    nightDraw: network.nightConsumptionKilowatts - network.nightLoadKilowatts,
  };
}

export type VaultResult =
  { readonly ok: true } | { readonly ok: false; readonly message: string };

function findVault(state: CampaignState, id: string) {
  const structure = state.structures.find((s) => s.id === id);
  return structure?.vault === undefined || isDueToBeDismantled(state, id)
    ? undefined
    : structure;
}

const broken = "Repair the Broken Crew vault first.";
const disconnected =
  "Connect the vault to power first. A Robot needs a working array or battery network.";
const shortfall =
  "Not enough power on this network. Choose fewer berths or add generation or charged batteries.";
const unavailable =
  "Choose a commissioned Crew vault that isn't being dismantled.";

export function refillVault(state: CampaignState, id: string): VaultResult {
  const structure = findVault(state, id);
  if (!structure?.vault) return { ok: false, message: unavailable };
  if (isBroken(structure))
    return { ok: false, message: "Repair the Broken Crew vault first." };
  const vault = structure.vault;
  const capacity = sealedVault();
  let transferred = false;
  for (const stock of state.lifeSupport) {
    if (stock.stockId !== "oxygen" && stock.stockId !== "water") continue;
    const field =
      stock.stockId === "oxygen" ? "oxygenKilograms" : "waterKilograms";
    const amount = Math.min(
      capacity[field] - vault[field],
      kilogramsAboveReserve(state, stock.stockId),
    );
    if (amount <= 0) continue;
    stock.kilograms -= amount;
    vault[field] += amount;
    transferred = true;
  }
  return transferred
    ? { ok: true }
    : {
        ok: false,
        message:
          "The stores are full or no supplies remain above the protected reserve.",
      };
}

export function connectVault(state: CampaignState, id: string): VaultResult {
  const vault = findVault(state, id)?.vault;
  if (!vault) return { ok: false, message: unavailable };
  vault.connectedRequested = true;
  return { ok: true };
}

/** Check the replacement load without changing the live network or using another network's energy. */
export function vaultRefusal(
  state: CampaignState,
  structureId: string,
  totalBerths: number,
  includeBookings = false,
  sourceId?: string,
): string | undefined {
  const structure = findVault(state, structureId);
  if (!structure?.vault) return unavailable;
  if (!Number.isInteger(totalBerths) || totalBerths < 1 || totalBerths > BERTHS)
    return `Choose 1 to ${BERTHS} berths.`;
  if (isBroken(structure)) return broken;
  const network = powerNetworks(state).find((n) =>
    n.structures.includes(structure),
  );
  if (!network || !hasPowerSource(network)) return disconnected;
  if (
    powerForVault(state, network, structureId, includeBookings, sourceId) +
      1e-9 <
    vaultDrawKilowatts(totalBerths)
  )
    return shortfall;
  return undefined;
}

/** Replace the destination load. On a shared circuit also release the departing resident's load, keeping reserved berths. */
function powerForVault(
  state: CampaignState,
  network: PowerNetwork,
  structureId: string,
  includeBookings: boolean,
  sourceId?: string,
) {
  const daylight =
    readLunation(state.elapsedMinutes, catalogue.lunation).part === "daylight";
  const supplied =
    network.storedKilowattHours * 60 +
    (daylight ? network.daylightGenerationKilowatts : 0);
  const demand = daylight
    ? network.daylightConsumptionKilowatts
    : network.nightConsumptionKilowatts - network.nightLoadKilowatts;
  let available = supplied - demand;
  for (const other of network.structures) {
    const v = other.vault;
    if (!v || isBroken(other)) continue;
    const existing = vaultDrawKilowatts(v.occupiedBerths || v.trialBerths);
    if (other.id === structureId) available += existing;
    else if (includeBookings && (v.bookedBerths || other.id === sourceId)) {
      const remaining =
        v.occupiedBerths + v.bookedBerths - Number(other.id === sourceId);
      available += existing - vaultDrawKilowatts(remaining);
    }
  }
  return available;
}

export function testVault(
  state: CampaignState,
  id: string,
  berths: number,
): VaultResult {
  const vault = findVault(state, id)?.vault;
  if (!vault) return { ok: false, message: unavailable };
  if (berths !== 0) {
    if (vault.occupiedBerths > 0)
      return {
        ok: false,
        message: "The occupied vault is already drawing power.",
      };
    const message = vaultRefusal(state, id, berths);
    if (message) return { ok: false, message };
  }
  vault.trialBerths = berths;
  return { ok: true };
}
