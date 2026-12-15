import { loadPausedCampaign } from "./paused-campaign";
import { expect, test } from "@playwright/test";
import { purificationSave } from "../test/try-scenarios/purification";
test("pair an engineer with a scientist and upgrade a working plant", async ({
  page,
}) => {
  const save = purificationSave();
  const button = await loadPausedCampaign(page, 1, save);
  await button("Crew jobs").click();
  await page
    .getByLabel("Engineers to assign", { exact: true })
    .selectOption("1");
  await button("Close").click();
  await button("20x").click();
  await button("Research Tasks").click();
  await page.getByRole("tab", { name: "Staffed projects" }).click();
  const projects = page.getByRole("region", { name: "Staffed projects" });
  await expect(projects).toContainText(
    "Complete · Upgrade individual recovery plants",
  );
  await projects.getByRole("button", { name: /Upgrade plant/ }).click();
  await expect(projects).toContainText("90% installed");
  await projects.getByText("Water balance and recovery capacity").click();
  await expect(
    projects
      .locator("details")
      .filter({ hasText: "Water balance and recovery capacity" }),
  ).toContainText(/Without processing, the collector fills in \d+ min/);
  await expect(projects).toContainText("Running recovery capacity 86.4 kg");
});
