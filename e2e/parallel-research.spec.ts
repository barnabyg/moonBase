import { expect, test } from "@playwright/test";
import { parallelResearchSave } from "../test/try-scenarios/parallel-research";

test("compare two scientists together and split across laboratories", async ({
  page,
}) => {
  const save = parallelResearchSave();
  await page.goto("/?seed=1");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Pause").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Load").click();
  await (
    await chooser
  ).setFiles({
    name: "parallel.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
  await button("Research Tasks").click();
  await page.getByRole("tab", { name: "Staffed projects" }).click();
  const projects = page.getByRole("region", { name: "Staffed projects" });
  await projects
    .getByRole("button", { name: /Start Sample analysis/ })
    .first()
    .click();
  await projects
    .getByRole("button", { name: /Start Thermal study · 25, 38 m/ })
    .click();
  await button("Assign scientists").click();
  await page
    .getByLabel("Scientists to assign", { exact: true })
    .selectOption("2");
  await page.keyboard.press("Escape");
  const comparison = projects.getByRole("region", {
    name: "Laboratory staffing",
  });
  await expect(comparison).toContainText(
    "Sample analysis · 2 scientists · 4 hours",
  );
  await expect(comparison).toContainText("Thermal study · 0 scientists");
  await button("Assign scientists").click();
  const scientists = page
    .locator("section")
    .filter({
      has: page.getByRole("heading", { name: "Scientists", exact: true }),
    })
    .last();
  await scientists.getByText("Workplace limits and priorities").click();
  await page.getByLabel(/25, 22 m limit/).selectOption("1");
  await page.keyboard.press("Escape");
  await expect(comparison).toContainText(
    "Sample analysis · 1 scientist · 8 hours",
  );
  await expect(comparison).toContainText(
    "Thermal study · 1 scientist · 8 hours",
  );
  await button("Close").click();
  await button("1x").click();
  await button("Research Tasks").click();
  await expect(comparison).toContainText("Two programmes recorded");
  const sample = comparison.getByRole("progressbar", {
    name: "Sample analysis",
  });
  const thermal = comparison.getByRole("progressbar", {
    name: "Thermal study",
  });
  await button("Assign scientists").click();
  const limit = page.getByLabel(/25, 22 m limit/);
  if (!(await limit.isVisible()))
    await scientists.getByText("Workplace limits and priorities").click();
  await limit.selectOption("0");
  await page.keyboard.press("Escape");
  await expect(comparison).toContainText(
    "Sample analysis · 0 scientists · Paused",
  );
  const paused = await sample.getAttribute("value");
  const active = await thermal.getAttribute("value");
  await expect.poll(() => thermal.getAttribute("value")).not.toBe(active);
  expect(await sample.getAttribute("value")).toBe(paused);
});
