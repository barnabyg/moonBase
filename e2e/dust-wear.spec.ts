import { advanceToEvent } from "./advance-to-event";
import { expect, test, type Locator } from "@playwright/test";
import { structureEntry } from "./base-panel";
import { placeOnClearGround } from "./placement";

test("Dust wears a solar array down until a Maintenance Work Order is raised for it", async ({
  page,
}) => {
  await page.goto("/?seed=1");
  const speeds = page.getByRole("group", { name: "Game speed" });
  const notifications = page.getByRole("log", { name: "Notifications" });
  const array = structureEntry(page, /^Solar array/);

  await page.getByRole("tab", { name: "Build", exact: true }).click();
  await page
    .getByRole("complementary", { name: "Build menu" })
    .getByRole("button", { name: /Solar array/ })
    .click();
  await placeOnClearGround(page);
  await speeds.getByRole("button", { name: "20x" }).click();

  // At the fastest speed, its Condition soon shows below 100%.
  await expect(array).toHaveText(/Condition 9\d%/);

  // It takes over a Lunation for Dust to wear it down to the Maintenance
  // threshold, so skip ahead from event to event until a Work Order is
  // raised for its Condition, and not for cleaning, which comes sooner.
  // Usually that is just past the threshold; but a cleaning order the Robot
  // hasn't got to yet, while it maintains the Machines and the Rover that
  // the cold has worn down, takes the Condition in with it, and it is
  // raised again only once the cleaning is done.
  await speeds.getByRole("button", { name: "Pause" }).click();
  const needed = notifications.getByText(
    /Solar array needs Maintenance: Condition down to \d+%/,
  );
  /** Advances from event to event until the target shows, checking only once a frame has drawn the skip. */
  const skipUntil = async (target: Locator) => {
    for (let skips = 0; skips < 40 && !(await target.isVisible()); skips++) {
      await advanceToEvent(page);
    }
    await expect(target).toBeVisible();
  };
  await skipUntil(needed);

  await expect(array).toHaveText(
    /Condition \d+% (working at \d+%, )?Dust coating \d+%, (awaiting|undergoing) Maintenance/,
  );
  await expect(page.getByRole("complementary", { name: "Work" })).toContainText(
    "Maintaining the solar array",
  );
});
