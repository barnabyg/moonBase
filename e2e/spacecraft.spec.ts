import { expect, test } from "@playwright/test";
import { spacecraftSave } from "../test/try-scenarios/campaign";
import { loadPausedCampaign } from "./paused-campaign";

test("commission Spacecraft works and send one whole assembly to Earth", async ({
  page,
}) => {
  const button = await loadPausedCampaign(page, 1, spacecraftSave());
  await button("Crew jobs").click();
  const jobs = page.getByRole("dialog", { name: "Crew jobs" });
  await jobs.getByText("Major undertakings", { exact: true }).click();
  const works = jobs.getByRole("article", { name: "Spacecraft works" });
  for (const name of ["Foundation", "Installation", "Commissioning"])
    await works.getByRole("button", { name }).click();
  await jobs.getByLabel("Reserve Esteban Reyes").selectOption("works");
  await jobs.getByRole("button", { name: "Close" }).click();
  await button("20x").click();
  await expect(
    page.getByRole("status", { name: "Bulk resources" }),
  ).toContainText("Spacecraft assemblies 60 kg");
  await button("Pause").click();
  await button("Launch manifest").click();
  const screen = page.getByRole("dialog", { name: "Launch manifest" });
  await screen.getByRole("tab", { name: "Exports" }).click();
  const kg = screen.getByRole("spinbutton", {
    name: "Kilograms of Spacecraft assemblies to load",
  });
  await kg.fill("60");
  await kg.press("Enter");
  await expect(screen.getByRole("status", { name: "Return Mass" })).toHaveText(
    "Return Mass: 60 of 100 kg",
  );
  await screen.getByRole("button", { name: "Close" }).click();
  await button("Send the Lander").click();
  await button("20x").click();
  await expect(page.getByRole("status", { name: "Lander" })).toContainText(
    "turnaround",
    { timeout: 180000 },
  );
  await button("Pause").click();
  await button("Crew jobs").click();
  await expect(works).toContainText("Results 1");
});
