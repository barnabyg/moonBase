import { expect, test, type Page } from "@playwright/test";
import { structurePopUp } from "./base-panel";
import { tryScenarios } from "../test/try-scenarios";

/**
 * Starts a base with a stocked Large-scale Crew Habitat being commissioned and
 * every earlier Milestone reached, as `npm run try -- crew-habitat` does, with the
 * game paused so that nothing moves on between the steps.
 */
async function loadBase(page: Page): Promise<void> {
  const scenario = tryScenarios.find(({ id }) => id === "crew-habitat");
  if (scenario === undefined) throw new Error("expected the scenario");
  await page.goto("/?seed=1");
  await speed(page, "Pause");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await (
    await chooser
  ).setFiles({
    name: "crew-habitat.moonbase",
    mimeType: "application/json",
    buffer: Buffer.from(scenario.save()),
  });
  // What the Milestones' title says is "Now", shown once the section is folded.
  await expect(
    page.getByRole("status", {
      name: "Milestones summary",
      includeHidden: true,
    }),
  ).toHaveText("Large-scale Crew Habitat commissioned");
}

function speedButton(page: Page, name: string) {
  return page
    .getByRole("group", { name: "Game speed" })
    .getByRole("button", { name, exact: true });
}

async function speed(page: Page, name: string): Promise<void> {
  await speedButton(page, name).click();
}

test("commissioning a Large-scale Crew Habitat celebrates Act 4, pausing the game until the player carries on", async ({
  page,
}) => {
  await loadBase(page);
  const celebration = page.getByRole("dialog", { name: "Ready for Crew" });
  await expect(celebration).toBeHidden();

  await speed(page, "20x");

  await expect(celebration).toBeVisible();
  await expect(celebration).toContainText("next phase");
  await expect(celebration).toContainText("goes on");
  await expect(speedButton(page, "Pause")).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await celebration.getByRole("button", { name: "Carry on" }).click();

  await expect(celebration).toBeHidden();
  await expect(speedButton(page, "20x")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(
    page.getByText("Milestone reached: Large-scale Crew Habitat commissioned"),
  ).toBeVisible();
  await speed(page, "Pause");
  await expect(
    page.getByRole("status", { name: "Current Milestone" }),
  ).toHaveText("Now Prepare a berth");
  await page.getByRole("button", { name: "Show on map", exact: true }).click();
  const vault = structurePopUp(page);
  await expect(vault).toContainText("0 of 24 occupied");
  await expect(vault).toContainText("600 kg oxygen");
  await expect(vault).toContainText("2,500 kg water");
  await vault.getByRole("button", { name: "Connect power" }).click();
  await speed(page, "20x");
  await expect(vault.getByRole("button", { name: "Test load" })).toBeVisible();
  await speed(page, "Pause");
  await vault.getByLabel("Trial berths").selectOption("4");
  await expect(vault).toContainText("2 kW");
  await expect(vault).toContainText("Night shortfall");
  await vault.getByRole("button", { name: "Test load" }).click();
  await speed(page, "20x");
  await expect(vault).toContainText("Berth check passed");
  await vault.getByRole("button", { name: "Stop test" }).click();
  await expect(vault).toContainText("Dormant");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Find Crew", exact: true }).click();
  await expect(page.getByLabel("Destination vault")).toBeFocused();
});

test("plan food for a team before recruiting anyone", async ({ page }) => {
  await loadBase(page);
  await page.getByRole("button", { name: "Launch manifest" }).click();
  const imports = page.getByRole("dialog", { name: "Launch manifest" });
  await expect(imports).toBeVisible();
  await expect(
    imports.getByRole("button", { name: "Add one Packaged food, 32 kg" }),
  ).toBeHidden();
  await expect(
    imports.getByRole("button", { name: "Add one Food store" }),
  ).toBeHidden();
  await imports.getByRole("button", { name: "Close", exact: true }).click();
  await speed(page, "20x");
  await page.getByRole("button", { name: "Carry on" }).click();
  await speed(page, "Pause");
  await page.getByRole("button", { name: "Launch manifest" }).click();
  const manifest = page.getByRole("dialog", { name: "Launch manifest" });
  const preview = manifest.getByRole("status", { name: "Food forecast" });
  await expect(preview).toContainText("0 of 600 kg");
  await expect(preview).toContainText("No Crew demand");
  const residents = manifest.getByRole("spinbutton", {
    name: "Projected residents",
  });
  await residents.fill("4");
  await manifest
    .getByRole("button", { name: "Add one Packaged food, 32 kg" })
    .click();
  await expect(preview).toContainText("3.2 kg per Earth Day");
  await expect(preview).toContainText(
    "32 kg after landing lasts 10 Earth Days",
  );
  await residents.fill("2");
  await expect(preview).toContainText(
    "32 kg after landing lasts 20 Earth Days",
  );
  await manifest.getByRole("button", { name: "Add one Food store" }).click();
  await expect(preview).toContainText("900 kg capacity");
  await expect(
    manifest.getByRole("status", { name: "Payload Mass" }),
  ).toContainText("132 of 2000 kg");
});
