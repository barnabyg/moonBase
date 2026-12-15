import { expect, test } from "@playwright/test";
import { loadCampaign } from "../src/simulation";
import { arrivalSave } from "../test/try-scenarios/campaign";
import { structurePopUp } from "./base-panel";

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
  const scientist = page.getByLabel("Scientist target", { exact: true });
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
  const botanist = page.getByLabel("Botanist target", { exact: true });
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
