import { expect, type Page } from "@playwright/test";
import { loadCampaign } from "../src/simulation";
import { formatClock } from "../src/ui/format";

export async function loadPausedCampaign(
  page: Page,
  seed: number,
  save: string,
) {
  await page.goto("/?seed=" + String(seed));
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Pause").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Load").click();
  await (
    await chooser
  ).setFiles({
    name: "scenario.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
  // setFiles returns before the browser finishes reading the file. Wait for
  // the saved clock to be drawn before advancing the paused scenario.
  const loaded = loadCampaign(save);
  if (!loaded.ok) throw new Error(loaded.message);
  await expect(page.getByRole("status", { name: "Game clock" })).toHaveText(
    formatClock(loaded.campaign.snapshot().clock),
  );
  return button;
}
