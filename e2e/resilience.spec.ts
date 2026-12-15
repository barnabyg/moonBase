import { expect, test } from "@playwright/test";
import { purificationSave } from "../test/try-scenarios/purification";

test("compare water recovery failure and relief without sending the Lander", async ({
  page,
}) => {
  test.setTimeout(240000);
  const save = purificationSave();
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
    name: "water.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
  const send = page.getByRole("button", { name: "Send the Lander" });
  await expect(send).toBeVisible();
  await page.getByRole("button", { name: "Launch manifest" }).click();
  const region = page.getByRole("region", { name: "Expansion forecast" });
  await region
    .getByRole("button", { name: "Compare resilience" })
    .click({ timeout: 10000 });
  await expect(region).toContainText("Largest water recovery offline", {
    timeout: 150000,
  });
  await expect(region).toContainText("Backup low");
  await expect(region).toContainText("Extra water", { timeout: 150000 });
  await page
    .getByRole("dialog", { name: "Launch manifest" })
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await expect(send).toBeVisible();
});
