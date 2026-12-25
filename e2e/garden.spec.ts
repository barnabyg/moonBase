import { advanceToEvent } from "./advance-to-event";
import { test, expect } from "@playwright/test";
import { cropSave } from "../test/try-scenarios/campaign";
import { gardenSave } from "../test/try-scenarios/garden";
import { structureEntry, structurePopUp } from "./base-panel";
import { loadPausedCampaign } from "./paused-campaign";

test("commission a pressurised garden, lose the first sowing and harvest after restoring power", async ({
  page,
}) => {
  const button = await loadPausedCampaign(page, 399, gardenSave(cropSave()));
  await button("Crew jobs").click();
  await page.getByText("Major undertakings", { exact: true }).click();
  const card = page.getByRole("article", { name: "Pressurised garden" });
  await expect(card).toContainText("Night at 3.5 kW");
  await expect(card).toContainText("180 of 240 kg local (75%)");
  for (const name of ["Foundation", "Installation", "Commissioning"])
    await card.getByRole("button", { name, exact: true }).click();
  await expect(card).toContainText("Select an edible crop");
  await page.getByLabel("Botanists to assign").selectOption("1");
  await page.keyboard.press("Escape");
  await structureEntry(page, "Growing hall")
    .getByRole("button")
    .first()
    .click();
  const panel = structurePopUp(page);
  const click = (name: string) =>
    panel.getByRole("button", { name, exact: true }).click();
  await expect(panel).toContainText("192 kg food in 9 days · 2 packs");
  await click("Change now");
  await click("Lose round and change");
  await button("20x").click();
  await expect(panel).toContainText("4 packs of nutrients");
  await click("Switch off");
  await click("Switch off and lose this round");
  await expect(page.getByText(/Lost 192 kg crop/).first()).toBeVisible();
  await click("Switch on");
  await expect(panel).toContainText("2 packs of nutrients");
  await button("Pause").click();
  const harvested = panel.getByText(/Harvested locally 192 kg/);
  for (let i = 0; i < 50 && !(await harvested.isVisible()); i++) {
    await advanceToEvent(page);
  }
  await expect(harvested).toBeVisible();
  await button("Crew jobs").click();
  await expect(card).toContainText("Results 1");
});
