import type { CampaignState } from "../../src/simulation/campaign";
import { crewResidentSave } from "./campaign";
import type { TryScenario } from "./try-scenario";

export const vaults: TryScenario = {
  id: "vaults",
  title: "Four residents with a second Crew vault on a charged battery",
  slow: true,
  steps: [
    "Pause and open Crew jobs → Crew vaults. Select Nia and Vault 2. Check the preview of 1.25 kW, then move her.",
    "Look for one resident in Vault 1 and one in Vault 2. Try Vault 3 and Vault 4 to see why each refuses a transfer.",
    "Move Yuki from Broken Vault 3 to Vault 2. Check that one person still needs rescue, then move them too.",
  ],
  save() {
    const doc = JSON.parse(crewResidentSave()) as { state: CampaignState };
    const { structures, cables, crew } = doc.state;
    const home = structures.find((s) => s.vault);
    const battery = structures.find(
      (s) => s.structureTypeId === "large-battery-bank",
    );
    const person = crew?.residents[0];
    if (!crew || !home?.vault || !battery || !person)
      throw Error("Missing Crew vault or battery");
    person.exposure = { airUsed: 30, foodDebt: 60, waterDebt: 10 };
    home.vault.backupMinutes = 240;
    home.vault.occupiedBerths = 2;
    for (const p of crew.residents.slice(2)) p.vaultId = "broken";
    const start = { x: 82, y: 56 };
    const end = { x: 82, y: 78 };
    structures.push({
      ...battery,
      id: "aux",
      position: start,
      storedKilowattHours: 100,
    });
    for (const [i, id] of ["east", "broken", "isolated"].entries()) {
      structures.push({
        ...home,
        id,
        position: { x: 82 - i * 32, y: 78 },
        powered: i === 0,
        conditionPercent: i === 1 ? 0 : 100,
        vault: {
          ...home.vault,
          occupiedBerths: i === 1 ? 2 : 0,
          oxygenKilograms: 500,
          waterKilograms: 2100,
          backupMinutes: 360,
        },
      });
    }
    cables.push({
      fromStructureId: "aux",
      toStructureId: "east",
      start,
      end,
      route: [start, end],
      complete: true,
    });
    return JSON.stringify(doc);
  },
};
