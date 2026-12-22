import { expect, test } from "@playwright/test";
import { loadPausedCampaign } from "./paused-campaign";
import { fieldworkSave } from "../test/try-scenarios/campaign";
test("send a geologist to a known Deposit and spend returned field evidence", async ({
  page,
}) => {
  const save = fieldworkSave();
  const button = await loadPausedCampaign(page, 1, save);
  await button("Expeditions").click();
  const screen = page.getByRole("dialog", { name: "Expeditions" });
  await screen.getByText("Plan fieldwork").click();
  await expect(screen).toContainText("6.4 kg food");
  await screen.getByRole("button", { name: "Visit Metals Deposit" }).click();
  await expect(
    screen.getByRole("button", { name: "Recall geologist" }),
  ).toBeVisible();
  await screen.getByRole("button", { name: "Close" }).click();
  const back = page.getByText(/Field evidence returned/).first();
  for (let i = 0; i < 80 && !(await back.isVisible()); i++) {
    await button("Skip to next event").click();
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => {
            resolve();
          });
        }),
    );
  }
  await expect(back).toBeVisible();
  await button("Research Tasks").click();
  await page.getByRole("tab", { name: "Staffed projects" }).click();
  const card = page.locator('[data-project="field-geology"]');
  await expect(card).toContainText("Field evidence in stock: 1");
  await card.getByRole("button", { name: /Start Field geology/ }).click();
  await expect(card).toContainText("Sample collected");
});

test("manage the only Rover by keyboard and recall its geologist", async ({
  page,
}) => {
  const button = await loadPausedCampaign(page, 1, fieldworkSave());
  await button("Expeditions").click();
  const screen = page.getByRole("dialog", { name: "Expeditions" });
  await screen.getByText("Plan fieldwork").click();
  await button("Visit Metals Deposit").click();
  await screen.getByRole("button", { name: "Close" }).click();
  await expect(button("Expeditions")).toBeDisabled();
  await expect(button("Expeditions")).toHaveAccessibleDescription(
    "No Rover is free.",
  );
  await button("Manage trip").press("Enter");
  await button("Recall geologist").press("Space");
  // Still boarding in the paused game, so recall frees the Rover immediately.
  await expect(button("Visit Metals Deposit")).toBeEnabled();
  await screen.getByRole("button", { name: "Close" }).click();
  await expect(button("Expeditions")).toBeEnabled();
});
