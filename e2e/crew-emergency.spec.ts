import { expect, test } from "@playwright/test";
import { structureEntry, structurePopUp } from "./base-panel";
import { tryScenarios } from "../test/try-scenarios";

test("stretch food for four residents, see the deadline and restore full rations", async ({
  page,
}) => {
  const scenario = tryScenarios.find((s) => s.id === "crew-emergency");
  if (!scenario) throw Error("Missing crew emergency scenario");
  await page.goto("/?seed=1");
  await page
    .getByRole("group", { name: "Game speed" })
    .getByRole("button", { name: "Pause" })
    .click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await (
    await chooser
  ).setFiles({
    name: "crew.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(scenario.save()),
  });
  await structureEntry(page, "Large-scale Crew Habitat")
    .getByRole("button")
    .first()
    .click();
  const panel = structurePopUp(page);
  await expect(panel).toContainText("10 days of food");
  await expect(panel).toContainText("75% work");
  await panel.getByRole("button", { name: "Half rations" }).click();
  await expect(panel).toContainText("20 days of food");
  await expect(panel).toContainText("unable to work in 10d");
  await expect(panel).toContainText("Nia Okafor");
  await panel.getByRole("button", { name: "Full rations" }).click();
  await expect(panel).toContainText("10 days of food");
  await expect(panel).not.toContainText("unable to work in 10d");
});
