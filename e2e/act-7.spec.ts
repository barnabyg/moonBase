import { advanceToEvent } from "./advance-to-event";
import { structurePopUp } from "./base-panel";
import { loadSample } from "../test/sample-saves";
import { loadPausedCampaign } from "./paused-campaign";
import { test, expect } from "@playwright/test";
import { communityBase } from "../test/community-trials";

test("staff a hundred-person base by department and follow Community clocks", async ({
  page,
}) => {
  const button = await loadPausedCampaign(page, 6, communityBase(6).save());
  const goal = page.getByRole("status", { name: "Current Milestone" });
  await expect(goal).toHaveText("Now A place to gather");
  await button("Find Crew jobs").click();
  const jobs = page.getByRole("dialog", { name: "Crew jobs" });
  const botanists = jobs.getByLabel("Botanists to assign");
  await expect(botanists).toBeFocused();
  await expect(
    jobs.getByLabel("Reserve Nia Okafor", { exact: true }),
  ).toBeHidden();
  await jobs.getByText("Scientist careers · 17").click();
  await expect(
    jobs.getByLabel("Reserve Nia Okafor", { exact: true }),
  ).toBeVisible();
  await botanists.selectOption("1");
  await jobs.getByLabel("Engineers to assign").selectOption("1");
  await jobs.getByLabel("Medics to assign").selectOption("6");
  await expect(jobs).toContainText(
    "10 supplied beds (10 free) · 9 needed for 100 residents",
  );
  await jobs.locator("summary").filter({ hasText: "Community" }).click();
  await expect(jobs).toContainText("Dining and recreation · 48/100");
  await expect(jobs).toContainText("100 good · 90 required");
  await page.keyboard.press("Escape");
  await advanceToEvent(page);
  await expect(goal).toHaveText("Now Two programmes");
  await button("Crew jobs").click();
  await expect(jobs).toContainText("100 residents · 1m elapsed");
  await expect(jobs).toContainText("90% good · 1m elapsed");
  await page.keyboard.press("Escape");
  await button("Find project").click();
  await expect(
    page.getByRole("tab", { name: "Staffed projects" }),
  ).toHaveAttribute("aria-selected", "true");
});

test("resume the interrupted Community clocks after restoring full meals", async ({
  page,
}) => {
  const game = loadSample("version-62.moonbase");
  expect(game.setHalfRations(true).ok).toBe(true);
  game.advance(1);
  const button = await loadPausedCampaign(page, 6, game.save());
  const jobs = page.getByRole("dialog", { name: "Crew jobs" });
  await button("Crew jobs").click();
  await jobs.locator("summary").filter({ hasText: "Community" }).click();
  await expect(jobs).toContainText("100 residents · 0m elapsed");
  await expect(jobs).toContainText("90% good · 0m elapsed");
  await jobs.locator("summary").filter({ hasText: "Wellbeing" }).click();
  await expect(jobs).toContainText("Half rations · 100");
  await page.keyboard.press("Escape");
  await button("Show on map").click();
  await structurePopUp(page)
    .getByRole("button", { name: "Full rations" })
    .click();
  await page.keyboard.press("Escape");
  await advanceToEvent(page);
  await button("Crew jobs").click();
  await expect(jobs).toContainText("Last interruption: Half rations");
  await expect(jobs).not.toContainText("100 residents · 0m elapsed");
  await expect(jobs).not.toContainText("90% good · 0m elapsed");
});
