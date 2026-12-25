import { advanceToEvent } from "./advance-to-event";
import { expect, type Page } from "@playwright/test";

/** Advances from event to event until the notification list shows the text. */
export async function skipUntil(page: Page, text: string): Promise<void> {
  const notifications = page.getByRole("log", { name: "Notifications" });
  for (let skips = 0; skips < 30; skips++) {
    // The list is hidden, and so not found, until the first event.
    if (
      (await notifications.isVisible()) &&
      (await notifications.textContent())?.includes(text) === true
    ) {
      return;
    }
    await advanceToEvent(page);
  }
  await expect(notifications).toContainText(text);
}
