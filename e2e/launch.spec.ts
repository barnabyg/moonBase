import { expect, test, type Page } from "@playwright/test";
import { catalogue } from "../src/catalogue";
import { structuresList } from "./base-panel";
import { placeOnClearGround } from "./placement";

const grant = catalogue.programmeGrantMillionDollars;
/** The starting stock's battery modules and cabinets, as the status panel lists them, one after the other. */
const batteries = (() => {
  const count = (id: string) =>
    catalogue.startingStock.find((stock) => stock.componentId === id)?.count ??
    0;
  const plural = (n: number, word: string) =>
    `${n} ${word}${n === 1 ? "" : "s"}`;
  return `${plural(count("battery-module"), "battery module")} ${plural(count("battery-cabinet"), "battery cabinet")}`;
})();
const fee = catalogue.launch.feeMillionDollars;
/** The Launch fee, and two solar panels and an array mast. */
const manifestCost =
  fee +
  catalogue.launch.items.reduce(
    (sum, item) =>
      sum +
      ({ "solar-panel": 2, "array-mast": 1 }[item.id] ?? 0) *
        item.priceMillionDollars,
    0,
  );

/** Clicks "Skip to next event" until the notification list shows the text. */
async function skipUntil(page: Page, text: string): Promise<void> {
  const skip = page.getByRole("button", { name: "Skip to next event" });
  const notifications = page.getByRole("log", { name: "Notifications" });
  for (let skips = 0; skips < 30; skips++) {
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

test("the Lander brings a paid-for manifest from Earth, and its cargo joins the base's stock", async ({
  page,
}) => {
  await page.goto("/?seed=1");
  await page.getByRole("tab", { name: "Build", exact: true }).click();
  const buildMenu = page.getByRole("complementary", { name: "Build menu" });
  await buildMenu.getByRole("button", { name: /Solar array/ }).click();
  await placeOnClearGround(page);
  await buildMenu.getByRole("button", { name: /Inflatable Habitat/ }).click();
  await placeOnClearGround(page);
  await page.getByRole("tab", { name: "Status", exact: true }).click();
  await skipUntil(page, "Inflatable Habitat commissioned");

  // The Habitat can't get through a Night with no battery bank built, and
  // unshielded it can't take a Solar Particle Event on top of a round trip,
  // so the Mission Director waits aboard the Lander until both are past.
  await skipUntil(page, "Daylight has come");
  await skipUntil(page, "Solar Particle Event over");
  const structures = structuresList(page);
  await structures.getByRole("button", { name: "Move in" }).click();
  await expect(
    page.getByRole("status", { name: "Mission Director" }),
  ).toContainText("Living in the Inflatable Habitat");

  const stock = page.getByRole("status", { name: "Base's stock" });
  // The Machines' Maintenance after the cold of Night has used some or all
  // of the spare Components.
  await expect(stock).toHaveText(
    new RegExp(
      String.raw`^${batteries} 4 mast poles 4 light heads( \d+ spare components)?$`,
    ),
  );
  const send = page.getByRole("button", { name: "Send the Lander" });
  const warning = page.getByRole("dialog", { name: "Send the Lander empty?" });
  await send.click();
  await expect(
    warning.getByRole("button", { name: "Review Exports" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(send).toBeFocused();
  await expect(page.getByRole("status", { name: "Lander" })).toContainText(
    "landed · free to fly",
  );
  await page.getByRole("button", { name: "Launch manifest" }).click();
  const screen = page.getByRole("dialog", { name: "Launch manifest" });
  await screen.getByRole("button", { name: "Add one Solar panel" }).click();
  await screen.getByRole("button", { name: "Add one Solar panel" }).click();
  await screen.getByRole("button", { name: "Add one Array mast" }).click();
  await expect(screen.getByRole("status", { name: "Launch cost" })).toHaveText(
    `Cost: $${manifestCost}M of $${grant}M Funding, including the $${fee}M Launch fee`,
  );
  await screen.getByRole("button", { name: "Close" }).click();

  await send.click();
  await warning.getByRole("button", { name: "Review Exports" }).click();
  await expect(screen.getByRole("tab", { name: "Exports" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await screen.getByRole("tab", { name: "Imports" }).click();
  await expect(
    screen.getByRole("status", { name: "Launch cost" }),
  ).toContainText("$" + String(manifestCost) + "M");
  await screen.getByRole("button", { name: "Close" }).click();
  await send.click();
  await page.getByRole("button", { name: "Send empty" }).click();
  const lander = page.getByRole("status", { name: "Lander" });
  await expect(lander).toContainText("Lander travelling to Earth");
  await skipUntil(page, "Lander left Earth");
  await expect(page.getByRole("status", { name: "Funding" })).toHaveText(
    `$${grant - manifestCost}M`,
  );
  await skipUntil(page, "Lander landed");

  await expect(lander).toHaveText("Lander landed · free to fly");
  await expect(page.getByRole("status", { name: "Funding" })).toHaveText(
    `$${grant - manifestCost}M`,
  );
  // Maintenance may have used more spare Components meanwhile.
  await expect(stock).toHaveText(
    new RegExp(
      String.raw`^2 solar panels 1 array mast ${batteries} 4 mast poles 4 light heads( \d+ spare components)?$`,
    ),
  );
  await expect(page.getByRole("log", { name: "Notifications" })).toContainText(
    "Lander landed with 2 × Solar panel and 1 × Array mast",
  );
});
