import { expect, test } from "@playwright/test";
import { sustainability } from "../test/try-scenarios/sustainability";
import { structureEntry, structurePopUp } from "./base-panel";

test("check the supply window, ration food and see the clock restart", async ({
  page,
}) => {
  const save = sustainability.save();
  await page.goto("/?seed=1");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Pause").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Load").click();
  await (
    await chooser
  ).setFiles({
    name: "population.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
  await button("Crew jobs").click();
  const summary = page.getByText("Sustainable population", { exact: true });
  await summary.click();
  const card = page.locator("details").filter({ has: summary });
  await expect(card).toContainText("minimum 12");
  await expect(card).toContainText("4d 0h 0m elapsed");
  await expect(card).toContainText("38.40 kg short");
  await page.keyboard.press("Escape");
  await structureEntry(page, "Large-scale Crew Habitat")
    .getByRole("button")
    .first()
    .click();
  await structurePopUp(page)
    .getByRole("button", { name: "Half rations" })
    .click();
  await page.keyboard.press("Escape");
  await button("Skip to next event").click();
  await button("Crew jobs").click();
  await expect(card).toContainText("Last interruption · Half rations");
  await expect(card).toContainText("0d 0h 0m elapsed");
});
