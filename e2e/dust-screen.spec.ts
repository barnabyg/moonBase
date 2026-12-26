import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { buildAll, scenario } from "../test/scenario";
import { saveWith } from "../test/try-scenarios/save-editing";
import { loadPausedCampaign } from "./paused-campaign";
import { structureEntry, structurePopUp } from "./base-panel";

test("a Robot fits one dust screen on an old array and the installed screen survives a file reload", async ({
  page,
}) => {
  const base = buildAll(scenario().plan("solar-array", { x: 25, y: -20 }));
  const save = saveWith(base.campaign, (state) => {
    state.unlockedDesignIds.push(
      "dust-sealed-solar-arrays",
      "electrodynamic-dust-screens",
    );
  });
  const button = await loadPausedCampaign(page, 1, save);
  const open = () =>
    structureEntry(page, /^Solar array/)
      .getByRole("button")
      .first()
      .click();
  await open();
  const popup = structurePopUp(page);
  await popup
    .getByRole("button", { name: /Fit dust screen.*1 spare Component.*Robot/ })
    .click();
  await expect(
    popup.getByRole("button", { name: "Dust screen ordered" }),
  ).toBeDisabled();
  await button("20x").click();
  const fitted = popup.getByRole("button", { name: "Dust screen installed" });
  await expect(fitted).toBeDisabled();
  await button("Pause").click();
  const download = page.waitForEvent("download");
  await button("Save").click();
  const file = await readFile(await (await download).path(), "utf8");
  await loadPausedCampaign(page, 1, file);
  await open();
  await expect(fitted).toBeDisabled();
  await expect(
    popup.getByRole("button", { name: /Fit dust screen/ }),
  ).toHaveCount(0);
});
