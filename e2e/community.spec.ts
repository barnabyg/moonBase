import { loadPausedCampaign } from "./paused-campaign";
import { expect, test } from "@playwright/test";
import { structureEntry, structurePopUp } from "./base-panel";
import { communitySave } from "../test/try-scenarios/community";

test("feed and entertain two full vaults, shed one load and reconnect it", async ({
  page,
}) => {
  const button = await loadPausedCampaign(page, 1, communitySave());
  const build = page
    .getByRole("complementary", { name: "Build menu" })
    .getByRole("button", { name: /Dining hall/ });
  await expect(build).toHaveAttribute(
    "title",
    /48 residents with one botanist.*\+5.*1 kW.*Maintenance below 70%/,
  );
  const open = button("Crew jobs");
  const jobs = page.getByRole("dialog", { name: "Crew jobs" });
  const close = jobs.getByRole("button", { name: "Close" });
  await open.click();
  await jobs.locator("summary").filter({ hasText: "Community" }).click();
  await expect(jobs).toContainText("Next need · Dining hall");
  await jobs.getByLabel("Botanists to assign").selectOption("1");
  await jobs.getByLabel("Engineers to assign").selectOption("1");
  await expect(jobs).toContainText("Dining and recreation · 48/48");
  await expect(jobs).toContainText("Next need · Communications room");
  await close.click();
  for (const [action, count] of [
    ["Switch off", 0],
    ["Switch on", 48],
  ] as const) {
    await structureEntry(page, "Recreation room")
      .getByRole("button")
      .first()
      .click();
    await structurePopUp(page).getByRole("button", { name: action }).click();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "20x" }).click();
    await open.click();
    await expect(jobs).toContainText(`Dining and recreation · ${count}/48`);
    await close.click();
    await page.getByRole("button", { name: "Pause" }).click();
  }
});
