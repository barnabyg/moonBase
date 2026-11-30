import { expect, test, type Page } from "@playwright/test";
import { catalogue } from "../src/catalogue";
import { loadCampaign, type ExpeditionForecast } from "../src/simulation";
import { formatCondition, formatDuration } from "../src/ui/format";
import { freshSaveWith } from "../test/try-scenarios";
import type { SaveFile } from "./crowded";

// What an Expedition costs the Rover, read off the screen (#353).

const SURVEYS = "survey-expeditions";

/**
 * A Campaign an hour into its first Daylight with Survey Expeditions
 * unlocked, the Rover worn to a Condition and no spare Components to maintain
 * it with; and what the game forecasts each type of Expedition would cost it.
 */
function wornRoverSave(conditionPercent: number): {
  readonly file: SaveFile;
  readonly forecastOf: (typeId: string) => ExpeditionForecast;
} {
  const save = JSON.parse(
    freshSaveWith((state) => {
      state.unlockedDesignIds.push(SURVEYS);
      for (const stock of state.stockpile.components) {
        if (stock.componentId === catalogue.maintenance.spareComponentId) {
          stock.count = 0;
        }
      }
    }),
  ) as { state: { rovers: { conditionPercent: number }[] } };
  for (const rover of save.state.rovers) {
    rover.conditionPercent = conditionPercent;
  }
  const text = JSON.stringify(save);
  const loaded = loadCampaign(text);
  if (!loaded.ok) throw new Error(loaded.message);
  const { expeditionForecasts } = loaded.campaign.snapshot();
  return {
    file: {
      name: "worn-rover.moonbase",
      mimeType: "application/json",
      buffer: Buffer.from(text),
    },
    forecastOf(typeId) {
      const found = expeditionForecasts.find((each) => each.typeId === typeId);
      if (found === undefined) throw new Error(`No forecast for ${typeId}.`);
      return found;
    },
  };
}

/** Opens the game paused, and loads a save in place of the new Campaign. */
async function load(page: Page, file: SaveFile): Promise<void> {
  await page.goto("/?seed=1");
  await page
    .getByRole("group", { name: "Game speed" })
    .getByRole("button", { name: "Pause" })
    .click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await (await chooser).setFiles(file);
}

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

test("each type's row says the Rover's Condition, how long it will be away and the Condition it will come back at, and a worn Rover is away that much longer and comes back at that Condition", async ({
  page,
}) => {
  const { thresholdPercent } = catalogue.machinePerformance;
  const [waterIce] = catalogue.expeditions.types;
  // Below the Condition its performance starts to fall at.
  const now = thresholdPercent - 10;
  const { file, forecastOf } = wornRoverSave(now);
  const forecast = forecastOf(waterIce.id);
  const longer = forecastOf("survey");
  if (!forecast.comesBack || !longer.comesBack) {
    throw new Error("Expected a Rover this worn to be sent.");
  }
  expect(forecast.awayMinutes).toBeGreaterThan(
    waterIce.awayEarthDays * 24 * 60,
  );
  const away = formatDuration(forecast.awayMinutes);
  const backAt = formatCondition(forecast.returnConditionPercent);

  await load(page, file);
  const panel = page.getByRole("complementary", { name: "Status panel" });
  await panel.getByRole("button", { name: "Expeditions" }).click();
  const screen = page.getByRole("dialog", { name: "Expeditions" });
  const row = screen.getByRole("region", { name: waterIce.label });
  await expect(row).toContainText(
    `Rover ${now}% now: away for ${away}, back at about ${backAt}.`,
  );
  // A longer type would keep the same Rover away longer, and cost it more.
  await expect(screen.getByRole("region", { name: "Survey" })).toContainText(
    `Rover ${now}% now: away for ${formatDuration(longer.awayMinutes)}, back at about ${formatCondition(longer.returnConditionPercent)}.`,
  );

  await screen
    .getByRole("button", { name: `Start: ${waterIce.label}` })
    .click();
  await expect(screen.getByRole("alert")).toBeHidden();
  // While it is under way the rows give the Rover's Condition alone.
  await expect(row).toContainText(
    `Rover ${now}% now, on the Expedition under way.`,
  );
  await screen.getByRole("button", { name: "Close" }).click();

  // It leaves the map for as long as the screen said, then comes back.
  const notifications = page.getByRole("log", { name: "Notifications" });
  const skip = page.getByRole("button", { name: "Skip to next event" });
  const left = notifications.getByText(/Expedition left the map/);
  const back = notifications.getByText(/Expedition back with/);
  let sawLeave = false;
  for (let skips = 0; skips < 80 && !(await back.isVisible()); skips++) {
    await skip.click();
    await nextFrame(page);
    if (!sawLeave && (await left.isVisible())) {
      sawLeave = true;
      await expect(left).toHaveText(
        new RegExp(`Expedition left the map, back in ${away}$`),
      );
      await expect(
        panel.getByRole("status", { name: "Expedition" }),
      ).toHaveText(`Expedition away, back in ${away}`);
    }
  }
  expect(sawLeave).toBe(true);
  await expect(back).toBeVisible();

  // Back at the Condition the screen said, to the whole percent.
  await panel.getByRole("button", { name: "Expeditions" }).click();
  await expect(row).toContainText(`Rover ${backAt} now: away for`);
});

test("an Expedition the Rover wouldn't come back from is refused, saying why and what to do, and the status panel and its needs-attention list warn once the Rover is too worn to go for water ice", async ({
  page,
}) => {
  const [waterIce] = catalogue.expeditions.types;
  const now = 12;
  const { file, forecastOf } = wornRoverSave(now);
  if (forecastOf(waterIce.id).comesBack || forecastOf("survey").comesBack) {
    throw new Error("Expected a Rover this worn not to be sent.");
  }

  await load(page, file);
  const panel = page.getByRole("complementary", { name: "Status panel" });
  // The warning stands before the player tries to send it.
  const list = panel.getByRole("region", { name: "Needs attention" });
  const warning = list.getByRole("button", {
    name: "Rover is too worn to go for water ice",
  });
  await expect(warning).toBeVisible();
  const line = panel.getByRole("status", { name: "Expedition" });
  await expect(line).toHaveText("Expedition Rover too worn for water ice");
  await expect(line).toHaveClass(/stat--warning/);
  // Its line in the list leads to the status panel's line.
  await warning.click();
  await expect(line).toBeInViewport();

  await panel.getByRole("button", { name: "Expeditions" }).click();
  const screen = page.getByRole("dialog", { name: "Expeditions" });
  for (const label of [waterIce.label, "Survey"]) {
    await expect(screen.getByRole("region", { name: label })).toContainText(
      `Rover ${now}% now: it wouldn't make it back. Maintain it first.`,
    );
  }
  await screen.getByRole("button", { name: "Start: Survey" }).click();
  await expect(screen.getByRole("alert")).toHaveText(
    `The Rover wouldn't make it back: its Condition is ${now}%, and a Survey would take more than that. Maintain it first.`,
  );
  await screen
    .getByRole("button", { name: `Start: ${waterIce.label}` })
    .click();
  await expect(screen.getByRole("alert")).toHaveText(
    `The Rover wouldn't make it back: its Condition is ${now}%, and an Expedition for water ice would take more than that. Maintain it first.`,
  );
  // Nothing was sent.
  await expect(screen).toContainText("None under way");
});
