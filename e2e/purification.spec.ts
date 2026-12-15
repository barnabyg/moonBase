import { expect, test } from "@playwright/test";
import { purificationSave } from "../test/try-scenarios/purification";
test("pair an engineer with a scientist and upgrade a working plant", async ({
  page,
}) => {
  const save = purificationSave();
  await page.goto("/?seed=1");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Pause").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Load").click();
  await (
    await chooser
  ).setFiles({
    name: "study.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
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
    { timeout: 90000 },
  );
  await projects.getByRole("button", { name: /Upgrade plant/ }).click();
  await expect(projects).toContainText("90% installed");
  await projects.getByText("Water balance and recovery capacity").click();
  await expect(projects).toContainText("Running recovery capacity 86.4 kg", {
    timeout: 90000,
  });
});
