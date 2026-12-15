import { placeOnClearGround } from "./placement";
import { pickDesign } from "./tech-tree";
import { expect, test } from "@playwright/test";
import { oxygenSave } from "../test/try-scenarios/oxygen";

test("finish Carbon dioxide processing, build and recover breathable oxygen", async ({
  page,
}) => {
  const save = oxygenSave();
  await page.goto("/?seed=1");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Pause").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Load").click();
  await (
    await chooser
  ).setFiles({
    name: "oxygen.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
  const research = button("Research Tasks");
  await research.click();
  await page.getByRole("tab", { name: "Staffed projects" }).click();
  const projects = page.getByRole("region", { name: "Staffed projects" });
  await expect(projects).toContainText("two oxygen separators");
  await button("Assign scientists").click();
  await page
    .getByLabel("Scientists to assign", { exact: true })
    .selectOption("1");
  await page.keyboard.press("Escape");
  await button("Close").click();
  await button("20x").click();
  await research.click();
  await expect(projects).toContainText("Complete · Recover 60%", {
    timeout: 90000,
  });
  await button("Close").click();
  await button("Pause").click();
  await button("Tech Tree").click();
  const selected = await pickDesign(
    page.getByRole("dialog", { name: "Tech Tree" }),
    "Carbon dioxide processing",
  );
  await selected
    .getByRole("button", { name: "Unlock Carbon dioxide processing" })
    .click();
  await button("Close").click();
  await page
    .getByRole("complementary", { name: "Build menu" })
    .getByRole("button", { name: /Carbon dioxide processor/ })
    .click();
  const site = await placeOnClearGround(page);
  await page.mouse.click(site.x, site.y);
  await expect(
    page.getByRole("dialog", { name: "Carbon dioxide processor" }),
  ).toContainText("under Construction");
  await button("20x").click();
  await research.click();
  await projects.getByText("Oxygen balance and recovery capacity").click();
  await expect(projects).toContainText(/Oxygen returned (0\.6|[1-9])/, {
    timeout: 180000,
  });
  await expect(projects).toContainText("Fresh oxygen demand");
});
