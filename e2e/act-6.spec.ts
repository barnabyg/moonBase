import { loadPausedCampaign } from "./paused-campaign";
import { test, expect } from "@playwright/test";
import { livingBase } from "../test/living-trials";
test("follows Medical cover into sustainable expansion", async ({ page }) => {
  const save = livingBase(6, false).save();
  const button = await loadPausedCampaign(page, 6, save);
  const status = page.getByRole("complementary", { name: "Status panel" });
  const goal = status.getByRole("status", { name: "Current Milestone" });
  await expect(goal).toHaveText("Now Medical cover");
  await expect(button("Find Crew jobs")).toBeVisible();
  await button("Find Crew jobs").click();
  const medics = page.getByLabel("Medics to assign", { exact: true });
  await expect(medics).toBeFocused();
  await medics.selectOption("1");
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: /Find Skip|Skip to next event/ }),
  ).toHaveCount(0);
  await button("20x").click();
  await expect(goal).toHaveText("Now Food for everyone");
  await button("Pause").click();
  await expect(page.getByRole("log", { name: "Notifications" })).toContainText(
    "Milestone reached: Medical cover",
  );
  await button("Crew jobs").click();
  await page.getByText("Sustainable population", { exact: true }).click();
  await expect(page.getByText(/Weakest occupied network/)).toBeVisible();
  for (const [name, target] of [
    ["Night reserve", "20%"],
    ["Water", "80%"],
    ["Oxygen", "50%"],
  ] as const) {
    await expect(page.getByRole("group", { name, exact: true })).toContainText(
      "target " + target,
    );
  }
});
