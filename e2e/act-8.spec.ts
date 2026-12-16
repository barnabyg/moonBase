import { expect, test } from "@playwright/test";
import { loadPausedCampaign } from "./paused-campaign";
import { presenceSave } from "../test/try-scenarios/campaign";
test("reload one minute before independence, celebrate once and carry on", async ({
  page,
}) => {
  const button = await loadPausedCampaign(page, 6, presenceSave());
  const jobs = page.getByRole("dialog", { name: "Crew jobs" });
  await button("Crew jobs").click();
  const summary = jobs.locator("summary").filter({ hasText: "Independence" });
  await expect(summary).toContainText("3/3 intervals");
  await summary.focus();
  await summary.press("Enter");
  await expect(jobs).toContainText("1m left");
  await expect(jobs).toContainText("Workshop spares");
  await jobs.getByRole("button", { name: "Close" }).click();
  const download = page.waitForEvent("download");
  await button("Save").click();
  const file = await (await download).path();
  await page.reload();
  await button("Pause").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Load").click();
  await (await chooser).setFiles(file);
  await expect(
    page.getByRole("status", { name: "Current Milestone" }),
  ).toContainText("Three Lunations independent");
  await button("20x").click();
  const dialog = page.getByRole("dialog", { name: "A permanent presence" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Carry on" }).click();
  await button("Crew jobs").click();
  await expect(summary).toContainText("120/120");
  await expect(dialog).toBeHidden();
});
