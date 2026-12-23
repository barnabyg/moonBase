import { loadPausedCampaign } from "./paused-campaign";
import { test, expect } from "@playwright/test";
import { placeOnClearGround } from "./placement";
import { pickDesign } from "./tech-tree";
import { freshSaveWith } from "../test/try-scenarios/save-editing";
import {
  beforeInfirmary,
  medicalSave,
} from "../test/try-scenarios/medical-care";
test("staffing and interrupting treatment updates the patient and supply forecast", async ({
  page,
}) => {
  const save = medicalSave();
  const button = await loadPausedCampaign(page, 1, save);
  await button("Crew jobs").click();
  const panel = page.getByRole("region", { name: "Medical care" });
  await expect(panel).toContainText("Nia Okafor · dehydration");
  await expect(panel).toContainText("1440 min");
  const staffing = page.getByLabel("Medics to assign", { exact: true });
  await staffing.selectOption("1");
  await expect(panel).toContainText("240 min");
  await expect(panel).toContainText("1 free");
  await button("Close").click();
  await button("20x").click();
  await button("Crew jobs").click();
  await expect(panel).toContainText("Medical kits 1");
  await staffing.selectOption("0");
  await expect(panel).toContainText("Vault recovery");
});

test("Large-scale Crew Habitats unlocks the infirmary in Life Support", async ({
  page,
}) => {
  const save = freshSaveWith((s) => {
    s.science = 100;
    s.unlockedDesignIds.push("buried-habitat", "growing-halls");
  });
  const button = await loadPausedCampaign(page, 1, save);
  await page.getByRole("tab", { name: "Build", exact: true }).click();
  const build = page
    .getByRole("complementary", { name: "Build menu" })
    .getByRole("button", { name: /Infirmary/ });
  await expect(build).toBeHidden();
  await button("Tech Tree").click();
  const design = await pickDesign(
    page.getByRole("dialog", { name: "Tech Tree" }),
    "Large-scale Crew Habitats",
  );
  await design
    .getByRole("button", { name: "Unlock Large-scale Crew Habitats" })
    .click();
  await button("Close").click();
  await expect(build).toBeVisible();
});

test("place and commission an infirmary, then staff both beds", async ({
  page,
}) => {
  const button = await loadPausedCampaign(page, 1, beforeInfirmary().save());
  await page.getByRole("tab", { name: "Build", exact: true }).click();
  await page
    .getByRole("complementary", { name: "Build menu" })
    .getByRole("button", { name: /Infirmary/ })
    .click();
  await placeOnClearGround(page);
  await button("20x").click();
  await expect(page.getByRole("log", { name: "Notifications" })).toContainText(
    "Infirmary commissioned",
  );
  await button("Crew jobs").click();
  await page.getByLabel("Medics to assign", { exact: true }).selectOption("1");
  const panel = page.getByRole("region", { name: "Medical care" });
  await expect(panel).toContainText("Medical kits 2");
  await expect(panel).toContainText("2 supplied beds (2 free)");
});
