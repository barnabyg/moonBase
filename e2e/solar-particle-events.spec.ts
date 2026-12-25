import { advanceToEvent } from "./advance-to-event";
import { expect, test, type Locator } from "@playwright/test";

test("a Solar Particle Event is announced hours ahead, shown while it is coming and under way, and gives no dose aboard the Lander", async ({
  page,
}) => {
  await page.goto("/?seed=1");
  const panel = page.getByRole("complementary", { name: "Status panel" });
  await page.getByRole("button", { name: "Pause" }).click();
  const notifications = page.getByRole("log", { name: "Notifications" });
  const event = panel.getByRole("status", { name: "Solar Particle Event" });
  const radiationDose = panel.getByRole("status", { name: "Radiation Dose" });

  /** Advances from event to event until the target shows, checking only once a frame has drawn the skip. */
  const skipUntil = async (target: Locator) => {
    for (let skips = 0; skips < 20 && !(await target.isVisible()); skips++) {
      await advanceToEvent(page);
    }
    await expect(target).toBeVisible();
  };

  await expect(event).toHaveText("Solar Particle Event none announced");
  await skipUntil(
    notifications.getByText(/Solar Particle Event coming in 4 hours/),
  );
  await expect(event).toHaveText(
    /^Solar Particle Event starts in 4h, lasts .+ · 10× the dose rate$/,
  );

  await advanceToEvent(page);
  await expect(
    notifications.getByText(/Solar Particle Event under way, for /),
  ).toBeVisible();
  await expect(event).toHaveText(
    /^Solar Particle Event under way, ends in .+ · 10× the dose rate$/,
  );
  await expect(radiationDose).toHaveText(
    "Radiation 0.0 / 600 mSv · none aboard the Lander",
  );

  await advanceToEvent(page);
  await expect(
    notifications.getByText("Solar Particle Event over"),
  ).toBeVisible();
  await expect(event).toHaveText("Solar Particle Event none announced");
});
