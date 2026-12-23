import { expect, test, type Page } from "@playwright/test";
import {
  parallelOutpostsSave,
  outpostSave,
  resupplySave,
} from "../test/try-scenarios/base";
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
  await reload(page, button, info.outputPath("deployment.moonbase"));
  await button("Manage trip").click();
  await expect(station).toContainText("Commissioning in transit");
  await screen.getByRole("button", { name: "Close" }).click();
  await skipTo(
    page,
    button,
    /Remote research station: Commissioning complete, earned 180 Science/,
  );
  await open.click();
  await expect(station).toContainText(
    "Delivered 3/3: 3600 kg metals and 1200 kg propellant",
  );
});

type Button = Awaited<ReturnType<typeof loadPausedCampaign>>;
async function reload(page: Page, button: Button, file: string) {
  const download = page.waitForEvent("download");
  await button("Save").click();
  await (await download).saveAs(file);
  await page.reload();
  await button("Pause").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Load").click();
  await (await chooser).setFiles(file);
}
async function skipTo(page: Page, button: Button, message: RegExp) {
  const receipt = page
    .getByRole("log", { name: "Notifications" })
    .getByText(message);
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
}

test("a resupply file keeps the current result and restarts an idle station on unloading", async ({
  page,
}, info) => {
  const button = await loadPausedCampaign(page, 432, resupplySave());
  const open = page
    .getByRole("complementary", { name: "Status panel" })
    .getByRole("button", { name: "Expeditions" });
  const screen = page.getByRole("dialog", { name: "Expeditions" });
  const station = screen.getByRole("region", {
    name: "Remote research station",
  });
  const close = screen.getByRole("button", { name: "Close" });
  await open.click();
  await expect(station).toContainText("Next result 90 Science at Earth Day 49");
  await expect(station).toContainText(
    "150 kg of metals (150 kg free, 0 kg left)",
  );
  await expect(station).toContainText(
    "300 kg of propellant (300 kg free, 0 kg left)",
  );
  await expect(station).toContainText("away for 4 Earth Days");
  await station
    .getByRole("button", { name: "Resupply remote research station" })
    .click();
  await expect(station).toContainText("Resupply in transit");
  await close.click();
  await reload(page, button, info.outputPath("supplies.moonbase"));
  await skipTo(page, button, /Remote research station earned 90 Science/);
  await button("Manage trip").click();
  await expect(station).toContainText("Idle.");
  await expect(station).toContainText("Resupply in transit");
  await close.click();
  await skipTo(page, button, /Remote research station: Resupply complete/);
  await open.click();
  await expect(station).toContainText(
    "Next result 90 Science at Earth Day 83, 02:45",
  );
  await expect(station).toContainText("150 kg short");
  await expect(station).toContainText("300 kg short");
  await expect(
    station.getByRole("button", { name: "Resupply remote research station" }),
  ).toBeDisabled();
});

test("two Rovers take separate packages and keep their destinations after a reload", async ({
  page,
}, info) => {
  const button = await loadPausedCampaign(page, 433, parallelOutpostsSave());
  await page
    .getByRole("complementary", { name: "Status panel" })
    .getByRole("button", { name: "Expeditions" })
    .click();
  const screen = page.getByRole("dialog", { name: "Expeditions" });
  const heritage = screen.getByRole("region", {
    name: "Heritage monitoring Outpost",
  });
  const crater = screen.getByRole("region", { name: "Crater mapping Outpost" });
  await expect(heritage).toContainText("$100M");
  await expect(crater).toContainText("$75M and 60 Science");
  await heritage
    .getByRole("button", { name: "Build Outpost: Foundation" })
    .click();
  await expect(heritage).toContainText("Foundation in transit");
  await expect(crater).toContainText(
    "900 kg of metals (4050 kg free, 3150 kg left)",
  );
  await expect(crater).toContainText(
    "300 kg of propellant (1600 kg free, 1300 kg left)",
  );
  await crater
    .getByRole("button", { name: "Build Outpost: Foundation" })
    .click();
  await expect(crater).toContainText("Foundation in transit");
  await screen.getByRole("button", { name: "Close" }).click();
  await reload(page, button, info.outputPath("two-trips.moonbase"));
  await button("Manage trips").click();
  for (const site of [heritage, crater])
    await expect(site).toContainText("Foundation in transit");
});
