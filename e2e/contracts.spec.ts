import { expect, test } from "@playwright/test";
import { staffedLabSave } from "../test/try-scenarios/campaign";

test("review, decline and deliver a research contract with the Task queue exhausted", async ({
  page,
}) => {
  const save = staffedLabSave();
  await page.goto("/?seed=1");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Pause").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Load").click();
  await (
    await chooser
  ).setFiles({
    name: "contract.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
  await button("Research Tasks").click();
  await page.getByRole("tab", { name: "Contracts" }).click();
  const card = page.getByRole("article", { name: "Dust profile" });
  await expect(card).toContainText("Lunar Optics Institute");
  await button("Decline Dust profile").click();
  await button("Review Dust profile").click();
  await button("Assign scientists").click();
  await page
    .getByLabel("Scientists to assign", { exact: true })
    .selectOption("1");
  await page.keyboard.press("Escape");
  await expect(card).toContainText("Estimated finish");
  await expect(card).toContainText("On time");
  await button("Accept Dust profile · 25, 22 m").click();
  await expect(card).toContainText("Due Earth Day");
  await button("Close").click();
  await button("20x").click();
  await button("Research Tasks").click();
  await expect(card).toContainText("Paid $4M", { timeout: 90000 });
  await expect(button("Accept Dust profile · 25, 22 m")).toBeVisible();
});
