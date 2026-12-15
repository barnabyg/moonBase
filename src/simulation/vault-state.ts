import { catalogue } from "../catalogue";

export interface VaultState {
  backupMinutes?: number | undefined;
  oxygenKilograms: number;
  waterKilograms: number;
  connectedRequested: boolean;
  trialBerths: number;
  occupiedBerths: number;
  bookedBerths: number;
  passed: boolean;
}

export function vaultDrawKilowatts(berths: number): number {
  const { standbyKilowatts, perBerthKilowatts } = catalogue.crewVault;
  return berths === 0 ? 0 : standbyKilowatts + perBerthKilowatts * berths;
}
export const BERTHS = catalogue.crewVault.berths;

function capacity(stockId: string): number {
  const fill = catalogue.structureTypes
    .find((type) => type.id === "crew-habitat")
    ?.stockedWith?.find((stock) => stock.stockId === stockId);
  if (!fill) throw new Error("Missing Crew vault fill for " + stockId);
  return fill.kilograms;
}

// Assembly has paid for these already. No transfers are possible before commissioning.
export function sealedVault(): VaultState {
  return {
    oxygenKilograms: capacity("oxygen"),
    waterKilograms: capacity("water"),
    connectedRequested: false,
    trialBerths: 0,
    occupiedBerths: 0,
    bookedBerths: 0,
    passed: false,
  };
}
