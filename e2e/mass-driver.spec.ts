import { advanceToEvent } from "./advance-to-event";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { massDriverSave } from "../test/try-scenarios/base";
import { structureEntry, structurePopUp } from "./base-panel";
import { loadPausedCampaign } from "./paused-campaign";
import { placeOnClearGround } from "./placement";
import {
  addComponents,
  freshSaveWith,
} from "../test/try-scenarios/save-editing";

async function expectIndustryCount(page: Page, count: number) {
  await expect(
    page.locator(".build-group > summary", { hasText: /^Industry/ }),
  ).toHaveText(`Industry${count} can be built now from stock`);
}

test("Parts machining alone offers the Workshop but excludes the Mass driver from Industry", async ({
  page,
}) => {
  await loadPausedCampaign(
    page,
    1,
    freshSaveWith((state) => {
      state.unlockedDesignIds.push("parts-machining");
    }),
  );
  await page.getByRole("tab", { name: "Build", exact: true }).click();
  const industry = page.getByRole("group", { name: "Industry", exact: true });
  await expect(
    industry.getByRole("button", { name: /^Workshop/ }),
  ).toBeVisible();
  await expect(
    industry.getByRole("button", { name: /^Mass driver/ }),
  ).toHaveCount(0);
});

for (const workshops of [0, 1]) {
  test(`Industry counts ${workshops} Workshop kits and excludes two shared spares`, async ({
    page,
  }) => {
    await loadPausedCampaign(
      page,
      1,
      freshSaveWith((state) => {
        state.unlockedDesignIds.push(
          "parts-machining",
          "propellant-production",
        );
        for (const stock of state.stockpile.components) {
          if (stock.componentId === "spare-component") stock.count = 2;
        }
        addComponents(state, [
          { componentId: "machine-tool", count: workshops },
          { componentId: "casting-furnace", count: workshops },
        ]);
      }),
    );
    await page.getByRole("tab", { name: "Build", exact: true }).click();
    const industry = page.getByRole("group", { name: "Industry", exact: true });
    await expectIndustryCount(page, workshops);
    await expect(
      industry.getByRole("button", {
        name: "Mass driver 1 from shared spares",
      }),
    ).toBeVisible();
  });
}

test("construction imports explain how to build a mass driver even with enough spares", async ({
  page,
}) => {
  const button = await loadPausedCampaign(
    page,
    1,
    freshSaveWith((state) => {
      state.unlockedDesignIds.push("parts-machining", "propellant-production");
    }),
  );
  await button("Launch manifest").click();
  const dialog = page.getByRole("dialog", { name: "Launch manifest" });
  await dialog.getByText("Import for construction", { exact: true }).click();
  const picker = dialog.getByRole("combobox", { name: "Structure to supply" });
  await picker.selectOption({ label: "Mass driver" });
  await expect(dialog.getByText(/uses electromagnets/)).toBeVisible();
  await expect(
    dialog.getByText(/foundation needs 2 spare components/i),
  ).toBeVisible();
  await expect(
    dialog.getByText(/Build → Industry → Mass driver/),
  ).toBeVisible();
  await expect(
    dialog.getByText(/Base → Mass driver.*1,500 kg.*4,500 kg/),
  ).toBeVisible();
  await expect(dialog.getByText("All foundation parts covered.")).toBeVisible();
  await expect(button("Add missing components")).toBeDisabled();
  await picker.selectOption({ label: "Workshop" });
  await expect(dialog.getByText(/uses electromagnets/)).toBeHidden();
});

test("a waiting mass driver needs spares without placing a second site", async ({
  page,
}) => {
  await loadPausedCampaign(
    page,
    1,
    freshSaveWith((state) => {
      state.unlockedDesignIds.push("parts-machining", "propellant-production");
      for (const stock of state.stockpile.components) {
        if (stock.componentId === "spare-component") stock.count = 0;
      }
    }),
  );
  await page.getByRole("tab", { name: "Build", exact: true }).click();
  const industry = page.getByRole("group", { name: "Industry", exact: true });
  await expectIndustryCount(page, 0);
  await industry
    .getByRole("button", { name: "Mass driver 0 from shared spares" })
    .click();
  await placeOnClearGround(page);
  await page
    .getByRole("complementary", { name: "Work" })
    .getByRole("button", { name: "Import for construction" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Launch manifest" });
  await expect(dialog.getByText(/site is already on the map/)).toBeVisible();
  await expect(dialog.getByText(/Build → Industry → Mass driver/)).toBeHidden();
  await dialog.getByRole("button", { name: "Add missing components" }).click();
  await expect(dialog.getByText("All foundation parts covered.")).toBeVisible();
});

test("the six starting spares cover three mass drivers before any imports", async ({
  page,
}) => {
  await loadPausedCampaign(
    page,
    1,
    freshSaveWith((state) => {
      state.unlockedDesignIds.push("parts-machining", "propellant-production");
    }),
  );
  await page.getByRole("tab", { name: "Build", exact: true }).click();
  const industry = page.getByRole("group", { name: "Industry", exact: true });
  await expectIndustryCount(page, 0);
  const option = industry.getByRole("button", { name: /^Mass driver/ });
  await expect(option).toHaveAccessibleName("Mass driver 3 from shared spares");
  await expect(option).toHaveAttribute(
    "title",
    /Built from 2 spare Components/i,
  );
  await expect(option.locator(".build-menu__stock")).toHaveText(
    "3 from shared spares",
    { useInnerText: true },
  );
  await option.click();
  await placeOnClearGround(page);
  await expect(option).toHaveAccessibleName("Mass driver 2 from shared spares");
});

test("mass driver sections, paused shipment and next order survive save files", async ({
  page,
}, info) => {
  const button = await loadPausedCampaign(page, 1, massDriverSave());
  const driver = structureEntry(page, "Mass driver");
  const log = page.getByRole("log", { name: "Notifications" });
  const order = driver.getByRole("button", { name: "Order shipment" });
  const reload = async (name: string) => {
    const download = page.waitForEvent("download");
    await button("Save").click();
    const path = info.outputPath(name + ".moonbase");
    await (await download).saveAs(path);
    await loadPausedCampaign(page, 1, readFileSync(path, "utf8"));
  };
  for (const n of [1, 2, 3]) {
    await expect(order).toBeHidden();
    await driver.getByRole("button", { name: `Confirm section ${n}` }).click();
    await expect(log).toContainText(`Mass driver section ${n} installed`);
    if (n === 1) {
      await reload("section");
      await expect(driver).toContainText("1,500 kg of 4,500 kg installed");
      await driver
        .getByRole("button", { name: "Mass driver", exact: true })
        .click();
      const popup = structurePopUp(page);
      await popup.getByRole("button", { name: "Dismantle" }).click();
      await expect(popup).toContainText("Dismantle and lose sections");
      await popup.getByRole("button", { name: "Close" }).click();
    }
  }
  await expect(driver).toContainText("1,000 kg metals free · 500 kg left");
  await order.click();
  await expect(log).toContainText("Mass driver shipment ordered");
  await expect(driver).toContainText("48 h 0 min left");
  await driver.getByRole("button", { name: "Switch off" }).click();
  await expect(driver).toContainText("Paused · switched off · 0 kW");
  await reload("paused");
  await expect(order).toBeDisabled();
  await expect(driver).toContainText("Paused · switched off · 0 kW");
  await driver.getByRole("button", { name: "Switch on" }).click();
  for (let skips = 0; skips < 20; skips++) {
    await advanceToEvent(page);
    if ((await driver.textContent())?.includes("Next order")) break;
  }
  await expect(log).toContainText("Orbital fabricator paid $200M");
  await reload("paid");
  await expect(driver).toContainText("Next order Earth Day");
  await expect(order).toBeDisabled();
});
