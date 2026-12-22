import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// A second Rover, and an Expedition for each Rover (#355, ADR-0016).

/**
 * The base of the version-42 sample save, in Daylight with the Mission
 * Director in the Habitat and the Lander free to fly, its one Robot and one
 * Rover, with Robots, Survey and Prospecting Expeditions and Rovers unlocked.
 */
function roversSave(): { name: string; mimeType: string; buffer: Buffer } {
  const save = JSON.parse(
    readFileSync(
      new URL("../test/saves/version-42.moonbase", import.meta.url),
      "utf8",
    ),
  ) as { state: { unlockedDesignIds: string[] } };
  save.state.unlockedDesignIds.push(
    "robots",
    "survey-expeditions",
    "prospecting-expeditions",
    "rovers",
  );
  return {
    name: "rovers.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(save)),
  };
}

/** Clicks "Skip to next event" until the notification list shows the text. */
async function skipUntil(page: Page, text: string | RegExp): Promise<void> {
  const skip = page.getByRole("button", { name: "Skip to next event" });
  const notifications = page.getByRole("log", { name: "Notifications" });
  const shown = notifications.getByText(text);
  for (let skips = 0; skips < 60; skips++) {
    // The list is hidden, and so not found, until the first event.
    if ((await shown.count()) > 0) return;
    await skip.click();
  }
  await expect(shown.first()).toBeVisible();
}

test("a Rover bought on the Launch manifest lands, and with a second Robot two Expeditions go from the Expeditions screen at once, each on a card of its own", async ({
  page,
}) => {
  await page.goto("/?seed=1");
  await page
    .getByRole("group", { name: "Game speed" })
    .getByRole("button", { name: "Pause" })
    .click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await (await chooser).setFiles(roversSave());

  // A Rover costs what a Robot does; the base has one of each.
  await page.getByRole("button", { name: "Launch manifest" }).click();
  const manifest = page.getByRole("dialog", { name: "Launch manifest" });
  const roverRow = manifest.getByRole("row", { name: /^Rover\b/ });
  await expect(roverRow).toContainText("300 kg, $50M");
  await expect(roverRow.locator(".launch-manifest__held")).toHaveText("1");
  const addRover = manifest.getByRole("button", { name: "Add one Rover" });
  await addRover.click();
  await expect(addRover).toBeDisabled();
  await expect(roverRow).toContainText("Fleet limit: 2 Rovers");
  await manifest.getByRole("button", { name: "Remove one Rover" }).click();
  await expect(addRover).toBeEnabled();
  await addRover.click();
  await manifest.getByRole("button", { name: "Add one Robot" }).click();
  await manifest.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Send the Lander" }).click();
  await page.getByRole("button", { name: "Send empty" }).click();
  await skipUntil(page, /Lander landed with .*Rover/);

  await page.getByRole("button", { name: "Launch manifest" }).click();
  await expect(addRover).toBeDisabled();
  await expect(roverRow.locator(".launch-manifest__held")).toHaveText("2");
  await manifest.getByRole("button", { name: "Close" }).click();

  const panel = page.getByRole("complementary", { name: "Status panel" });
  await panel.getByRole("button", { name: "Expeditions" }).click();
  const screen = page.getByRole("dialog", { name: "Expeditions" });
  const fleet = screen.getByRole("status", { name: "Rovers and Robots free" });
  await expect(fleet).toHaveText(
    "Free: 2 of 2 Rovers, 2 of 2 Robots. Sending one leaves 1 Robot at the base.",
  );
  // Each type's row names the Rover that would go.
  await expect(
    screen.getByRole("status", { name: "Water ice: what it costs the Rover" }),
  ).toHaveText(/^Rover [12] \d+% now: away for /);

  await screen.getByRole("button", { name: "Start: Water ice" }).click();
  const send = panel.getByRole("button", { name: "Expeditions" });
  await screen.getByRole("button", { name: "Close" }).click();
  await expect(send).toBeEnabled();
  await send.click();
  await screen.getByRole("button", { name: "Start: Survey" }).click();
  const underWay = screen.getByRole("status", { name: "Expedition under way" });
  await expect(underWay).toHaveCount(2);
  await expect(screen).toContainText(/Under way: Water ice, Rover [12]/);
  await expect(screen).toContainText(/Under way: Survey, Rover [12]/);
  await expect(
    screen.getByRole("progressbar", { name: "Expedition progress" }),
  ).toHaveCount(2);
  await expect(fleet).toHaveText(
    "Free: 0 of 2 Rovers, 0 of 2 Robots. Wait for a Rover to return and finish unloading.",
  );

  await expect(
    screen.getByRole("button", { name: "Start: Water ice" }),
  ).toBeDisabled();
  await screen.getByRole("button", { name: "Close" }).click();

  await expect(send).toBeDisabled();
  await expect(
    panel.getByRole("button", { name: "Manage trips" }),
  ).toBeVisible();
  // The status panel counts them once both are off the map.
  const line = panel.getByRole("status", { name: "Expedition" });
  for (let skips = 0; skips < 20; skips++) {
    if (/2 under way, next back in/.test((await line.textContent()) ?? "")) {
      break;
    }
    await page.getByRole("button", { name: "Skip to next event" }).click();
  }
  await expect(line).toHaveText(/^Expedition 2 under way, next back in /);
  await skipUntil(page, /Expedition back with 200 kg of water ice/);
  await expect(send).toBeEnabled();
  await send.click();
  await expect(underWay).toHaveCount(1);
  await expect(
    screen.getByRole("button", { name: "Start: Water ice" }),
  ).toBeEnabled();
});
