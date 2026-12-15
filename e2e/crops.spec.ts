import { expect, test } from "@playwright/test";
import { structureEntry, structurePopUp } from "./base-panel";
import { cropSave } from "../test/try-scenarios/campaign";
test("fit a kit, confirm a change of round and restart a staffed crop after a loss", async ({
  page,
}) => {
  await page.goto("/?seed=1");
  const speed = (name: string) =>
    page
      .getByRole("group", { name: "Game speed" })
      .getByRole("button", { name, exact: true })
      .click();
  await speed("Pause");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await (
    await chooser
  ).setFiles({
    name: "crop.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(cropSave()),
  });
  const open = () =>
    structureEntry(page, "Greenhouse").getByRole("button").first().click();
  await open();
  const panel = structurePopUp(page);
  const click = (name: string) =>
    panel.getByRole("button", { name, exact: true }).click();
  await expect(panel.getByRole("button", { name: "Fit kit" })).toBeVisible();
  await click("Fit kit");
  await expect(panel).toContainText("Organic waste");
  await expect(panel).toContainText("5 kg waste yields 1 pack");
  await expect(panel.getByRole("button", { name: "Change now" })).toBeVisible();
  const choice = panel.getByLabel("Round to grow");
  await expect(panel).toContainText("32 kg food");
  await choice.selectOption("fresh");
  await expect(panel).toContainText("24 kg food");
  await expect(panel).toContainText("If changed now, harvest Earth Day");
  await expect(panel).toContainText("Next round harvest Earth Day");
  await expect(panel).toContainText("+5 wellbeing target for 10 Earth Days");
  await choice.selectOption("experimental");
  await expect(panel).toContainText("12 kg food");
  await expect(panel).toContainText("1 crop evidence");
  await click("Change now");
  await expect(panel).toContainText("Science");
  await click("Lose round and change");
  await expect(panel).toContainText("Assign one botanist in Crew jobs");
  await page.getByRole("button", { name: "Crew jobs", exact: true }).click();
  await page.getByLabel("Botanists to assign").selectOption("1");
  await page.keyboard.press("Escape");
  if (!(await panel.isVisible())) await open();
  await expect(panel).toContainText("Before harvest");
  await speed("20x");
  await expect(panel).toContainText("2 packs");
  await expect(
    panel.getByRole("button", { name: "Switch off", exact: true }),
  ).toBeVisible();
  await click("Switch off");
  await click("Switch off and lose this round");
  await expect(
    page.getByText(/Lost 12 kg crop.*No crop evidence/).first(),
  ).toBeVisible();
  await expect(panel).toContainText("Crop evidence 0");
  await choice.selectOption("fresh");
  await click("Change now");
  await click("Switch on");
  await expect(panel).toContainText("1 pack of nutrients");
  await speed("Pause");
  const skip = page.getByRole("button", { name: "Skip to next event" });
  const harvested = panel.getByText(/Harvested locally 24 kg/);
  for (let i = 0; i < 40 && !(await harvested.isVisible()); i++) {
    await skip.click();
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => {
            resolve();
          }),
        ),
    );
  }
  await expect(harvested).toBeVisible();
  await expect(panel).toContainText("Dietary variety until Earth Day");
  await expect(panel).toContainText("Recovered 1 pack");
});
