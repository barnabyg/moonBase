import { writeFile } from "node:fs/promises";
import { fabricationSave } from "../../test/try-scenarios/campaign";
import { chooseThinFilmPanels } from "../array-recipe";
import { structureEntry } from "../base-panel";
import { stubDialog, test } from "./fixtures";

test("Array works recipes stay legible in the desktop app", async ({
  electronApp,
  window,
}, testInfo) => {
  const path = testInfo.outputPath("fabrication.moonbase");
  await writeFile(path, fabricationSave());
  await window.getByRole("button", { name: "Pause" }).click();
  await stubDialog(electronApp, "showOpenDialog", {
    canceled: false,
    filePaths: [path],
  });
  await window.getByRole("button", { name: "Load", exact: true }).click();
  const works = structureEntry(window, /^Array works/);
  await chooseThinFilmPanels(works.getByRole("combobox"));
});
