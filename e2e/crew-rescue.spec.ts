import { expect, test } from "@playwright/test";
import { failedArrivalSave } from "../test/try-scenarios/campaign";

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
