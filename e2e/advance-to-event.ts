import type { Page } from "@playwright/test";

/** Advance a paused scenario, then wait for the game to draw the result. */
export async function advanceToEvent(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        window.dispatchEvent(new Event("moonbase:advance-to-event"));
        requestAnimationFrame(() => {
          resolve();
        });
      }),
  );
}
