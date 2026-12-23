import { expect, test } from "@playwright/test";
import { dismantle, structuresList } from "./base-panel";
import { placeOnClearGround } from "./placement";

test("the Mission Director moves from the Lander into a commissioned Habitat, which then can't be dismantled", async ({
  page,
}) => {
  await page.goto("/?seed=1");
  const missionDirector = page.getByRole("status", {
    name: "Mission Director",
  });
  const lander = page.getByRole("status", { name: "Lander" });
  await expect(missionDirector).toHaveText("Living aboard the Lander");
  await expect(lander).toHaveText("Lander landed · Mission Director aboard");

  // The Habitat needs power, so a solar array comes first and the Robot
  // cables the Habitat to it.
  await page.getByRole("tab", { name: "Build", exact: true }).click();
  const buildMenu = page.getByRole("complementary", { name: "Build menu" });
  await buildMenu.getByRole("button", { name: /Solar array/ }).click();
  await placeOnClearGround(page);
  await buildMenu.getByRole("button", { name: /Inflatable Habitat/ }).click();
  await placeOnClearGround(page);
  await page.getByRole("tab", { name: "Status", exact: true }).click();
  const skip = page.getByRole("button", { name: "Skip to next event" });
  const notifications = page.getByRole("log", { name: "Notifications" });
  await skip.click();
  await expect(notifications).toContainText("Solar array commissioned");
  await skip.click();
  await expect(notifications).toContainText("Inflatable Habitat commissioned");

  const structures = structuresList(page);
  // Dust has worn the solar array down a little since it was commissioned.
  // Habitats are listed first.
  await expect(structures.getByRole("listitem")).toHaveText([
    /^Inflatable Habitat Condition 100% unshielded(?!,)/,
    /^Solar array Condition 9\d% Dust coating \d+%(?!,)/,
  ]);
  await structures.getByRole("button", { name: "Move in" }).click();

  await expect(missionDirector).toHaveText(
    /^Living in the Inflatable Habitat · power fails in \d+d \d+h$/,
  );
  await expect(lander).toHaveText("Lander landed · free to fly");
  await expect(structures.getByRole("listitem")).toHaveText([
    /, the Mission Director's home/,
    /^Solar array/,
  ]);
  await expect(
    structures.getByRole("button", { name: "Move in" }),
  ).toBeHidden();

  await dismantle(
    page,
    structures.getByRole("listitem").filter({ hasText: "Inflatable Habitat" }),
  );
  await expect(page.getByRole("alert")).toHaveText(
    "The Mission Director lives in it. Move them to another Habitat first.",
  );
  await expect(page.getByRole("complementary", { name: "Work" })).toHaveText(
    "WorkNo work under way",
  );
  // It goes away by itself after a few seconds.
  await expect(page.getByRole("alert")).toBeHidden();
});
