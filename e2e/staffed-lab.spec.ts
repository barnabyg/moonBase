import { placeOnClearGround } from "./placement";
import { designInTree, pickDesign } from "./tech-tree";
import { expect, test } from "@playwright/test";
import { staffedLabSave } from "../test/try-scenarios/campaign";

test("start and staff an investigation after the last Research Task", async ({
  page,
}) => {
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
  await projects.getByRole("button", { name: /Start Sample analysis/ }).click();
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
    "Complete · Local mineral profile · +10 Science",
    { timeout: 90000 },
  );
  await expect(
    projects.getByRole("button", { name: /Start Sample analysis/ }),
  ).toBeHidden();

  await expect(projects).toContainText("Unlock Insulated laboratories");
  await button("Close").click();
  await button("Pause").click();
  await button("Tech Tree").click();
  const tree = page.getByRole("dialog", { name: "Tech Tree" });
  const selected = await pickDesign(tree, "Insulated laboratories");
  await selected
    .getByRole("button", { name: "Unlock Insulated laboratories" })
    .click();
  await expect(designInTree(tree, "Insulated laboratories")).toHaveAttribute(
    "data-state",
    "unlocked",
  );
  await button("Close").click();
  await page.getByRole("tab", { name: "Build", exact: true }).click();
  await page
    .getByRole("complementary", { name: "Build menu" })
    .getByRole("button", { name: /Insulated laboratory/ })
    .click();
  const site = await placeOnClearGround(page);
  await page.mouse.click(site.x, site.y);
  const popup = page.getByRole("dialog", { name: "Insulated laboratory" });
  await expect(popup).toContainText("under Construction");
  await button("20x").click();
  await expect(popup).toContainText(
    "Choose a project in Research Tasks → Staffed projects.",
    {
      timeout: 120000,
    },
  );
  await research.click();
  await expect(projects).toContainText("+$1M Funding per study");
  await projects
    .getByRole("button", { name: /Start Thermal study/ })
    .first()
    .click();
  await expect(projects).toContainText("Repeat Thermal study", {
    timeout: 120000,
  });
});
