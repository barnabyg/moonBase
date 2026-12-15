import { expect, test } from "@playwright/test";
import { vaults } from "../test/try-scenarios/vaults";

test("inspect vaults, split a team and partially evacuate a Broken vault", async ({
  page,
}) => {
  const save = vaults.save();
  await page.goto("/?seed=1");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Pause").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Load").click();
  await (
    await chooser
  ).setFiles({
    name: "vaults.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
  await button("Crew jobs").click();
  const summary = page.getByText("Crew vaults", { exact: true });
  await summary.click();
  const card = page.locator("details").filter({ has: summary });
  const target = card.getByLabel("Move to");
  const move = button("Move resident");
  await expect(card).toContainText("500 kg oxygen");
  await target.selectOption("broken");
  await expect(card).toContainText("Repair the Broken");
  await expect(move).toBeDisabled();
  await target.selectOption("isolated");
  await expect(card).toContainText("Connect the vault");
  await expect(move).toBeDisabled();
  await target.selectOption("east");
  await expect(card).toContainText("Vault 2 → 1 occupied · 1.25 kW");
  await move.click();
  await expect(card).toContainText("Vault 1 · 1 occupied");
  await expect(card).toContainText("Vault 2 · 1 occupied");
  await card.getByLabel("Resident to move").selectOption({ index: 2 });
  await target.selectOption("east");
  await move.click();
  await expect(card).toContainText("Vault 3 · 1 occupied");
  await expect(card).toContainText("Vault 2 · 2 occupied");
  await page.keyboard.press("Escape");
  const download = page.waitForEvent("download");
  await button("Save").click();
  const file = await (await download).path();
  await page.reload();
  await button("Pause").click();
  const reload = page.waitForEvent("filechooser");
  await button("Load").click();
  await (await reload).setFiles(file);
  await button("Crew jobs").click();
  await summary.click();
  await expect(card).toContainText("Vault 2 · 2 occupied");
});
