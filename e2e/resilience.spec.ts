import { loadPausedCampaign } from "./paused-campaign";
import { expect, test } from "@playwright/test";
import { purificationSave } from "../test/try-scenarios/purification";

test("compare water recovery failure and relief without sending the Lander", async ({
  page,
}) => {
  const save = purificationSave();
  await loadPausedCampaign(page, 1, save);
  const send = page.getByRole("button", { name: "Send the Lander" });
  await expect(send).toBeVisible();
  await page.getByRole("button", { name: "Launch manifest" }).click();
  const region = page.getByRole("region", { name: "Expansion forecast" });
  await region.getByRole("button", { name: "Compare resilience" }).click();
  await expect(region).toContainText("Largest water recovery offline");
  await expect(region).toContainText("Backup low");
  await expect(region).toContainText("Extra water");
  await page
    .getByRole("dialog", { name: "Launch manifest" })
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await expect(send).toBeVisible();
});
