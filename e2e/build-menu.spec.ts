import { expect, test, type Page } from "@playwright/test";
import { catalogue } from "../src/catalogue";
import { isPlannedAsItself } from "../src/simulation";
import { groupBuildOptions } from "../src/ui/build-menu-text";
import {
  freshSaveWith,
  unlockEverything,
} from "../test/try-scenarios/save-editing";
import { placeOnClearGround } from "./placement";

/** Opens Build with the game paused so stock stays put between steps. */
async function loadBuildMenu(
  page: Page,
  save = freshSaveWith(unlockEverything),
): Promise<void> {
  await page.goto("/?seed=1");
  await page
    .getByRole("group", { name: "Game speed" })
    .getByRole("button", { name: "Pause" })
    .click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await (
    await chooser
  ).setFiles({
    name: "everything-unlocked.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
  await page.getByRole("tab", { name: "Build", exact: true }).click();
}

const offered = catalogue.structureTypes.filter(isPlannedAsItself);

/** The headings of the build menu's groups that show, in order. */
function headings(page: Page) {
  return page
    .getByRole("complementary", { name: "Build menu" })
    .locator(".build-group:not([hidden]) > summary");
}

/** Matches a group's heading: its label, then a number. */
function heading(label: string): RegExp {
  return new RegExp(String.raw`^${label}\s*\d+(?!\d)`);
}

/**
 * Each shown group's heading number, and the sum of the badges of the
 * Structures with limited stock, excluding shared spares, by group label.
 */
function headingCounts(
  page: Page,
): Promise<{ label: string; heading: string; badges: number }[]> {
  return page
    .getByRole("complementary", { name: "Build menu" })
    .evaluate((menu) =>
      [...menu.querySelectorAll<HTMLElement>(".build-group:not([hidden])")].map(
        (group) => {
          const title = group.querySelector(":scope > summary");
          const badges = [
            ...group.querySelectorAll<HTMLElement>(
              "button:not([hidden], .build-menu__option--driver) .build-menu__stock > span:first-child",
            ),
          ]
            .map((badge) => badge.textContent)
            .filter((text) => text !== "–")
            .reduce((total, text) => total + Number(text), 0);
          return {
            label: title?.firstElementChild?.textContent ?? "",
            heading:
              title?.querySelector(".panel-section__count > span:first-child")
                ?.textContent ?? "",
            badges,
          };
        },
      ),
    );
}

/** Checks that each group's heading counts what its Structures' badges add up to. */
async function expectHeadingsToCountBadges(page: Page): Promise<void> {
  await expect
    .poll(async () =>
      (await headingCounts(page)).filter(
        ({ heading, badges }) => heading !== String(badges),
      ),
    )
    .toEqual([]);
}

test("a new Campaign's build menu shows only the groups that offer something, in the Base panel's order", async ({
  page,
}) => {
  await page.goto("/?seed=1");
  await page.getByRole("tab", { name: "Build", exact: true }).click();
  const starting = new Set(
    catalogue.designs.filter(({ starting }) => starting).map(({ id }) => id),
  );
  const expected = groupBuildOptions(
    offered.filter(({ designId }) => starting.has(designId)),
  );
  expect(expected.length).toBeLessThan(catalogue.structureListGroups.length);
  await expect(headings(page)).toHaveText(
    expected.map(({ label }) => heading(label)),
    { useInnerText: true },
  );
  await expectHeadingsToCountBadges(page);
});

test("with every Design unlocked the build menu lists them by what they are for, sets back those whose Components aren't in stock, and each group folds and stays folded after a reload", async ({
  page,
}) => {
  await loadBuildMenu(page);
  const buildMenu = page.getByRole("complementary", { name: "Build menu" });
  const groups = groupBuildOptions(offered);
  await expect(headings(page)).toHaveText(
    groups.map(({ label }) => heading(label)),
    { useInnerText: true },
  );
  // Each heading counts what the stock could build now, and says so.
  await expectHeadingsToCountBadges(page);
  await expect(
    buildMenu.locator(".build-group > summary", { hasText: /^Power/ }),
  ).toHaveText(/^Power\d+ can be built now from stock$/);

  // A Design is found under its group.
  const power = buildMenu.getByRole("group", { name: "Power" });
  await expect(
    power.getByRole("button", { name: /^Solar array/ }),
  ).toBeVisible();
  await expect(
    buildMenu
      .getByRole("group", { name: "Science" })
      .getByRole("button", { name: /^Infrared telescope/ }),
  ).toBeVisible();

  // What the stock can't supply is set back, in words as well as looks.
  const short = buildMenu.getByRole("button", { name: / 0 available$/ });
  const ready = buildMenu.getByRole("button", {
    name: / [1-9]\d* available$/,
  });
  await expect(short.first()).toBeVisible();
  await expect(ready.first()).toBeVisible();
  await expect(short.first()).toHaveCSS("border-top-style", "dashed");
  await expect(ready.first()).toHaveCSS("border-top-style", "solid");
  await expect(short.first()).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  expect(
    await ready
      .first()
      .evaluate((button) => getComputedStyle(button).backgroundColor),
  ).not.toBe("rgba(0, 0, 0, 0)");

  // A group folds away, with nothing beside its heading but the number.
  const powerHeading = buildMenu.locator(".build-group > summary", {
    hasText: /^Power/,
  });
  await powerHeading.click();
  await expect(power.getByRole("button").first()).toBeHidden();
  await expect(
    buildMenu.getByRole("status", { name: "Power summary" }),
  ).toBeHidden();

  await page.reload();
  await page.getByRole("tab", { name: "Build", exact: true }).click();
  await expect(
    buildMenu.locator(".build-group > summary", { hasText: /^Power/ }),
  ).toBeVisible();
  await expect(
    buildMenu.getByRole("button", { name: /^Solar array/ }),
  ).toBeHidden();
  await expect(
    buildMenu.getByRole("button", { name: /^Battery bank/ }),
  ).toBeHidden();
});

test("a group's heading counts down as a planned Construction takes the stock's Components", async ({
  page,
}) => {
  await loadBuildMenu(page);
  const buildMenu = page.getByRole("complementary", { name: "Build menu" });
  const powerCount = async () =>
    Number(
      (await headingCounts(page)).find(({ label }) => label === "Power")
        ?.heading,
    );
  await expectHeadingsToCountBadges(page);
  const before = await powerCount();
  expect(before).toBeGreaterThan(0);

  await buildMenu.getByRole("button", { name: /^Battery bank \d+/ }).click();
  await placeOnClearGround(page);
  await expect(page.getByRole("status", { name: "Placement" })).toContainText(
    "planned.",
  );
  await expect.poll(powerCount).toBeLessThan(before);
  await expectHeadingsToCountBadges(page);
});

test("the grouped build menu fits a narrow left column without cutting a Design's name or badge", async ({
  page,
}) => {
  await loadBuildMenu(page);
  // As narrow as the left column gets on a small window.
  await page.addStyleTag({ content: ".left-column { width: 290px; }" });
  const buildMenu = page.getByRole("complementary", { name: "Build menu" });
  await expect(
    buildMenu.getByRole("button", { name: /^Solar array/ }),
  ).toBeVisible();
  const overflowing = await buildMenu.evaluate((menu) =>
    [menu, ...menu.querySelectorAll("button, summary")]
      .filter((element) => element.scrollWidth > element.clientWidth + 1)
      .map((element) => element.textContent),
  );
  expect(overflowing).toEqual([]);
});

for (const { stock, plain, shielded } of [
  { stock: "plain only", plain: 1, shielded: 0 },
  { stock: "shielded only", plain: 0, shielded: 1 },
  { stock: "both cabinets", plain: 1, shielded: 1 },
]) {
  test(`Power offers each battery bank with its own cabinet and shared modules (${stock})`, async ({
    page,
  }) => {
    const save = freshSaveWith((state) => {
      unlockEverything(state);
      // Enough modules for one bank of each size.
      const counts = new Map([
        ["battery-module", 3],
        ["large-battery-module", 4],
        ["battery-cabinet", plain],
        ["large-battery-cabinet", plain],
        ["whipple-cabinet", shielded],
        ["large-whipple-cabinet", shielded],
      ]);
      for (const part of state.stockpile.components) {
        part.count = counts.get(part.componentId) ?? part.count;
      }
    });
    await loadBuildMenu(page, save);
    const power = page
      .getByRole("complementary", { name: "Build menu" })
      .getByRole("group", { name: "Power" });
    await expect(
      power.getByRole("button", {
        name: /^Whipple-shielded large battery bank/,
      }),
    ).toBeVisible();
    await expect(power.getByRole("checkbox")).toHaveCount(0);
    const powerCount = async () =>
      Number(
        (await headingCounts(page)).find(({ label }) => label === "Power")
          ?.heading,
      );
    const before = await powerCount();
    const placement = page.getByRole("status", { name: "Placement" });
    for (const [standard, protectedBank] of [
      ["Battery bank", "Whipple-shielded battery bank"],
      ["Large battery bank", "Whipple-shielded large battery bank"],
    ] as const) {
      const bank = (name: string, count: number) =>
        power.getByRole("button", {
          name: `${name} ${count} available`,
          exact: true,
        });
      await expect(bank(standard, plain)).toBeVisible();
      await expect(bank(protectedBank, shielded)).toBeVisible();
      const chosen = shielded ? protectedBank : standard;
      await bank(chosen, 1).click();
      await expect(placement).not.toContainText("will wait");
      await placeOnClearGround(page);
      await expect(placement).toContainText(`${chosen} planned.`);
      await expect(bank(standard, 0)).toBeVisible();
      await expect(bank(protectedBank, 0)).toBeVisible();
    }
    // Two sets of modules, even when the four choices are all available.
    await expect.poll(powerCount).toBe(before - 2);
  });
}

test("a planned Whipple-shielded large battery bank imports its own cabinet", async ({
  page,
}) => {
  await loadBuildMenu(page);
  await page
    .getByRole("button", { name: /^Whipple-shielded large battery bank/ })
    .click();
  const placement = page.getByRole("status", { name: "Placement" });
  await expect(placement).toContainText(
    "Click the map to place the Whipple-shielded large battery bank.",
  );
  await placeOnClearGround(page);
  await expect(placement).toContainText(
    "Whipple-shielded large battery bank planned.",
  );

  await page
    .getByRole("complementary", { name: "Work" })
    .getByRole("button", { name: "Import for construction" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Launch manifest" });
  const picker = dialog.getByRole("combobox", { name: "Structure to supply" });
  await expect(picker.locator("option:checked")).toContainText(
    "Whipple-shielded large battery bank",
  );
  const add = dialog.getByRole("button", { name: "Add missing components" });
  await expect(dialog.getByText("Launch total: 960 kg, $203M.")).toBeVisible();
  await add.click();
  await expect(add).toBeDisabled();
  await expect(
    dialog.getByRole("status", { name: "Payload Mass" }),
  ).toContainText("960");
  await expect(
    dialog
      .locator(".launch-manifest__items tr")
      .filter({ hasText: "Large Whipple-shielded cabinet" })
      .locator(".launch-manifest__count"),
  ).toHaveText("1");
  await expect(
    dialog
      .locator(".launch-manifest__items tr")
      .filter({ hasText: "Large battery module" })
      .locator(".launch-manifest__count"),
  ).toHaveText("4");
  await picker.selectOption({ label: "Large battery bank" });
  await expect(dialog.getByText(/Launch total: 1800 kg/)).toBeVisible();
  await add.click();
  await picker.selectOption({ label: "Whipple-shielded large battery bank" });
  await expect(dialog.getByText(/Over the payload limit/)).toBeVisible();
  await expect(add).toBeDisabled();
});

test("Status and Build share the left column and keep their scroll positions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await loadBuildMenu(page);
  const build = page.getByRole("tab", { name: "Build", exact: true });
  const status = page.getByRole("tab", { name: "Status", exact: true });
  const menu = page.getByRole("complementary", { name: "Build menu" });
  const info = page.getByRole("complementary", { name: "Status panel" });
  await expect(info).toBeHidden();
  await expect(
    menu.getByRole("button", { name: /^Solar array/ }),
  ).toBeVisible();
  const height = await menu.evaluate((el) => el.clientHeight);
  expect(height).toBeGreaterThan(550);
  await menu.evaluate((el) => {
    el.scrollTop = 100;
  });
  await build.press("ArrowLeft");
  await expect(status).toBeFocused();
  await expect(menu).toBeHidden();
  expect(await info.evaluate((el) => el.clientHeight)).toBe(height);
  await info.evaluate((el) => {
    el.scrollTop = 80;
  });
  await status.press("ArrowRight");
  await expect(build).toBeFocused();
  await expect(menu).toHaveJSProperty("scrollTop", 100);
  const array = menu.getByRole("button", { name: /^Solar array/ });
  await array.click();
  await expect(array).toHaveAttribute("aria-pressed", "true");
  await status.click();
  await expect(info).toHaveJSProperty("scrollTop", 80);
  await build.click();
  await expect(array).toHaveAttribute("aria-pressed", "false");
});
