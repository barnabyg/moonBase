import { expect, test, type Page } from "@playwright/test";
import { depositPlantSave } from "../test/deposits-base";
import { structureEntry, structurePopUp } from "./base-panel";

/**
 * Starts a base that prospected for metals, found the metals Deposit and built
 * an extraction plant on it, running for metals and silicon, with the game
 * paused so that nothing moves on between the steps.
 */
async function loadDepositBase(page: Page): Promise<void> {
  await page.goto("/?seed=1");
  await page
    .getByRole("group", { name: "Game speed" })
    .getByRole("button", { name: "Pause", exact: true })
    .click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await (
    await chooser
  ).setFiles({
    name: "deposits.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(depositPlantSave()),
  });
}

test("the Expeditions screen lists the metals Deposit Prospecting found and shows it on the map, and the extraction plant on it says it makes more", async ({
  page,
}) => {
  await loadDepositBase(page);
  await structureEntry(page, "Extraction plant")
    .getByRole("button")
    .first()
    .click();
  await expect(structurePopUp(page)).toContainText(
    /Site\s*making 50% more metals on the metals Deposit, while it runs for metals and silicon/,
  );
  await structurePopUp(page).getByRole("button", { name: "Close" }).click();

  await page
    .getByRole("complementary", { name: "Status panel" })
    .getByRole("button", { name: "Expeditions" })
    .click();
  const screen = page.getByRole("dialog", { name: "Expeditions" });
  // Only silicon's is still to find.
  await expect(
    screen.getByRole("region", { name: "Prospecting for silicon" }),
  ).toContainText("The first one back also finds a silicon Deposit");
  await expect(
    screen.getByRole("region", { name: "Prospecting for metals" }),
  ).not.toContainText("also finds");
  await expect(
    screen.getByRole("region", { name: "Prospecting for metals" }),
  ).toContainText("20 kg of metals and 2 spare Components");
  const deposits = screen.getByRole("region", { name: "Deposits" });
  await expect(deposits).toContainText(
    /Metals Deposit, \d+ m from the Lander: an extraction plant or a large extraction plant standing wholly on it makes 50% more metals while it runs for metals and silicon\./,
  );
  await deposits
    .getByRole("button", { name: "Show the metals Deposit on the map" })
    .click();

  await expect(screen).toBeHidden();
  await expect(page.locator("canvas")).toHaveAttribute("data-marked", "metals");
  const canvas = page.locator("canvas");
  await canvas.hover();
  const tooltip = page.getByRole("tooltip");
  await expect(tooltip).toContainText("50% more metals");
  await page.getByRole("button", { name: "Load", exact: true }).hover();
  await expect(tooltip).toBeHidden();
});
