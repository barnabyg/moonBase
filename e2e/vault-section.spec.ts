import { advanceToEvent } from "./advance-to-event";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { industrySave } from "../test/try-scenarios/base";
import { structureEntry } from "./base-panel";
import { loadPausedCampaign } from "./paused-campaign";

test("a vault section order and a fulfilled tanker offer survive the same save", async ({
  page,
}, info) => {
  const button = await loadPausedCampaign(page, 1, industrySave());
  const workshop = structureEntry(page, "Workshop");
  await workshop.getByText("Order Components", { exact: true }).click();
  await expect(workshop).toContainText("650 kg");
  await expect(workshop).toContainText("$500M");
  await workshop.getByRole("button", { name: /Order vault section/i }).click();
  await button("Launch manifest").click();
  const manifest = page.getByRole("dialog", { name: "Launch manifest" });
  const refuellingTab = manifest.getByRole("tab", {
    name: "Orbital refuelling",
  });
  await refuellingTab.click();
  await button("Confirm refuelling").click();
  const offer = manifest.getByRole("tabpanel", { name: "Orbital refuelling" });
  await expect(offer).toContainText("Fulfilled");
  await manifest.getByRole("button", { name: "Close", exact: true }).click();
  const download = page.waitForEvent("download");
  await button("Save").click();
  const path = info.outputPath("industry.moonbase");
  await (await download).saveAs(path);
  await loadPausedCampaign(page, 1, readFileSync(path, "utf8"));
  await workshop.getByText(/1 queued.*vault section/i).click();
  await expect(
    workshop.getByRole("button", { name: /Cancel unstarted/ }),
  ).toBeVisible();
  await button("Launch manifest").click();
  await refuellingTab.click();
  await expect(offer).toContainText("Fulfilled");
  await expect(button("Confirm refuelling")).toBeDisabled();
  await manifest.getByRole("button", { name: "Close", exact: true }).click();
  const log = page.getByRole("log", { name: "Notifications" });
  for (let skips = 0; skips < 30; skips++) {
    if (
      (await log.isVisible()) &&
      (await log.textContent())?.includes("1 vault section")
    )
      break;
    await advanceToEvent(page);
  }
  await expect(log).toContainText("Workshop delivered 1 vault section");
});
