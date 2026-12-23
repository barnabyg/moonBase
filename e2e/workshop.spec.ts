import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { tryScenarios, type EditableSaveState } from "../test/try-scenarios";
import { doing, structureEntry } from "./base-panel";
import { placeOnClearGround } from "./placement";

function workshopScenarioSave(): string {
  const scenario = tryScenarios.find(({ id }) => id === "workshop");
  if (scenario === undefined) throw new Error("expected a workshop scenario");
  return scenario.save();
}

/** What a Workshop's batch takes and how long, as the tests below say. */
const metalsPerBatch = 3.6;
const batchMinutes = 24 * 60;

/**
 * The workshop scenario's base with its first batch 3 hours from done, and
 * with the metals it would have left after the two batches it has metals
 * for, so that at 20x they run out in seconds rather than three batches.
 */
function lastBatchSave(): string {
  const save = JSON.parse(workshopScenarioSave()) as {
    state: EditableSaveState & {
      structures: {
        structureTypeId: string;
        batch?: { minutesWorked: number };
      }[];
    };
  };
  for (const { structureTypeId, batch } of save.state.structures) {
    if (structureTypeId === "workshop" && batch !== undefined) {
      batch.minutesWorked = batchMinutes - 3 * 60;
    }
  }
  for (const stock of save.state.bulkResources) {
    if (stock.resourceId === "metals") stock.kilograms -= 2 * metalsPerBatch;
  }
  return JSON.stringify(save);
}

/**
 * Starts a base with a Workshop running, as `npm run try -- workshop` does,
 * with the game paused so that no batch moves on between the steps.
 */
async function loadWorkshopBase(
  page: Page,
  save: string = workshopScenarioSave(),
): Promise<void> {
  await page.goto("/?seed=1");
  await speed(page, "Pause");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await (
    await chooser
  ).setFiles({
    name: "workshop.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
}

async function speed(page: Page, name: string): Promise<void> {
  await page
    .getByRole("group", { name: "Game speed" })
    .getByRole("button", { name, exact: true })
    .click();
}

test("the Base panel and the forecast say what a Workshop is making, and follow it being switched off and its metals running out", async ({
  page,
}) => {
  await loadWorkshopBase(page, lastBatchSave());
  const workshop = structureEntry(page, "Workshop");
  const spares = page
    .getByRole("complementary", { name: "Status panel" })
    .getByRole("status", { name: "Spare Components", exact: true });

  await expect(workshop).toContainText(
    /Condition \d+% running, \d+[dh]( \d+h)? left of this batch/,
  );
  await expect(doing(workshop)).toHaveAttribute(
    "title",
    "making 1 spare Component every 24 hours from 3.6 kg of metals",
  );
  await expect(spares).toHaveText(/^Spares \d+ in stock · rising 0\.\d a day$/);

  await workshop.getByRole("button", { name: "Switch off" }).click();
  await expect(workshop).toContainText(
    /running, \d+[dh]( \d+h)? left of its last batch before switching off/,
  );
  // The batch under way finishes, but the forecast counts on none of it.
  await expect(spares).toHaveText(
    /^Spares \d+ in stock · last .*, Workshop switched off$/,
  );
  await workshop.getByRole("button", { name: "Switch on" }).click();
  await expect(spares).toHaveText(/· rising 0\.\d a day$/);

  // Its metals run out: its stock rises as they go, and then it waits.
  const stock = async () =>
    Number(/(\d+) in stock/.exec((await spares.textContent()) ?? "")?.[1]);
  const before = await stock();
  await speed(page, "20x");
  await expect(workshop).toContainText(/waiting for Metals: [\d.]+ of 3\.6 kg/);
  await speed(page, "Pause");
  expect(await stock()).toBeGreaterThan(before);
  await expect(spares).toHaveText(/^Spares \d+ in stock · last /);
});

test("the Guide and the Tech Tree say what a Workshop does and what it takes", async ({
  page,
}) => {
  await loadWorkshopBase(page);
  await page.getByRole("button", { name: "Guide" }).click();
  const guide = page.getByRole("dialog", { name: "Guide" });

  await expect(
    guide
      .getByRole("tabpanel", { name: "How it works" })
      .getByRole("article", { name: "Repairs and Maintenance" }),
  ).toContainText("in a Workshop");

  await guide.getByRole("tab", { name: "Structures" }).click();
  const card = guide
    .getByRole("tabpanel", { name: "Structures" })
    .getByRole("article", { name: "Workshop", exact: true });
  await expect(card).toContainText(
    "turning 3.6 kg of metals into 1 spare Component every 24 hours",
  );
  await expect(card).toContainText("1 machine tool and 1 casting furnace");
  await expect(card).toContainText("batches, here of 24 hours");

  await guide.getByRole("tab", { name: "Technologies" }).click();
  const design = guide
    .getByRole("tabpanel", { name: "Technologies" })
    .getByRole("article", { name: "Parts machining" });
  await expect(design).toContainText("Unlocks the Workshop");
  await expect(design).toContainText("Machined part wear trial");
  await guide.getByRole("button", { name: "Close" }).click();
});

test("clicked on the map, a Workshop built from the build menu says in its pop-up what it makes", async ({
  page,
}) => {
  await loadWorkshopBase(page);
  await page.getByRole("tab", { name: "Build", exact: true }).click();
  await page
    .getByRole("complementary", { name: "Build menu" })
    .getByRole("button", { name: /Workshop/ })
    .click();
  const site = await placeOnClearGround(page);

  await page.mouse.click(site.x, site.y);
  const popUp = page.getByRole("dialog", { name: "Workshop" });
  await expect(popUp).toContainText("under Construction");

  await speed(page, "20x");
  await expect(popUp.getByRole("status", { name: "Recipe" })).toHaveText(
    "Recipe Spare Components",
  );
  await expect(popUp.getByRole("status", { name: "Output" })).toHaveText(
    /making 1 spare Component every 24 hours from 3\.6 kg of metals/,
  );
  await speed(page, "Pause");
  await expect(
    popUp.getByRole("button", { name: /Switch (off|on)/ }),
  ).toBeVisible();
});

test("orders shells after the current spare, reloads the order and cancels unstarted units", async ({
  page,
}) => {
  const save = JSON.parse(workshopScenarioSave()) as {
    state: EditableSaveState;
  };
  save.state.unlockedDesignIds.push("propellant-production");
  for (const stock of save.state.bulkResources)
    if (stock.resourceId === "metals") stock.kilograms = 1199;
  await loadWorkshopBase(page, JSON.stringify(save));
  const workshop = structureEntry(page, "Workshop");
  await workshop.getByText("Order Components", { exact: true }).click();
  await expect(workshop).toContainText(
    "600 kg metals · 48 h at full Condition · saves 480 kg Payload Mass and $60M",
  );
  await workshop.getByLabel("Quantity").fill("2");
  await workshop
    .getByRole("button", { name: "Order propellant tank shell" })
    .click();
  await expect(workshop).toContainText("2 queued");
  await expect(workshop).toContainText("1 kg short");
  await expect(doing(workshop)).toHaveAttribute(
    "title",
    /spare Component.*Propellant tank shells from the next batch/,
  );
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await loadWorkshopBase(
    page,
    readFileSync(await (await download).path(), "utf8"),
  );
  await workshop.getByText(/2 queued/).click();
  await workshop
    .getByRole("button", { name: "Cancel unstarted units" })
    .click();
  await expect(workshop).toContainText("Order Components");
  await expect(workshop).toContainText("its last batch before switching off");
});
