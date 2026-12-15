import { catalogue } from "../src/catalogue";
import { expect, it } from "vitest";
import { loadCampaign } from "../src/simulation";
import { milestoneStep } from "../src/ui/milestone-guidance";
import {
  freshSaveWith,
  reachEveryMilestoneBut,
} from "./try-scenarios/save-editing";

it("follows the Workshop's first missing Design, then its Components, across a reload", () => {
  const loaded = loadCampaign(
    freshSaveWith((state) => {
      reachEveryMilestoneBut(state, "workshop-running");
      state.science = 400;
    }),
  );
  if (!loaded.ok) throw new Error(loaded.message);
  const { campaign } = loaded;
  const step = () => milestoneStep(campaign.snapshot());
  expect(step()?.target).toEqual({
    kind: "design",
    id: "molten-regolith-electrolysis",
  });
  expect(campaign.unlockDesign("molten-regolith-electrolysis").ok).toBe(true);
  expect(step()?.target).toEqual({ kind: "design", id: "parts-machining" });
  expect(campaign.unlockDesign("parts-machining").ok).toBe(true);
  expect(step()?.target).toEqual({ kind: "import", id: "machine-tool" });
  const again = loadCampaign(campaign.save());
  if (!again.ok) throw new Error(again.message);
  expect(milestoneStep(again.campaign.snapshot())).toEqual(step());
});

it("follows Science shortfall through an in-progress task without advancing time", () => {
  const loaded = loadCampaign(
    freshSaveWith((state) => {
      reachEveryMilestoneBut(state, "workshop-running");
    }),
  );
  if (!loaded.ok) throw new Error(loaded.message);
  const { campaign } = loaded;
  expect(milestoneStep(campaign.snapshot())?.target.kind).toBe("research");
  expect(campaign.queueResearchTask("regolith-sample-analysis").ok).toBe(true);
  campaign.advance(1);
  const before = campaign.save();
  const waiting = milestoneStep(campaign.snapshot());
  expect(waiting?.target.kind).toBe("skip");
  expect(waiting?.text).toMatch(/120 more Science.+finishes in/);
  expect(campaign.save()).toBe(before);
});

it("counts pad panels already on the manifest before asking for the beacon", () => {
  const loaded = loadCampaign(
    freshSaveWith((state) => {
      reachEveryMilestoneBut(state, "landing-pad");
    }),
  );
  if (!loaded.ok) throw new Error(loaded.message);
  const { campaign } = loaded;
  expect(milestoneStep(campaign.snapshot())?.text).toContain("Add 8");
  expect(
    campaign.setLaunchManifest([{ itemId: "pad-panel", count: 8 }]).ok,
  ).toBe(true);
  expect(milestoneStep(campaign.snapshot())?.target).toEqual({
    kind: "import",
    id: "pad-beacon",
  });
});

it("gives a destination for each of the original Campaign goals, including with later achievements", () => {
  for (const { id } of catalogue.milestones.slice(0, 18)) {
    const loaded = loadCampaign(
      freshSaveWith((state) => {
        reachEveryMilestoneBut(state, id);
      }),
    );
    if (!loaded.ok) throw new Error(loaded.message);
    expect(milestoneStep(loaded.campaign.snapshot())?.action, id).toBeTruthy();
  }
});
