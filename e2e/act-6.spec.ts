import { test, expect } from "@playwright/test";
import { livingBase } from "../test/living-trials";
test("follows Medical cover into sustainable expansion", async ({ page }) => {
  const save = livingBase(6, false).save();
  await page.goto("/?seed=6");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Pause").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Load").click();
  await (
    await chooser
  ).setFiles({
    name: "living.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
  const status = page.getByRole("complementary", { name: "Status panel" });
  const goal = status.getByRole("status", { name: "Current Milestone" });
  await expect(goal).toHaveText("Now Medical cover");
  await expect(button("Find Crew jobs")).toBeVisible();
  await button("Find Crew jobs").click();
  const medics = page.getByLabel("Medics to assign", { exact: true });
  await expect(medics).toBeFocused();
  await medics.selectOption("1");
  await page.keyboard.press("Escape");
  await button("Skip to next event").click();
  await expect(goal).toHaveText("Now Food for everyone");
  await button("Crew jobs").click();
  await page.getByText("Sustainable population", { exact: true }).click();
  await expect(page.getByText(/Weakest occupied network/)).toContainText("20%");
  await expect(page.getByText(/Water returned ·/)).toContainText("/ 80%");
  await expect(page.getByText(/Oxygen recovered ·/)).toContainText("/ 50%");
});
