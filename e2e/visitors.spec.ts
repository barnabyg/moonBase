import { expect, test } from "@playwright/test";
import { staffedLabSave } from "../test/try-scenarios/campaign";

test("host a visitor, finish a shift and send them home", async ({ page }) => {
  const save = staffedLabSave();
  await page.goto("/?seed=1");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Pause").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Load").click();
  await (
    await chooser
  ).setFiles({
    name: "visitor.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
  const contracts = async () => {
    await button("Research Tasks").click();
    await page.getByRole("tab", { name: "Contracts" }).click();
  };
  await contracts();
  const visit = page.getByRole("article", { name: "Visiting researcher" });
  await expect(visit).toBeVisible();
  await expect(visit).toContainText("Leila Patel");
  await expect(visit).toContainText("berth 5");
  await expect(visit).toContainText("100 kg");
  await button("Host visitor").click();
  await expect(visit).toContainText("Booked");
  await button("Close").click();
  await button("Launch manifest").click();
  await expect(button("Remove Leila Patel")).toBeVisible();
  if (await button("Accept risk").isVisible())
    await button("Accept risk").click();
  await button("Close").click();
  await button("Send the Lander").click();
  await page.getByRole("button", { name: "Send empty" }).click();
  const log = page.getByRole("log", { name: "Notifications" });
  const skip = async (text: string) => {
    for (let i = 0; i < 60; i++) {
      if ((await log.isVisible()) && (await log.textContent())?.includes(text))
        return;
      await button("Skip to next event").click();
    }
    await expect(log).toContainText(text);
  };
  await skip("has a return seat");
  await contracts();
  await expect(visit).toContainText("Return seat reserved");
  await button("Assign scientists").click();
  await expect(page.getByRole("dialog", { name: "Crew jobs" })).toContainText(
    "4 residents · 1 visitor",
  );
  await expect(page.getByText("Wellbeing · 4/4 good")).toBeVisible();
  await page.getByLabel("Reserve Leila Patel").selectOption({ index: 1 });
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Staffed projects" }).click();
  await button("Start Sample analysis · 25, 22 m").click();
  await button("Close").click();
  await skip("Sample analysis complete");
  await contracts();
  await expect(visit).toContainText("Shift complete");
  await button("Close").click();
  await button("Send the Lander").click();
  await skip("Selene University paid $185M");
});
