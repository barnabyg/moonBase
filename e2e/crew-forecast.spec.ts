import { expect, test } from "@playwright/test";
import { crewLaunchSave } from "../test/try-scenarios/campaign";

test("compare one and four at 20x and reconsider the risk after an edit", async ({
  page,
}) => {
  const save = crewLaunchSave();
  await page.goto("/?seed=1");
  const speed = page.getByRole("group", { name: "Game speed" });
  await speed.getByRole("button", { name: "Pause" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await (
    await chooser
  ).setFiles({
    name: "compare.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
  await expect(
    page.getByRole("button", { name: "Send the Lander" }),
  ).toBeVisible();
  await speed.getByRole("button", { name: "20x" }).click();
  await page.getByRole("button", { name: "Launch manifest" }).click();
  const dialog = page.getByRole("dialog", { name: "Launch manifest" });
  const compare = dialog.getByRole("region", { name: "Expansion forecast" });
  await dialog
    .getByRole("button", { name: "Add one Packaged food, 32 kg" })
    .click();
  await dialog.getByRole("button", { name: "Book Nia Okafor" }).click();
  await expect(compare).toContainText("40 days of food");
  for (const name of ["Esteban Reyes", "Yuki Ito", "Ada Chen"])
    await dialog.getByRole("button", { name: "Book " + name }).click();
  await expect(compare).toContainText("10 days of food");
  await expect(compare).toContainText("Night");
  await dialog
    .getByRole("button", { name: "Remove one Packaged food, 32 kg" })
    .click();
  const accept = compare.getByRole("button", { name: "Accept risk" });
  await accept.click();
  await expect(compare).toContainText("Risk accepted");
  await dialog.getByRole("button", { name: "Remove Ada Chen" }).click();
  await expect(accept).toBeVisible();
  await accept.click();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Send the Lander" }).click();
  await page.getByRole("button", { name: "Send empty" }).click();
  await expect(
    page.getByRole("button", { name: "Send the Lander" }),
  ).toBeHidden();
});
