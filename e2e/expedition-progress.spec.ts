import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * Waits until the game has drawn a frame. The game updates its interface in
 * each animation frame, and a callback added now runs after the game's.
 */
async function nextFrame(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          resolve();
        });
      }),
  );
}

/** How many pieces of the Rover's tracks the map draws, as the 3D view says on its element. */
async function tracksDrawn(page: Page): Promise<number> {
  await nextFrame(page);
  return Number(await page.locator("canvas").getAttribute("data-rover-tracks"));
}

/** Skips from event to event until a notification shows. */
async function skipUntil(page: Page, notification: Locator): Promise<void> {
  const skip = page.getByRole("button", { name: "Skip to next event" });
  for (
    let skips = 0;
    skips < 60 && !(await notification.isVisible());
    skips++
  ) {
    await skip.click();
    await nextFrame(page);
  }
  await expect(notification).toBeVisible();
}

test("the Expeditions screen shows how far along the Expedition under way is, leg by leg, with the time left, and the map shows the Rover's tracks", async ({
  page,
}) => {
  await page.goto("/?seed=1");
  const panel = page.getByRole("complementary", { name: "Status panel" });
  const notifications = page.getByRole("log", { name: "Notifications" });
  const speed = page.getByRole("group", { name: "Game speed" });
  await speed.getByRole("button", { name: "Pause" }).click();
  expect(await tracksDrawn(page)).toBe(0);

  await panel.getByRole("button", { name: "Expeditions" }).click();
  const screen = page.getByRole("dialog", { name: "Expeditions" });
  const track = screen.getByRole("progressbar", {
    name: "Expedition progress",
  });
  const leg = (name: string) => track.locator(`[data-leg="${name}"]`);
  // With none under way there is no track.
  await expect(track).toBeHidden();

  await screen.getByRole("button", { name: "Start: Water ice" }).click();
  // Its legs, the first under way, and the same in words for whoever can't
  // see them; the sentence stays.
  await expect(track).toBeVisible();
  await expect(track).toHaveAttribute(
    "aria-valuetext",
    "Leg 1 of 3, out to the map edge: yet to set off",
  );
  await expect(track).toHaveAttribute("aria-valuenow", "0");
  await expect(leg("out")).toHaveAttribute("data-state", "under-way");
  await expect(leg("out")).toHaveText("Outyet to set off");
  await expect(leg("away")).toHaveAttribute("data-state", "to-come");
  await expect(leg("away")).toHaveText("Away3d");
  await expect(leg("back")).toHaveText("Back");
  await expect(
    screen.getByRole("status", { name: "Expedition under way" }),
  ).toHaveText(/^Leaving once the Robot/);
  await screen.getByRole("button", { name: "Close" }).click();

  // Once it has left the map it is on its second leg, with all its time
  // away still to go, and its tracks run out to the map edge.
  await skipUntil(page, notifications.getByText(/Expedition left the map/));
  const tracksOut = await tracksDrawn(page);
  expect(tracksOut).toBeGreaterThan(0);
  await panel.getByRole("button", { name: "Expeditions" }).click();
  await expect(track).toHaveAttribute(
    "aria-valuetext",
    "Leg 2 of 3, away: 3 Earth Days left of 3 Earth Days",
  );
  await expect(track).toHaveAttribute("aria-valuenow", "33");
  await expect(leg("out")).toHaveAttribute("data-state", "done");
  await expect(leg("out")).toHaveText("Outdone");
  await expect(leg("away")).toHaveAttribute("data-state", "under-way");
  await expect(leg("away")).toHaveText("Away3d left");
  // The card of the one under way, the card saying none is being hidden.
  const card = screen.locator(".screen__card:not([hidden])");
  const height = (await card.boundingBox())?.height;
  await screen.getByRole("button", { name: "Close" }).click();

  // The game runs on while the screen is open, and the track moves with it:
  // the time left counts down and the leg fills, and the card keeps its
  // height.
  await speed.getByRole("button", { name: "20x" }).click();
  await panel.getByRole("button", { name: "Expeditions" }).click();
  await expect(track).toHaveAttribute(
    "aria-valuetext",
    /^Leg 2 of 3, away: 2 Earth Days \d+ hours? left of 3 Earth Days$/,
  );
  await expect(leg("away")).toHaveText(/^Away2d \d+h left$/);
  await expect
    .poll(async () => Number(await track.getAttribute("aria-valuenow")))
    .toBeGreaterThan(33);
  await expect
    .poll(() =>
      leg("away")
        .locator(".expedition-track__fill")
        .evaluate((fill) => fill.getBoundingClientRect().width),
    )
    .toBeGreaterThan(0);
  expect((await card.boundingBox())?.height).toBe(height);
  await screen.getByRole("button", { name: "Close" }).click();
  await speed.getByRole("button", { name: "Pause" }).click();

  // Back at the stockpile, its tracks run back from the map edge as well.
  await skipUntil(
    page,
    notifications.getByText(/Expedition back with 200 kg of water ice/),
  );
  expect(await tracksDrawn(page)).toBeGreaterThan(tracksOut);
  await panel.getByRole("button", { name: "Expeditions" }).click();
  await expect(track).toBeHidden();
});

test("a Campaign loaded with an Expedition away shows its tracks out to the map edge, and its progress", async ({
  page,
}) => {
  await page.goto("/?seed=1");
  await page
    .getByRole("group", { name: "Game speed" })
    .getByRole("button", { name: "Pause" })
    .click();
  expect(await tracksDrawn(page)).toBe(0);

  // A save with the Robot and the Rover away for water ice.
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await (
    await chooser
  ).setFiles(
    fileURLToPath(
      new URL("../test/saves/version-18.moonbase", import.meta.url),
    ),
  );
  const panel = page.getByRole("complementary", { name: "Status panel" });
  await expect(panel.getByRole("status", { name: "Expedition" })).toHaveText(
    /^Expedition away, back in/,
  );

  // Drawn again from where the save says it left the map.
  await expect.poll(() => tracksDrawn(page)).toBeGreaterThan(0);
  await panel.getByRole("button", { name: "Expeditions" }).click();
  await expect(
    page
      .getByRole("dialog", { name: "Expeditions" })
      .getByRole("progressbar", { name: "Expedition progress" }),
  ).toHaveAttribute(
    "aria-valuetext",
    /^Leg 2 of 3, away: 2 Earth Days left of 3 Earth Days$/,
  );
});
