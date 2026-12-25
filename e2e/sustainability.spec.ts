import { advanceToEvent } from "./advance-to-event";
import { loadPausedCampaign } from "./paused-campaign";
import { expect, test } from "@playwright/test";
import { sustainability } from "../test/try-scenarios/sustainability";
import { structureEntry, structurePopUp } from "./base-panel";

test("check the supply window, ration food and see the clock restart", async ({
  page,
}) => {
  const save = sustainability.save();
  const button = await loadPausedCampaign(page, 1, save);
  await button("Crew jobs").click();
  const summary = page.getByText("Sustainable population", { exact: true });
  await summary.click();
  const card = page.locator("details").filter({ has: summary });
  await expect(card).toContainText("minimum 12");
  await expect(card).toContainText("25d 12h left");
  await expect(card.getByRole("group", { name: "Food" })).toContainText(
    "38.4 kg short",
  );
  const table = card.getByRole("table", { name: "Supply balance (kg)" });
  await expect(table).toBeHidden();
  await card.getByText("Supply details").click();
  await expect(table.getByRole("row", { name: /Food/ })).toContainText("38.40");
  await expect(card).toContainText("4d 0h 0m elapsed");
  await page.keyboard.press("Escape");
  await structureEntry(page, "Large-scale Crew Habitat")
    .getByRole("button")
    .first()
    .click();
  await structurePopUp(page)
    .getByRole("button", { name: "Half rations" })
    .click();
  await page.keyboard.press("Escape");
  await advanceToEvent(page);
  await button("Crew jobs").click();
  await expect(card).toContainText("Last interruption · Half rations");
  await expect(card).toContainText("0d 0h 0m elapsed");
});
