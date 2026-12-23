import { expect, test, type Locator, type Page } from "@playwright/test";
import { structuresList } from "./base-panel";
import { fillColour, shownBefore, tokenColour } from "./meters";
import { placeOnClearGround } from "./placement";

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

test("oxygen and water run down in the Habitat, warnings come without pausing the game, and the battery running flat at Night ends the Campaign", async ({
  page,
}) => {
  await page.goto("/?seed=1");
  const panel = page.getByRole("complementary", { name: "Status panel" });
  const speeds = page.getByRole("group", { name: "Game speed" });
  const twentyTimes = speeds.getByRole("button", { name: "20x" });
  // Paused until the Structures are placed, so that the Machines, driving
  // about meanwhile, are where they always are when they are.
  await speeds.getByRole("button", { name: "Pause" }).click();
  const oxygen = panel.getByRole("status", { name: "Oxygen", exact: true });
  const water = panel.getByRole("status", { name: "Water", exact: true });
  // The Living line, which says whether the Habitat has power.
  const living = panel.getByRole("status", { name: "Mission Director" });
  const radiationDose = panel.getByRole("status", { name: "Radiation Dose" });
  await expect(oxygen).toHaveText(
    "Oxygen 25.0 of 100 kg · safe aboard the Lander",
  );
  await expect(water).toHaveText(
    "Water 108.0 of 400 kg · safe aboard the Lander",
  );
  // Each has a bar showing how full the base's store of it is, in percent.
  const filled = (line: Locator) =>
    line
      .locator(".meter__fill")
      .evaluate((bar) => Number.parseFloat((bar as HTMLElement).style.width));
  await expect(oxygen.locator(".meter")).toBeVisible();
  expect(await filled(oxygen)).toBe(25);
  expect(await filled(water)).toBe(27);
  // Green, as more is better, unlike the Radiation Dose's bar, which is
  // neutral while it is well clear of its limit.
  await expect(oxygen.locator(".meter")).toHaveClass(/meter--level/);
  expect(await fillColour(oxygen.locator(".meter"))).toBe(
    await tokenColour(page, "--good"),
  );
  await expect(radiationDose.locator(".meter")).toHaveClass(/meter--limit/);
  expect(await fillColour(radiationDose.locator(".meter"))).toBe(
    await tokenColour(page, "--progress"),
  );
  await expect(living).toHaveText("Living aboard the Lander");
  await expect(radiationDose).toHaveText(
    "Radiation 0.0 / 600 mSv · none aboard the Lander",
  );

  await page.getByRole("tab", { name: "Build", exact: true }).click();
  const buildMenu = page.getByRole("complementary", { name: "Build menu" });
  for (const structure of [
    /Solar array/,
    /Battery bank/,
    /Inflatable Habitat/,
  ]) {
    await buildMenu.getByRole("button", { name: structure }).click();
    await placeOnClearGround(page);
  }
  await page.getByRole("tab", { name: "Status", exact: true }).click();
  // Frames come slowly with software rendering in CI, so run at 20x to see
  // the clock move (as in startup.spec.ts).
  await twentyTimes.click();
  const skip = page.getByRole("button", { name: "Skip to next event" });
  const notifications = page.getByRole("log", { name: "Notifications" });

  /** Clicks "Skip to next event" until the target shows, checking only once a frame has drawn the skip. */
  const skipUntil = async (target: Locator) => {
    for (let skips = 0; skips < 10 && !(await target.isVisible()); skips++) {
      await skip.click();
      await nextFrame(page);
    }
    await expect(target).toBeVisible();
  };

  await skipUntil(notifications.getByText("Inflatable Habitat commissioned"));
  await structuresList(page).getByRole("button", { name: "Move in" }).click();
  await expect(oxygen).toHaveText(/^Oxygen 2\d\.\d of 100 kg · lasts 2[89]d/);
  await expect(water).toHaveText(/^Water \d+\.\d of 400 kg · lasts (29|30)d/);
  await expect(living).toHaveText(
    /^Living in the Inflatable Habitat · power fails in \d+d/,
  );
  await expect(radiationDose).toHaveText(
    /^Radiation \d+\.\d \/ 600 mSv · \+30\.0 a day, limit in (19|20)d/,
  );

  await skipUntil(
    notifications.getByText("Habitat power will fail in 1 Earth Day"),
  );
  await expect(twentyTimes).toHaveAttribute("aria-pressed", "true");
  // The line is shown as a warning, in its colour and with a sign before
  // its words, so not by colour alone.
  await expect(living).toHaveClass(/stat--warning/);
  expect(await shownBefore(living.locator(".stat__value"))).toContain("⚠");
  const clock = page.getByRole("status", { name: "Game clock" });
  const warnedAt = await clock.textContent();
  await expect(clock).not.toHaveText(warnedAt ?? "");

  // Paused, so that the next warnings come from skips rather than while
  // running between clicks.
  await speeds.getByRole("button", { name: "Pause" }).click();
  await skipUntil(notifications.getByText("Habitat power will fail in 1 hour"));
  // Then left to run, without clicking anything the game-over screen could
  // cover, until the battery runs flat.
  await twentyTimes.click();
  const gameOver = page.getByRole("dialog", { name: "Game over" });
  await expect(gameOver).toBeVisible();
  await expect(gameOver).toContainText(
    /Habitat power failed on Earth Day \d+, \d{2}:\d{2}, and the Mission Director died at once\./,
  );
  await expect(living).toHaveText(
    "Living in the Inflatable Habitat · power failed",
  );
  const diedAt = await clock.textContent();
  await page.waitForTimeout(1_000);
  await expect(clock).toHaveText(diedAt ?? "");
  // Nothing can go on after a death, so Escape leaves the screen up.
  await page.keyboard.press("Escape");
  await expect(gameOver).toBeVisible();

  await gameOver.getByRole("button", { name: "Start a new Campaign" }).click();

  await expect(gameOver).toBeHidden();
  await expect(clock).toHaveText(/^Earth Day 1, /);
  await expect(oxygen).toHaveText(
    "Oxygen 25.0 of 100 kg · safe aboard the Lander",
  );
  await expect(living).toHaveText("Living aboard the Lander");
});
