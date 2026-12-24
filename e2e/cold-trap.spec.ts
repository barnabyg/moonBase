import { expect, test } from "@playwright/test";
import { coldTrapSave } from "../test/try-scenarios/campaign";
import { loadPausedCampaign } from "./paused-campaign";
import { pickDesign } from "./tech-tree";

test("600 Science opens the ice line and leaves propellant within research reach", async ({
  page,
}) => {
  const button = await loadPausedCampaign(page, 1, coldTrapSave());
  await button("Tech Tree").click();
  const tree = page.getByRole("dialog", { name: "Tech Tree" });
  const ice = await pickDesign(tree, "Cold-trap mining");
  await ice.getByRole("button", { name: "Unlock Cold-trap mining" }).click();
  await expect(
    tree.getByRole("status", { name: "Science to spend" }),
  ).toHaveText("0 Science to spend");
  await expect(await pickDesign(tree, "Propellant production")).toContainText(
    "Needs 500 more Science",
  );
  await tree.getByRole("button", { name: "Close" }).click();
  await button("Launch manifest").click();
  await button("Add one Cold-trap head").click();
  for (let line = 0; line < 5; line++)
    await button("Add one Ice haul line").click();
  await expect(page.getByRole("status", { name: "Payload Mass" })).toHaveText(
    "Payload Mass: 2000 of 2000 kg",
  );
  await expect(page.getByRole("status", { name: "Launch cost" })).toContainText(
    "$3150M of $3150M",
  );
});
