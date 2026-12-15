import { expect, test } from "@playwright/test";
import { structureEntry, structurePopUp } from "./base-panel";
import { tryScenarios } from "../test/try-scenarios";

test("see a return request and improve living conditions without booking a seat", async ({
  page,
}) => {
  const scenario = tryScenarios.find((s) => s.id === "wellbeing");
  if (!scenario) throw Error("Missing wellbeing scenario");
  await page.goto("/?seed=1");
  await page.getByRole("button", { name: "Pause" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await (
    await chooser
  ).setFiles({
    name: "crew.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(scenario.save()),
  });
  const open = page.getByRole("button", { name: "Crew jobs", exact: true });
  await open.click();
  const jobs = page.getByRole("dialog", { name: "Crew jobs" });
  await expect(jobs).toContainText("4 residents");
  const summary = jobs.locator("summary").filter({ hasText: "Wellbeing" });
  await summary.click();
  await expect(jobs).toContainText("Half rations · 4");
  await expect(jobs).toContainText("Return requested by Nia Okafor");
  await jobs
    .locator("summary")
    .filter({ hasText: "Career · Nia Okafor" })
    .click();
  await expect(jobs).toContainText("56.25% work rate");
  await expect(jobs).toContainText("rising to 30");
  await jobs.getByRole("button", { name: "Close" }).click();
  await structureEntry(page, "Large-scale Crew Habitat")
    .getByRole("button")
    .first()
    .click();
  await structurePopUp(page)
    .getByRole("button", { name: "Full rations" })
    .click();
  await page.keyboard.press("Escape");
  await open.click();
  await expect(jobs).toContainText("rising to 90");
  await expect(jobs).toContainText("75% work rate");
  await jobs.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "20x" }).click();
  await open.click();
  await expect(jobs).toContainText(/Wellbeing 2[1-4]\/100/);
  await expect(jobs).not.toContainText("Return requested by Nia Okafor");
  await expect(jobs).toContainText("4 residents");
});
