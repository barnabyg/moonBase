import { expect, test } from "@playwright/test";
import {
  failedArrivalSave,
  failedVaultSave,
} from "../test/try-scenarios/campaign";

test("rescues an existing resident into a powered spare berth", async ({
  page,
}) => {
  const save = failedVaultSave();
  await page.goto("/?seed=1");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Pause").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Load").click();
  await (
    await chooser
  ).setFiles({
    name: "failed.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
  await button("Launch manifest").click();
  await page.getByLabel("Destination vault").selectOption({ index: 0 });
  await button("Relocate Nia Okafor").click();
  await expect(button("Relocate Nia Okafor")).toHaveCount(0);
  await expect(
    page.getByRole("dialog", { name: "Launch manifest" }),
  ).toContainText("Nia Okafor · scientist · Vault 1, berth 1");
});
test("partial evacuation leaves a visible rescue deadline and permits relocation after repair", async ({
  page,
}) => {
  const save = failedArrivalSave();
  await page.goto("/?seed=1");
  const speed = page.getByRole("group", { name: "Game speed" });
  await speed.getByRole("button", { name: "Pause" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await (
    await chooser
  ).setFiles({
    name: "rescue.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
  await page.getByRole("button", { name: "Send the Lander" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "stranded passengers can fly",
  );
  await page.getByRole("button", { name: "Launch manifest" }).click();
  const dialog = page.getByRole("dialog", { name: "Launch manifest" });
  await expect(dialog).toContainText("4320 min");
  await dialog.getByRole("button", { name: "Relocate Nia Okafor" }).click();
  await expect(dialog).toContainText("Repair the Broken Crew vault");
  await dialog
    .getByRole("button", { name: /Confirm partial evacuation/ })
    .click();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await speed.getByRole("button", { name: "20x" }).click();
  await page.getByRole("button", { name: "Launch manifest" }).click();
  await expect(dialog).toContainText(
    "Nia Okafor · can be booked again at Earth",
  );
  await expect(async () => {
    await dialog
      .getByRole("button", { name: "Relocate Esteban Reyes" })
      .click();
    await expect(dialog).toContainText("1 resident", { timeout: 1000 });
  }).toPass({ timeout: 60000 });
  await expect(dialog).toContainText("waiting at landing site");
});
