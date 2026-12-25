import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { catalogue } from "../src/catalogue";
import { pickDesign } from "./tech-tree";
import { findStructureType } from "../src/simulation/construction";

function structureType(id: string) {
  const type = findStructureType(id);
  if (type === undefined) throw new Error(`expected a ${id}`);
  return type;
}

async function pause(page: Page): Promise<void> {
  await page.goto("/?seed=1");
  await page
    .getByRole("group", { name: "Game speed" })
    .getByRole("button", { name: "Pause" })
    .click();
}

test("the Launch manifest says what each item is for", async ({ page }) => {
  await pause(page);
  await page.getByRole("button", { name: "Launch manifest" }).click();
  const manifest = page.getByRole("dialog", { name: "Launch manifest" });

  const pad = structureType("landing-pad");
  const panels = pad.components.find(
    (need) => need.componentId === "pad-panel",
  );
  await expect(manifest.getByRole("row", { name: /^Pad panel/ })).toContainText(
    `${panels?.count} for each ${pad.label}`,
  );
  await expect(
    manifest.getByRole("row", { name: /^Spare Component/ }),
  ).toContainText("Used up by Maintenance");
  const [oxygen] = catalogue.lifeSupportStocks;
  await expect(manifest.getByRole("row", { name: /^Oxygen,/ })).toContainText(
    `uses ${oxygen?.usePerEarthDayKilograms} kg of oxygen an Earth Day`,
  );
});

test("the Tech Tree says what each Design unlocks, with what it does", async ({
  page,
}) => {
  await pause(page);
  await page.getByRole("button", { name: "Tech Tree" }).click();
  const tree = page.getByRole("dialog", { name: "Tech Tree" });
  const tall = structureType("tall-light-mast");

  const card = await pickDesign(tree, "Tall Light Masts");
  await expect(card).toContainText(`Unlocks the ${tall.label}`);
  await expect(card).toContainText(`${tall.lightRadiusMetres} m`);
});

test("Research Tasks compare individual rewards even when queued", async ({
  page,
}) => {
  await pause(page);
  await page.getByRole("button", { name: "Research Tasks" }).click();
  const research = page.getByRole("dialog", { name: "Research Tasks" });
  await expect(research).toContainText(
    "Spend Science in the Tech Tree to unlock Designs.",
  );
  const next = research.getByRole("region", { name: "What Science buys next" });
  await expect(next).toContainText("Robots");
  await expect(next).toContainText("20 Science");
  const dust = research.getByRole("article", { name: "Dust levitation study" });
  await expect(dust).toContainText(
    /With 20 Science you could afford .* or Robots\./,
  );
  const small = research.getByRole("article", {
    name: "Regolith sample analysis",
  });
  const hint = small.locator(".task-card__reach");
  await expect(small).toContainText("5 Science");
  await expect(hint).toBeHidden();
  await expect(hint).toBeEmpty();

  await dust
    .getByRole("button", { name: "Start Dust levitation study" })
    .click();
  await small
    .getByRole("button", { name: "Queue Regolith sample analysis" })
    .click();
  await expect(small).toContainText("Queued 1");
  await expect(small).toContainText("5 Science");
  await expect(hint).toBeHidden();
  await expect(hint).toBeEmpty();
});

test("the build menu says what each Structure does", async ({ page }) => {
  await pause(page);
  const bank = structureType("battery-bank");

  await page.getByRole("tab", { name: "Build", exact: true }).click();
  await expect(
    page
      .getByRole("complementary", { name: "Build menu" })
      .getByRole("button", { name: /^Battery bank/ }),
  ).toHaveAttribute(
    "title",
    new RegExp(`stores ${bank.power.storageKilowattHours} kWh`),
  );
});

test("the build menu offers a parking area from the start, and says what its bays are for", async ({
  page,
}) => {
  await pause(page);
  const area = structureType("parking-area");

  await page.getByRole("tab", { name: "Build", exact: true }).click();
  const button = page
    .getByRole("complementary", { name: "Build menu" })
    .getByRole("button", { name: /^Parking area/ });
  await expect(button).toBeVisible();
  await expect(button).toContainText("0 available");
  await expect(button).toHaveAttribute(
    "title",
    new RegExp(
      `has ${area.parking?.bayOffsets.length} bays, each with a power socket`,
    ),
  );
});

test("the Tech Tree says what the telescope earns, and its status line explains the observing programme on hover", async ({
  page,
}) => {
  await pause(page);
  const telescope = structureType("telescope");
  const { label, science } = catalogue.observingProgramme;

  await page.getByRole("button", { name: "Tech Tree" }).click();
  const tree = page.getByRole("dialog", { name: "Tech Tree" });
  const card = await pickDesign(tree, "Optical telescopes");
  await expect(card).toContainText(`Unlocks the ${telescope.label}`);
  await expect(card).toContainText(
    `observes the sky at Night for the ${label}`,
  );
  await expect(card).toContainText(`a round for ${science} Science`);
  await tree.getByRole("button", { name: "Close" }).click();

  // A base with a telescope observing.
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await (
    await chooser
  ).setFiles(
    fileURLToPath(
      new URL("../test/saves/version-39.moonbase", import.meta.url),
    ),
  );
  await expect(
    page
      .getByRole("complementary", { name: "Status panel" })
      .getByRole("status", { name: "Observing programme" }),
  ).toHaveAttribute(
    "title",
    new RegExp(`^The standing Research Task .* pays ${science} Science\\.`),
  );
});

test("the Guide says what every Component is for", async ({ page }) => {
  await pause(page);
  await page.getByRole("button", { name: "Guide" }).click();
  const guide = page.getByRole("dialog", { name: "Guide" });
  await guide.getByRole("tab", { name: "Components" }).click();
  const components = guide.getByRole("tabpanel", { name: "Components" });

  await expect(
    components.getByRole("article", { name: "Light head", exact: true }),
  ).toContainText("for each Light mast");
  await expect(
    components.getByRole("article", { name: "Airlock", exact: true }),
  ).toContainText("for each Inflatable Habitat");
});
