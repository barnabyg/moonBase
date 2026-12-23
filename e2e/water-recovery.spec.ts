import { placeOnClearGround } from "./placement";
import { designInTree, pickDesign } from "./tech-tree";
import { expect, test } from "@playwright/test";
import { waterRecoverySave } from "../test/try-scenarios/campaign";

test("finish Water recovery, build a plant and recover the first batch", async ({
  page,
}) => {
  const save = waterRecoverySave();
  await page.goto("/?seed=1");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Pause").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Load").click();
  await (
    await chooser
  ).setFiles({
    name: "lab.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
  const research = button("Research Tasks");
  await research.click();
  const tab = page.getByRole("tab", { name: "Staffed projects" });
  await expect(page.getByRole("tab", { name: "Task queue" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await tab.click();
  await expect(page.getByLabel("Research Task running")).toBeHidden();
  const projects = page.getByRole("region", { name: "Staffed projects" });
  await expect(projects).toContainText("Assign a scientist");
  await button("Assign scientists").click();
  await expect(
    page.getByLabel("Scientists to assign", { exact: true }),
  ).toBeFocused();
  await page
    .getByLabel("Scientists to assign", { exact: true })
    .selectOption("1");
  await page.keyboard.press("Escape");
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(projects).toContainText("1 of 3 scientists");
  await expect(projects).toContainText("Estimated finish");
  await button("Close").click();
  await button("20x").click();
  await research.click();
  await expect(projects).toContainText(
    "Complete · 70% recovery from domestic wastewater · +10 Science",
    { timeout: 90000 },
  );
  await expect(projects).toContainText("Unlock Water recovery");
  await button("Close").click();
  await button("Pause").click();
  await button("Tech Tree").click();
  const tree = page.getByRole("dialog", { name: "Tech Tree" });
  const selected = await pickDesign(tree, "Water recovery");
  await selected.getByRole("button", { name: "Unlock Water recovery" }).click();
  await expect(designInTree(tree, "Water recovery")).toHaveAttribute(
    "data-state",
    "unlocked",
  );
  await button("Close").click();
  await page.getByRole("tab", { name: "Build", exact: true }).click();
  await page
    .getByRole("complementary", { name: "Build menu" })
    .getByRole("button", { name: /Water recovery plant/ })
    .click();
  const site = await placeOnClearGround(page);
  await page.mouse.click(site.x, site.y);
  const popup = page.getByRole("dialog", { name: "Water recovery plant" });
  await expect(popup).toContainText("under Construction");
  await button("20x").click();
  await research.click();
  await projects.getByText("Water balance and recovery capacity").click();
  await expect(projects).toContainText(/Recovered [1-9]/, { timeout: 180000 });
  await expect(projects).toContainText("Fresh demand");
  await expect(projects).toContainText("Optics coolant");
});
