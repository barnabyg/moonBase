import { expect, test } from "@playwright/test";
import { freshSaveWith, stockOf } from "../test/try-scenarios/save-editing";
import { loadPausedCampaign } from "./paused-campaign";

test("Orbital refuelling protects the manifest and stays fulfilled after reloading", async ({
  page,
}, info) => {
  const save = freshSaveWith((state) => {
    state.unlockedDesignIds.push("propellant-production");
    state.fundingMillionDollars = 50;
    stockOf(state, "propellant", 1000);
    stockOf(state, "metals", 400);
  });
  const button = await loadPausedCampaign(page, 428, save);
  const funding = page.getByRole("status", { name: "Funding" });
  await expect(funding).toHaveText("$50M");
  await button("Launch manifest").click();
  const screen = page.getByRole("dialog", { name: "Launch manifest" });
  await screen.getByRole("tab", { name: "Exports" }).click();
  const offer = screen.getByRole("region", { name: "Orbital refuelling" });
  await expect(offer).toContainText("Open");
  await expect(offer).toContainText("1000 kg free");
  const metals = screen.getByRole("spinbutton", {
    name: "Kilograms of Metals to load",
  });
  await metals.fill("400");
  await metals.press("Enter");
  await expect(offer).toContainText("Need 600 kg more");
  const confirm = offer.getByRole("button", { name: "Confirm refuelling" });
  await expect(confirm).toBeDisabled();
  await metals.fill("0");
  await metals.press("Enter");
  await expect(offer).toContainText("0 kg free after sale");
  await confirm.click();
  await expect(offer).toContainText("Fulfilled");
  await expect(confirm).toBeDisabled();
  await screen.getByRole("button", { name: "Close" }).click();
  await expect(funding).toHaveText("$350M");
  await expect(page.getByRole("log", { name: "Notifications" })).toContainText(
    "Orbital refuelling: sold 1000 kg of propellant for $300M",
  );
  const download = page.waitForEvent("download");
  await button("Save").click();
  const file = info.outputPath("fulfilled.moonbase");
  await (await download).saveAs(file);
  await page.reload();
  await button("Pause").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Load").click();
  await (await chooser).setFiles(file);
  await expect(funding).toHaveText("$350M");
  await button("Launch manifest").click();
  await screen.getByRole("tab", { name: "Exports" }).click();
  await expect(offer).toContainText("Fulfilled");
  await expect(confirm).toBeDisabled();
});
