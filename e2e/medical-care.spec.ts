import { test, expect } from "@playwright/test";
import { medicalSave } from "../test/try-scenarios/medical-care";
test("staffing and interrupting treatment updates the patient and supply forecast", async ({
  page,
}) => {
  const save = medicalSave();
  await page.goto("/?seed=1");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Pause").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Load").click();
  await (
    await chooser
  ).setFiles({
    name: "medical.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(save),
  });
  await button("Crew jobs").click();
  const panel = page.getByRole("region", { name: "Medical care" });
  await expect(panel).toContainText("Nia Okafor · dehydration");
  await expect(panel).toContainText("1440 min");
  const staffing = page.getByLabel("Medics to assign", { exact: true });
  await staffing.selectOption("1");
  await expect(panel).toContainText("240 min");
  await expect(panel).toContainText("1 free");
  await button("Close").click();
  await button("20x").click();
  await button("Crew jobs").click();
  await expect(panel).toContainText("Medical kits 1");
  await staffing.selectOption("0");
  await expect(panel).toContainText("Vault recovery");
});
