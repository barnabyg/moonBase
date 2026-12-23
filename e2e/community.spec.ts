import { placeOnClearGround } from "./placement";
import { pickDesign } from "./tech-tree";
import { loadPausedCampaign } from "./paused-campaign";
import { expect, test } from "@playwright/test";
import { structureEntry, structurePopUp } from "./base-panel";
import {
  communitySave,
  beforeCommunityDesign,
} from "../test/try-scenarios/community";

test("feed and entertain two full vaults, shed one load and reconnect it", async ({
  page,
}) => {
  const button = await loadPausedCampaign(page, 1, communitySave());
  await page.getByRole("tab", { name: "Build", exact: true }).click();
  const build = page
    .getByRole("complementary", { name: "Build menu" })
    .getByRole("button", { name: /Dining hall/ });
  await expect(build).toHaveAttribute(
    "title",
    /48 residents with one botanist.*\+5.*1 kW.*Maintenance below 70%/,
  );
  const open = button("Crew jobs");
  const jobs = page.getByRole("dialog", { name: "Crew jobs" });
  const close = jobs.getByRole("button", { name: "Close" });
  await open.click();
  await jobs.locator("summary").filter({ hasText: "Community" }).click();
  await expect(jobs).toContainText("Next need · Dining hall");
  await jobs.getByLabel("Botanists to assign").selectOption("1");
  await jobs.getByLabel("Engineers to assign").selectOption("1");
  await expect(jobs).toContainText("Dining and recreation · 48/48");
  await expect(jobs).toContainText("Next need · Communications room");
  await close.click();
  for (const [action, count] of [
    ["Switch off", 0],
    ["Switch on", 48],
  ] as const) {
    await structureEntry(page, "Recreation room")
      .getByRole("button")
      .first()
      .click();
    await structurePopUp(page).getByRole("button", { name: action }).click();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "20x" }).click();
    await open.click();
    await expect(jobs).toContainText(`Dining and recreation · ${count}/48`);
    await close.click();
    await page.getByRole("button", { name: "Pause" }).click();
  }
});

for (const [name, role] of [
  ["Dining hall", "Botanists"],
  ["Recreation room", "Engineers"],
  ["Communications room", "Engineers"],
  ["Exercise room", "Medics"],
  ["Field station", ""],
] as const) {
  test("unlock, build and use " + name, async ({ page }) => {
    test.setTimeout(600000);
    const button = await loadPausedCampaign(page, 1, beforeCommunityDesign());
    await page.getByRole("tab", { name: "Build", exact: true }).click();
    const build = page
      .getByRole("complementary", { name: "Build menu" })
      .getByRole("button", { name: new RegExp(name) });
    await expect(build).toBeHidden();
    await button("Tech Tree").click();
    const design = await pickDesign(
      page.getByRole("dialog", { name: "Tech Tree" }),
      "Large-scale Crew Habitats",
    );
    await design
      .getByRole("button", { name: "Unlock Large-scale Crew Habitats" })
      .click();
    await button("Close").click();
    await expect(build).toBeVisible();
    await build.click();
    await placeOnClearGround(page);
    await page.getByRole("tab", { name: "Status", exact: true }).click();
    await button("20x").click();
    await expect(
      page.getByRole("log", { name: "Notifications" }),
    ).toContainText(name + " commissioned");
    if (role) {
      await button("Crew jobs").click();
      await page
        .getByLabel(role + " to assign", { exact: true })
        .selectOption("1");
      const jobs = page.getByRole("dialog", { name: "Crew jobs" });
      await expect(jobs).toContainText(name + " · 4 served");
    } else {
      await button("Expeditions").click();
      const screen = page.getByRole("dialog", { name: "Expeditions" });
      await screen.getByText("Plan fieldwork").click();
      await screen
        .getByRole("button", { name: "Extend at Metals Deposit" })
        .click();
      await expect(screen).toContainText("Field station booked");
    }
  });
}
