import { expect, it } from "vitest";
import { loadCampaign } from "../src/simulation";
import { loadSample } from "./sample-saves";
import { crewHabitatSave } from "./try-scenarios/campaign";

it("keeps depleted local stores on reload and transfers only the missing amount on refill", () => {
  const campaign = loadSample("version-57.moonbase");
  const doc = JSON.parse(campaign.save()) as {
    state: {
      structures: {
        id: string;
        vault?: { oxygenKilograms: number; bookedBerths: number };
      }[];
    };
  };
  const structure = doc.state.structures.find((s) => s.vault);
  if (!structure?.vault) throw new Error("expected vault");
  const { id, vault } = structure;
  vault.oxygenKilograms = 601;
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
  vault.oxygenKilograms = 592;
  vault.bookedBerths = 1;
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
  vault.bookedBerths = 0;
  const resumed = load(JSON.stringify(doc));
  expect(
    resumed.snapshot().structures.find((s) => s.vault)?.vault?.oxygenKilograms,
  ).toBe(592);
  expect(resumed.refillVault(id).ok).toBe(true);
  expect(resumed.refillVault(id).ok).toBe(false);
  const refilled = load(resumed.save()).snapshot();
  expect(refilled.structures.find((s) => s.vault)?.vault?.oxygenKilograms).toBe(
    600,
  );
  expect(
    refilled.lifeSupport.find((s) => s.stockId === "oxygen")?.kilograms,
  ).toBe(592);
});
it("refuses a broken vault and never returns local stores on dismantling", () => {
  const campaign = loadSample("version-57.moonbase");
  const vault = campaign.snapshot().structures.find((s) => s.vault);
  if (!vault) throw new Error("expected vault");
  const doc = JSON.parse(campaign.save()) as {
    state: { structures: { id: string; conditionPercent: number }[] };
  };
  const saved = doc.state.structures.find((s) => s.id === vault.id);
  if (!saved) throw new Error("expected saved vault");
  saved.conditionPercent = 0;
  const damaged = load(JSON.stringify(doc));
  expect(damaged.testVault(vault.id, 1).ok).toBe(false);
  expect(damaged.testVault(vault.id, 0).ok).toBe(true);
  expect(campaign.dismantleStructure(vault.id).ok).toBe(true);
  campaign.advance(48 * 60);
  const after = load(campaign.save()).snapshot();
  expect(after.structures.some((s) => s.vault)).toBe(false);
  expect(after.lifeSupport).toEqual(campaign.snapshot().lifeSupport);
  expect(after.lifeSupport.map((stock) => stock.kilograms)).toEqual([
    600, 2500,
  ]);
});

function load(text: string) {
  const result = loadCampaign(text);
  if (!result.ok) throw new Error(result.message);
  return result.campaign;
}
it("draws real power only when connected and tested, and keeps a successful check after stopping", () => {
  const campaign = load(crewHabitatSave());
  campaign.advance(48 * 60);
  const vault = campaign.snapshot().structures.find((s) => s.vault);
  if (!vault) throw new Error("expected vault");
  const refused = campaign.testVault(vault.id, 4);
  expect(refused.ok).toBe(false);
  if (!refused.ok) expect(refused.message).toMatch(/connect/i);
  expect(campaign.connectVault(vault.id)).toEqual({ ok: true });
  campaign.advance(24 * 60);
  const network = () =>
    campaign
      .snapshot()
      .power.networks.find((n) => n.structureIds.includes(vault.id));
  expect(network()?.consumptionKilowatts).toBe(0.05); // The solar array itself.
  expect(campaign.testVault(vault.id, 25).ok).toBe(false);
  expect(campaign.testVault(vault.id, 4)).toEqual({ ok: true });
  expect(
    campaign.snapshot().structures.find((s) => s.vault)?.vault?.passed,
  ).toBe(false);
  campaign.advance(1);
  expect(network()?.consumptionKilowatts).toBe(2.05);
  const resumed = load(campaign.save());
  expect(
    resumed.snapshot().structures.find((s) => s.vault)?.vault,
  ).toMatchObject({ trialBerths: 4, passed: true });
  expect(resumed.testVault(vault.id, 0).ok).toBe(true);
  resumed.advance(1);
  expect(
    resumed
      .snapshot()
      .power.networks.find((n) => n.structureIds.includes(vault.id))
      ?.consumptionKilowatts,
  ).toBe(0.05);
  expect(
    resumed.snapshot().structures.find((s) => s.vault)?.vault?.passed,
  ).toBe(true);
});
