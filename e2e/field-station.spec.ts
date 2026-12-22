import { expect, test } from "@playwright/test";
import { loadPausedCampaign } from "./paused-campaign";
import {
  stationSave,
  stationFailureSave,
} from "../test/try-scenarios/campaign";

test("compare visits and depart for a protected stay", async ({ page }) => {
  const button = await loadPausedCampaign(page, 1, stationSave());
  await button("Expeditions").click();
  const screen = page.getByRole("dialog", { name: "Expeditions" });
  await screen.getByText("Plan fieldwork").click();
  await expect(screen).toContainText("48 h under cover");
  await screen
    .getByRole("button", { name: "Extend at Metals Deposit" })
    .click();
  await expect(screen).toContainText("Field station booked");
  await expect(
    screen.getByRole("button", { name: "Visit Metals Deposit" }),
  ).toBeDisabled();
  await expect(
    screen.getByRole("button", { name: "Extend at Metals Deposit" }),
  ).toBeDisabled();
});
test("a breakdown away revises the return time and brings the geologist home", async ({
  page,
}) => {
  const button = await loadPausedCampaign(page, 1, stationFailureSave());
  await button("Skip to next event").click();
  await button("Manage trip").click();
  const screen = page.getByRole("dialog", { name: "Expeditions" });
  await expect(screen).toContainText("Station failed");
  await expect(screen).toContainText("Revised map return");
  await expect(screen).toContainText("Last safe return");
  await screen.getByRole("button", { name: "Close" }).click();
  const home = page.getByText(/Recalled Rover home/).first();
  for (let i = 0; i < 80 && !(await home.isVisible()); i++) {
    await button("Skip to next event").click();
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => {
            resolve();
          });
        }),
    );
  }
  await expect(home).toBeVisible();
});
