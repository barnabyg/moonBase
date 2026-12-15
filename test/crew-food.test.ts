import { expect, it } from "vitest";
import { loadCampaign } from "../src/simulation";
import { crewHabitatSave } from "./try-scenarios/campaign";

const food = { itemId: "food", count: 1 };
const store = { itemId: "food-store", count: 1 };

it("commissioning opens an empty food store and unlocks resupply without changing the Director's needs", () => {
  const loaded = loadCampaign(crewHabitatSave());
  if (!loaded.ok) throw new Error(loaded.message);
  const { campaign } = loaded;
  expect(campaign.setLaunchManifest([food])).toMatchObject({
    ok: false,
    reason: "vault-required",
  });
  expect(campaign.setLaunchManifest([store])).toMatchObject({
    ok: false,
    reason: "vault-required",
  });
  campaign.advance(1440);
  expect(campaign.snapshot().food).toMatchObject({
    available: true,
    kilograms: 0,
    capacityKilograms: 600,
  });
  expect(campaign.snapshot().lifeSupport.map((stock) => stock.stockId)).toEqual(
    ["oxygen", "water"],
  );
  expect(campaign.setLaunchManifest([store])).toEqual({ ok: true });
  expect(campaign.setLaunchManifest([food])).toEqual({ ok: true });
  expect(campaign.snapshot().launchManifest).toMatchObject({
    payloadMassKilograms: 32,
    costMillionDollars: 154,
  });
});
