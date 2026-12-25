import { expect, test } from "@playwright/test";
import { fabricationSave } from "../test/try-scenarios/campaign";
import { loadPausedCampaign } from "./paused-campaign";
import { structureEntry } from "./base-panel";
import { placeOnClearGround } from "./placement";
import { chooseThinFilmPanels } from "./array-recipe";

test("staff fabrication and install a local thin-film panel alongside an import", async ({
  page,
}) => {
  const button = await loadPausedCampaign(page, 1, fabricationSave());
  const works = structureEntry(page, /^Array works/);
  await chooseThinFilmPanels(works.getByRole("combobox"));
  await works.getByRole("button", { name: "Switch on" }).click();
  await button("Crew jobs").click();
  const jobs = page.getByRole("dialog", { name: "Crew jobs" });
  await jobs.getByLabel("Reserve Esteban Reyes").selectOption({ index: 1 });
  await expect(jobs).toContainText("35 kg and $7M");
  await jobs.getByRole("button", { name: "Close" }).click();
  await button("20x").click();
  await page.getByRole("tab", { name: "Build", exact: true }).click();
  const array = page
    .getByRole("complementary", { name: "Build menu" })
    .getByRole("button", { name: /^Solar array/ });
  await expect(array).toContainText("1 available");
  await button("Pause").click();
  await array.click();
  await expect(page.getByRole("status", { name: "Placement" })).toContainText(
    "115 of 150 kg local",
  );
  await placeOnClearGround(page);
  await button("20x").click();
  const built = structureEntry(page, /^Thin-film solar array/);
  await built.getByRole("button").first().click();
  await expect(
    page.getByRole("dialog", { name: "Thin-film solar array" }),
  ).toContainText("115 of 150 kg local");
});
