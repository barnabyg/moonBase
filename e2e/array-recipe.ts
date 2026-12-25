import { expect, type Locator } from "@playwright/test";

/** Native menus can open over a light surface, independent of the Base panel. */
export async function chooseThinFilmPanels(recipe: Locator) {
  const options = recipe.locator("option");
  await expect(options).toHaveText([
    "Solar panels",
    "Array masts",
    "Thin-film solar panels",
  ]);
  await recipe.hover();
  await recipe.focus();
  for (const item of [recipe, ...(await options.all())]) {
    await expect(item).toHaveCSS("color", "rgb(232, 234, 238)");
    await expect(item).toHaveCSS("background-color", "rgb(22, 27, 35)");
  }
  await recipe.press("Alt+ArrowDown");
  await recipe.press("Escape");
  await recipe.selectOption("thin-film-panels");
  await expect(recipe).toHaveValue("thin-film-panels");
}
