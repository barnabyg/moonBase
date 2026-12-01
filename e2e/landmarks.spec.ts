import { expect, test, type Page } from "@playwright/test";
import { freshSaveWith } from "../test/try-scenarios/save-editing";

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

/** A Campaign an hour in with Survey Expeditions unlocked, paused. */
async function loadSurveyBase(page: Page): Promise<void> {
  await page.goto("/?seed=1");
  await page
    .getByRole("group", { name: "Game speed" })
    .getByRole("button", { name: "Pause", exact: true })
    .click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await (
    await chooser
  ).setFiles({
    name: "landmarks.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(
      freshSaveWith((state) => {
        state.unlockedDesignIds.push("survey-expeditions");
      }),
    ),
  });
}

test("a Robot sent to the old landing site from the Expeditions screen brings back spare Components, and the Landmark is then shown as surveyed", async ({
  page,
}) => {
  await loadSurveyBase(page);
  const panel = page.getByRole("complementary", { name: "Status panel" });
  const notifications = page.getByRole("log", { name: "Notifications" });
  await panel.getByRole("button", { name: "Expeditions" }).click();
  const screen = page.getByRole("dialog", { name: "Expeditions" });

  // Only the Landmark its Designs allow, with how long it takes and what it
  // brings back.
  const site = screen.getByRole("region", { name: "Old landing site" });
  await expect(screen).toContainText("Landmarks, each surveyed once");
  await expect(site).toContainText(
    "back with 15 spare Components, and is surveyed only once",
  );
  await expect(site).toContainText(/away for 8 Earth Days/);
  await expect(
    screen.getByRole("region", { name: "Lava tube skylight" }),
  ).toBeHidden();
  await expect(screen).toContainText("Buried Habitat");

  await site.getByRole("button", { name: "Start: Old landing site" }).click();
  await expect(screen).toContainText("Under way: Old landing site");
  // A second one is refused, saying why.
  await site.getByRole("button", { name: "Start: Old landing site" }).click();
  await expect(screen.getByRole("alert")).toHaveText(
    "An Expedition to the old landing site is already under way.",
  );
  await screen.getByRole("button", { name: "Close" }).click();

  // Skip from event to event until it is back.
  const skip = page.getByRole("button", { name: "Skip to next event" });
  const back = notifications.getByText(
    /Expedition back from the old landing site with 15 spare Components, now in the base's stock/,
  );
  for (let skips = 0; skips < 200 && !(await back.isVisible()); skips++) {
    await skip.click();
    await nextFrame(page);
  }
  await expect(back).toBeVisible();

  await panel.getByRole("button", { name: "Expeditions" }).click();
  await expect(site).toContainText(
    "Surveyed: it brought back 15 spare Components.",
  );
  await expect(
    site.getByRole("button", { name: "Start: Old landing site" }),
  ).toBeHidden();
});
