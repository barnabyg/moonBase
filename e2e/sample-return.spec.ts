import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// Sample return (#354): an Expedition that brings back samples, sold on the
// Launch manifest's Exports tab at a price that falls as more are sold.

/**
 * The base of the version-42 sample save, in Daylight with the Mission Director
 * in the Habitat and the Lander free to fly, with Sample return unlocked.
 */
function sampleReturnSave(): {
  name: string;
  mimeType: string;
  buffer: Buffer;
} {
  const save = JSON.parse(
    readFileSync(
      new URL("../test/saves/version-42.moonbase", import.meta.url),
      "utf8",
    ),
  ) as { state: { unlockedDesignIds: string[] } };
  save.state.unlockedDesignIds.push("survey-expeditions", "sample-return");
  return {
    name: "sample-return.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(save)),
  };
}

/** Clicks "Skip to next event" until the notification list shows the text. */
async function skipUntil(page: Page, text: string): Promise<void> {
  const skip = page.getByRole("button", { name: "Skip to next event" });
  const notifications = page.getByRole("log", { name: "Notifications" });
  for (let skips = 0; skips < 40; skips++) {
    // The list is hidden, and so not found, until the first event.
    if (
      (await notifications.isVisible()) &&
      (await notifications.textContent())?.includes(text) === true
    ) {
      return;
    }
    await skip.click();
  }
  await expect(notifications).toContainText(text);
}

/** "$700M" as 700. */
function millionDollars(text: string | null): number {
  const found = /\$(\d+(?:\.\d+)?)M/.exec(text ?? "");
  if (found?.[1] === undefined) throw new Error(`No amount in "${text}".`);
  return Number(found[1]);
}

test("a sample return brings back samples, which load on the Exports tab and sell for what it said as the Lander reaches Earth", async ({
  page,
}) => {
  await page.goto("/?seed=1");
  await page
    .getByRole("group", { name: "Game speed" })
    .getByRole("button", { name: "Pause" })
    .click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await (await chooser).setFiles(sampleReturnSave());
  const funding = page.getByRole("status", { name: "Funding" });
  await expect(funding).toHaveText("$650M");

  await page.getByRole("button", { name: "Guide", exact: true }).click();
  const guide = page.getByRole("dialog", { name: "Guide" });
  await expect(
    guide.getByRole("article", { name: "Launches and Funding" }),
  ).toContainText(
    "Samples sell for less as more are sold: $4.25M a kg for the first 40 kg, $4M for the next 40 kg, $3.75M for the next 40 kg and $3.5M from 120 kg on.",
  );
  await guide.getByRole("button", { name: "Close" }).click();

  const panel = page.getByRole("complementary", { name: "Status panel" });
  await panel.getByRole("button", { name: "Expeditions" }).click();
  const expeditions = page.getByRole("dialog", { name: "Expeditions" });
  const row = expeditions.getByRole("region", { name: "Sample return" });
  await expect(row).toContainText("It comes back with 40 kg of samples.");
  await expect(row).toContainText("away for 8 Earth Days");
  await row.getByRole("button", { name: "Start: Sample return" }).click();
  await expeditions.getByRole("button", { name: "Close" }).click();
  await skipUntil(page, "Expedition back with 40 kg of samples");

  await page.getByRole("button", { name: "Launch manifest" }).click();
  const manifest = page.getByRole("dialog", { name: "Launch manifest" });
  await manifest.getByRole("tab", { name: "Exports" }).click();
  const samples = manifest.getByRole("row", { name: /Samples/ });
  // In stock, aboard, and what the next kilogram sells for.
  await expect(samples).toContainText("40 kg0 kg$4.25M a kg next");
  const kilograms = manifest.getByRole("spinbutton", {
    name: "Kilograms of Samples to load",
  });
  await kilograms.fill("40");
  await kilograms.press("Enter");
  const value = manifest.getByRole("status", { name: "Export value" });
  await expect(value).toHaveText(
    "Value: $170M, sold when the Lander reaches Earth",
  );
  // The next would sell for less.
  await expect(samples).toContainText("$4M a kg next");
  const before = millionDollars(await funding.textContent());
  const said = millionDollars(await value.textContent());
  await manifest.getByRole("tab", { name: "Imports" }).click();
  await expect(
    manifest.getByRole("status", { name: "Launch cost" }),
  ).toContainText("$170M from the Exports to load");
  await manifest.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Send the Lander" }).click();
  await skipUntil(page, "Lander reached Earth");

  await expect(page.getByRole("log", { name: "Notifications" })).toContainText(
    "sold 40 kg of samples for $170M",
  );
  await expect(funding).toHaveText(`$${before + said}M`);
});
