import { tryScenarios } from "../test/try-scenarios";
import { dozenResidents, cropTeams } from "../test/arrival-trials";
import { expect, test, type Page } from "@playwright/test";
import { loadCampaign } from "../src/simulation";
import { arrivalSave } from "../test/try-scenarios/campaign";
import { structurePopUp } from "./base-panel";

async function openTrial(page: Page, save: string) {
  await page.goto("/?seed=1");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Pause").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Load").click();
  await (
    await chooser
  ).setFiles({
    name: "trial.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
  return button;
}

test("finishes a dozen through a Lunation and rehires the same scientist", async ({
  page,
}) => {
  const { game } = dozenResidents(arrivalSave());
  game.advance(42479 - 4 * 1440);
  expect(
    game.setLaunchManifest([
      { itemId: "oxygen", count: 16 },
      { itemId: "water", count: 14 },
      { itemId: "food", count: 8 },
    ]).ok,
  ).toBe(true);
  const button = await openTrial(page, game.save());
  const goal = page.getByRole("status", { name: "Current Milestone" });
  await expect(goal).toHaveText("Now A dozen through a Lunation");
  const skip = button("Skip to next event");
  await skip.click();
  await expect(goal).toHaveText("Now Medical cover");
  const open = button("Launch manifest");
  const jobs = button("Crew jobs");
  await jobs.click();
  const career = page.getByText(/^Career · Nia Okafor/);
  const before = await career.innerText();
  await page.keyboard.press("Escape");
  await open.click();
  await button("Return Nia Okafor").click();
  await page.keyboard.press("Escape");
  await button("Send the Lander").click();
  const log = page.getByRole("log", { name: "Notifications" });
  async function skipTo(event: string) {
    for (let i = 0; i < 80; i++) {
      await skip.click();
      if ((await log.textContent())?.includes(event)) return;
    }
    await expect(log).toContainText(event);
  }
  await skipTo("Lander reached Earth");
  await open.click();
  await button("Book Nia Okafor").click();
  const accept = button("Accept risk and apply edit");
  if (await accept.isVisible()) await accept.click();
  await expect(button("Remove Nia Okafor")).toBeVisible();
  await page.keyboard.press("Escape");
  await skipTo("Lander landed");
  await open.click();
  await expect(button("Return Nia Okafor")).toBeVisible();
  await page.keyboard.press("Escape");
  await jobs.click();
  await expect(career).toHaveText(before);
  await career.click();
  const card = page.locator("details").filter({ has: career }).last();
  await expect(card).toContainText("Completed first shift");
  await expect(card).toContainText("Reached Earth");
  await expect(card.getByText(/Arrived at berth/)).toHaveCount(2);
});

test("Export income clears wage arrears and reopens Crew bookings", async ({
  page,
}) => {
  const scenario = tryScenarios.find((s) => s.id === "payroll");
  if (!scenario) throw Error("Missing payroll scenario");
  const button = await openTrial(page, scenario.save());
  await button("Launch manifest").click();
  const panel = page.getByRole("dialog", { name: "Launch manifest" });
  const book = panel.getByRole("button", { name: /^Book / }).first();
  await expect(book).toBeDisabled();
  await expect(panel).toContainText("$3M in arrears");
  await expect(panel).toContainText("Grace ends");
  await expect(panel).toContainText("Next pay $4M");
  await expect(panel).toContainText("149 Lunations");
  await page.keyboard.press("Escape");
  await button("20x").click();
  await expect(page.getByRole("status", { name: "Funding" })).toHaveText(
    "$751M",
  );
  await button("Pause").click();
  await button("Launch manifest").click();
  await expect(book).toBeEnabled();
  await expect(panel).not.toContainText("in arrears");
  await book.click();
  const accept = button("Accept risk");
  if (await accept.isVisible()) await accept.click();
  await expect(panel).toContainText("1 of 4 seats");
});

test("a three-day delay leaves only the four-person crop team short", async ({
  page,
}) => {
  const prepare = cropTeams(arrivalSave());
  for (const count of [2, 4]) {
    const game = prepare(count);
    game.setCrewJob("botanist", 0, 1);
    game.advance(3 * 1440);
    const button = await openTrial(page, game.save());
    await button("Launch manifest").click();
    await expect(
      page.getByRole("dialog", { name: "Launch manifest" }),
    ).toContainText("Pay is $1M per resident per full Lunation.");
    await page.keyboard.press("Escape");
    await button("Crew jobs").click();
    await page
      .getByLabel("Botanists to assign", { exact: true })
      .selectOption("1");
    await page.keyboard.press("Escape");
    await button("Launch manifest").click();
    const forecast = page.getByRole("region", { name: "Expansion forecast" });
    await expect(forecast).toContainText(
      count === 2 ? "12.8 kg before harvest" : "Short by 6.4 kg before harvest",
    );
    await page.keyboard.press("Escape");
    const goal = page.getByRole("status", { name: "Current Milestone" });
    // Two scientists finish in four hours each. That leaves the first full shift to the botanist.
    await expect(goal).toHaveText(
      count === 4 ? "Now First shift" : "Now First food harvest",
    );
    for (
      let i = 0;
      i < 70 && (await goal.textContent()) !== "Now Recover water";
      i++
    )
      await button("Skip to next event").click();
    await expect(goal).toHaveText("Now Recover water");
  }
});

function landing() {
  const r = loadCampaign(arrivalSave());
  if (!r.ok) throw Error(r.message);
  const game = r.campaign;
  const home = game.snapshot().structures.find((s) => s.vault);
  if (!home) throw Error("Missing vault");
  expect(game.suggestCrew(home.id)).toEqual({ ok: true });
  expect(
    game.setLaunchManifest([
      { itemId: "food", count: 1 },
      { itemId: "crop-kit", count: 1 },
      { itemId: "nutrients", count: 1 },
    ]),
  ).toEqual({ ok: true });
  expect(game.acceptCrewRisk()).toEqual({ ok: true });
  expect(game.sendLander()).toEqual({ ok: true });
  game.advance(14399);
  return game.save();
}
test("Arrival keeps a food warning visible while guiding a first shift, discovery and harvest", async ({
  page,
}) => {
  const save = landing();
  await page.goto("/?seed=1");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Pause").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Load").click();
  await (
    await chooser
  ).setFiles({
    name: "arrival.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
  const status = page.getByRole("complementary", { name: "Status panel" });
  const goal = status.getByRole("status", { name: "Current Milestone" });
  await expect(goal).toHaveText("Now Prepare a berth");
  const skip = button("Skip to next event");
  await skip.click();
  await expect(goal).toHaveText("Now First shift");
  const toggle = status.getByText("Milestones", { exact: true });
  await toggle.click();
  const warning = status
    .getByRole("region", { name: "Needs attention" })
    .getByRole("button", { name: /food shortfall/ });
  await expect(warning).toHaveCount(1);
  await expect(warning).toContainText("10d");
  await warning.click();
  await expect(page.getByLabel("Destination vault")).toBeFocused();
  await page.keyboard.press("Escape");
  await toggle.click();
  await button("Find project").click();
  const start = page.getByRole("button", { name: /Start Sample analysis/ });
  await expect(start).toBeFocused();
  await start.click();
  await page.keyboard.press("Escape");
  await button("Find Crew jobs").click();
  const scientist = page.getByLabel("Scientists to assign", { exact: true });
  await expect(scientist).toBeFocused();
  await scientist.selectOption("1");
  await page.keyboard.press("Escape");
  await button("20x").click();
  await expect(goal).toHaveText("Now First food harvest", { timeout: 90000 });
  await button("Pause").click();
  await status.getByText("Act checklist").click();
  await expect(status.getByLabel("Act Milestones")).toContainText(
    "Reached · First discovery",
  );
  await status.getByText("Act checklist").click();
  await button("Show on map").click();
  const popup = structurePopUp(page);
  await popup.getByRole("button", { name: "Fit kit" }).click();
  await popup.getByRole("button", { name: "Change now" }).click();
  await popup.getByRole("button", { name: "Lose round and change" }).click();
  await page.keyboard.press("Escape");
  await button("Find Crew jobs").click();
  const botanist = page.getByLabel("Botanists to assign", { exact: true });
  await expect(botanist).toBeFocused();
  await botanist.selectOption("1");
  await page.keyboard.press("Escape");
  for (
    let i = 0;
    i < 60 && (await goal.textContent()) === "Now First food harvest";
    i++
  )
    await skip.click();
  await expect(goal).toHaveText("Now Recover water");
  await button("Find project").click();
  await expect(
    page.getByRole("button", { name: /Start Water recovery/ }),
  ).toBeFocused();
});
