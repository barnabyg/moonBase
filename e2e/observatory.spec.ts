import { crewResidentSave } from "../test/try-scenarios/campaign";
import { test, expect } from "@playwright/test";
import { loadPausedCampaign } from "./paused-campaign";
import { observatorySave } from "../test/try-scenarios/observatory";
test("compare provenance, commission a radio observatory and complete a staffed survey", async ({
  page,
}) => {
  const button = await loadPausedCampaign(
    page,
    397,
    observatorySave(crewResidentSave()),
  );
  await button("Crew jobs").click();
  await page.getByText("Major undertakings", { exact: true }).click();
  const card = page.getByRole("article", { name: "Radio observatory" });
  await expect(card).toContainText("120 m");
  await expect(card).toContainText("180 of 240 kg local (75%)");
  for (const stage of [
    "Foundation",
    "Installation",
    "Commissioning",
    "Extension",
  ])
    await card.getByRole("button", { name: stage, exact: true }).click();
  await expect(card).toContainText("Installed");
  await page
    .getByLabel("Scientists to assign", { exact: true })
    .selectOption("1");
  await page.keyboard.press("Escape");
  await button("20x").click();
  await button("Crew jobs").click();
  await expect(card).toContainText("Results 1", { timeout: 90000 });
});
