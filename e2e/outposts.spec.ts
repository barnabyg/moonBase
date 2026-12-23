import { expect, test } from "@playwright/test";
import { outpostSave } from "../test/try-scenarios/base";
import { loadCampaign } from "../src/simulation";
import { loadPausedCampaign } from "./paused-campaign";

test("the third towed load survives a file round trip and pays on unloading", async ({
  page,
}, info) => {
  const setup = loadCampaign(outpostSave());
  if (!setup.ok) throw Error(setup.message);
  for (let i = 0; i < 2; i++) {
    expect(setup.campaign.startExpedition("remote-research-station").ok).toBe(
      true,
    );
    setup.campaign.advance(7 * 1440);
  }
  const button = await loadPausedCampaign(page, 431, setup.campaign.save());
  const open = page
    .getByRole("complementary", { name: "Status panel" })
    .getByRole("button", { name: "Expeditions" });
  await open.click();
  const screen = page.getByRole("dialog", { name: "Expeditions" });
  const station = screen.getByRole("region", {
    name: "Remote research station",
  });
  await expect(station).toContainText(
    "Delivered 2/3: 2400 kg metals and 800 kg propellant",
  );
  await expect(station).toContainText(
    "1200 kg of metals (1200 kg free, 0 kg left)",
  );
  await expect(station).toContainText(
    "400 kg of propellant (400 kg free, 0 kg left)",
  );
  await expect(station).toContainText("away for 6 Earth Days");
  await station
    .getByRole("button", { name: "Deploy remote research station" })
    .click();
  await expect(station).toContainText("Commissioning in transit");
  await screen.getByRole("button", { name: "Close" }).click();
  const download = page.waitForEvent("download");
  await button("Save").click();
  const file = info.outputPath("deployment.moonbase");
  await (await download).saveAs(file);
  await page.reload();
  await button("Pause").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Load").click();
  await (await chooser).setFiles(file);
  await button("Manage trip").click();
  await expect(station).toContainText("Commissioning in transit");
  await screen.getByRole("button", { name: "Close" }).click();
  const receipt = page
    .getByRole("log", { name: "Notifications" })
    .getByText(
      /Remote research station: Commissioning complete, earned 180 Science/,
    );
  for (let i = 0; i < 100 && !(await receipt.isVisible()); i++) {
    await button("Skip to next event").click();
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => {
            resolve();
          }),
        ),
    );
  }
  await expect(receipt).toBeVisible();
  await open.click();
  await expect(station).toContainText(
    "Delivered 3/3: 3600 kg metals and 1200 kg propellant",
  );
});
