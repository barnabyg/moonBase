import { landerTradeSave } from "../test/try-scenarios/campaign";
import { loadPausedCampaign } from "./paused-campaign";
import { expect, test, type Page } from "@playwright/test";

// A second Rover, and an Expedition for each Rover (#355, ADR-0016).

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
  await loadPausedCampaign(page, 1, landerTradeSave());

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
  const robots = page.getByRole("status", { name: "Robots", exact: true });
  await expect(robots).toHaveText("1");
  await page.getByRole("button", { name: "Send the Lander" }).click();
  await skipUntil(page, /Lander landed with .*Rover/);
  await expect(robots).toHaveText("2");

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
  await expect(robots).toHaveText("2");
  await skipUntil(page, /Expedition back with 200 kg of water ice/);
  await expect(send).toBeEnabled();
  await send.click();
  await expect(underWay).toHaveCount(1);
  await expect(
    screen.getByRole("button", { name: "Start: Water ice" }),
  ).toBeEnabled();
});

test("the manifest keeps the Rover order and accepts a full mixed load", async ({
  page,
}) => {
  const button = await loadPausedCampaign(page, 1, landerTradeSave());
  await button("Launch manifest").click();
  const manifest = page.getByRole("dialog", { name: "Launch manifest" });
  await button("Add one Rover").click();
  await manifest.getByRole("button", { name: "Close" }).click();
  await button("Launch manifest").click();
  await manifest.getByRole("tab", { name: "Exports" }).click();
  const boards = manifest.getByRole("spinbutton", {
    name: /Kilograms of Circuit boards to load/i,
  });
  const value = manifest.getByRole("status", { name: "Export value" });
  await boards.fill("100");
  await boards.press("Enter");
  await expect(value).toContainText("$300M");
  await boards.fill("60");
  await boards.press("Enter");
  const samples = manifest.getByRole("spinbutton", {
    name: "Kilograms of Samples to load",
  });
  await samples.fill("40");
  await samples.press("Enter");
  await expect(value).toContainText("$350M");
  await manifest.getByRole("tab", { name: "Imports" }).click();
  await expect(button("Remove one Rover")).toBeEnabled();
  await expect(button("Add one Rover")).toBeDisabled();
  await manifest.getByRole("button", { name: "Close" }).click();
  await button("Send the Lander").click();
  await expect(page.getByRole("status", { name: "Lander" })).toContainText(
    "travelling to Earth",
  );
  await skipUntil(page, /Lander reached Earth/);
  await expect(page.getByRole("status", { name: "Funding" })).toHaveText(
    "$1000M",
  );
});
