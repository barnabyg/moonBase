import { expect, test } from "@playwright/test";
import { loadPausedCampaign } from "./paused-campaign";
import { universitySave } from "../test/try-scenarios/campaign";

test("teach residents and staff three departments at a base of 120", async ({
  page,
}) => {
  const button = await loadPausedCampaign(page, 1, universitySave());
  const jobs = page.getByRole("dialog", { name: "Crew jobs" });
  await button("Crew jobs").click();
  await jobs.locator("summary").filter({ hasText: "Lunar university" }).click();
  const placements = [
    ["botanist", 1, "dining-hall-0"],
    ["engineer", 2, "recreation-room-0"],
    ["medic", 3, "exercise-room-0"],
  ] as const;
  for (const [role, i] of placements) {
    await jobs.getByLabel("Course specialism").selectOption(role);
    await jobs.getByLabel("Course mentor").selectOption(role + "-0");
    await jobs.getByLabel("Course learner").selectOption(`scientist-${i}`);
    await button("Start course").click();
    await expect(jobs).toContainText("0/240 min");
    await jobs.getByRole("button", { name: "Close" }).click();
    await button("20x").click();
    await button("Crew jobs").click();
    const assign = jobs.getByLabel("Assign graduate " + role);
    await expect(assign).toBeVisible({ timeout: 120000 });

    await jobs.getByRole("button", { name: "Close" }).click();
    await button("Pause").click();
    await button("Crew jobs").click();
  }
  for (const [role, i, site] of placements) {
    await jobs.getByLabel("Assign graduate " + role).selectOption(site);
    await expect(jobs).toContainText(`${i}/3 locally trained`);
  }
});
