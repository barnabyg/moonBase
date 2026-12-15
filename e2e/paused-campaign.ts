import type { Page } from "@playwright/test";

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
  return button;
}
