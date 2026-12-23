import { describe, expect, it } from "vitest";
import { catalogue } from "../src/catalogue";
import { findDesign, scenarioWithScience, unlock } from "./designs";
import { scenario } from "./scenario";

const categories = ["life-support", "industry", "mobility"];

/** Whether something belongs to a Design of these categories beyond the starting ones. */
function isUnlockable({ designId }: { readonly designId: string }): boolean {
  const design = findDesign(designId);
  return categories.includes(design.category) && !design.starting;
}

/** The Structures of the Life Support, Industry and Mobility Designs beyond the starting ones. */
const structures = catalogue.structureTypes.filter(isUnlockable);
/** Their Launch items: Components, vehicles and Crew supplies. */
const items = catalogue.launch.items.filter(isUnlockable);
const site = { x: 30, y: 25 };

describe.each(structures)("the $label", (type) => {
  const design = findDesign(type.designId);

  it("can't be planned until its Design is unlocked, the refusal naming the Design", () => {
    const { campaign } = scenario();
    const plan = { structureTypeId: type.id, position: site };

    for (const result of [
      campaign.checkPlacement(plan),
      campaign.planConstruction(plan),
    ]) {
      expect(result).toMatchObject({ ok: false, reason: "design-locked" });
      if (result.ok) throw new Error("expected a refusal");
      expect(result.message).toContain(design.label);
    }
    expect(campaign.snapshot().constructions).toEqual([]);
  });

  if (design.requiresProjectId) {
    it("still requires its discovery with all prerequisite Designs and ample Science", () => {
      const { campaign } = scenarioWithScience();
      for (const id of design.prerequisiteDesignIds) unlock(campaign, id);
      expect(campaign.unlockDesign(design.id)).toMatchObject({
        ok: false,
        reason: "prerequisite-missing",
      });
    });
    // The staffed Campaign exercises purchase and Construction after discovery.
    return;
  }
  it("passes the Design check after unlock, with every Component it needs shippable", () => {
    const { campaign } = scenarioWithScience();
    unlock(campaign, design.id);
    for (const id of type.alsoNeedsDesignIds ?? []) unlock(campaign, id);

    // Each on its own: a dear Structure's whole kit needs more than the
    // Programme Grant, which is the point of it.
    for (const need of type.components) {
      expect(
        campaign.setLaunchManifest([{ itemId: need.componentId, count: 1 }]),
      ).toEqual({ ok: true });
    }
    // This site has neither a radio array nor a known Deposit. The antenna
    // field and field station scenarios cover construction at suitable sites.
    const result = campaign.planConstruction({
      structureTypeId: type.id,
      position: site,
    });
    if (type.antennaField !== undefined) {
      expect(result).toMatchObject({
        ok: false,
        reason: "not-beside-radio-array",
      });
    } else if (type.id === "field-station") {
      expect(result).toMatchObject({
        ok: false,
        reason: "outside-station-reach",
      });
    } else {
      expect(result).toMatchObject({ ok: true });
    }
  });
});

describe.each(items)("the Launch item $id", (item) => {
  const design = findDesign(item.designId);

  it("names its locked Design first and checks commissioning for Crew supplies after unlock", () => {
    const { campaign } = scenarioWithScience();

    const refused = campaign.setLaunchManifest([{ itemId: item.id, count: 1 }]);
    expect(refused).toMatchObject({ ok: false, reason: "design-locked" });
    if (refused.ok) throw new Error("expected a refusal");
    expect(refused.message).toContain(design.label);
    expect(campaign.snapshot().launchManifest.items).toEqual([]);

    unlock(campaign, design.id);

    if (
      item.brings.kind === "food" ||
      item.brings.kind === "food-store" ||
      item.brings.kind === "crop-kit" ||
      item.brings.kind === "nutrients"
    ) {
      expect(
        campaign.setLaunchManifest([{ itemId: item.id, count: 1 }]),
      ).toMatchObject({
        ok: false,
        reason: "vault-required",
        message:
          "Commission a Large-scale Crew Habitat before ordering food, stores or growing supplies.",
      });
      expect(campaign.snapshot().launchManifest.items).toEqual([]);
      return;
    }
    expect(campaign.setLaunchManifest([{ itemId: item.id, count: 1 }])).toEqual(
      { ok: true },
    );
    expect(campaign.snapshot().launchManifest.items).toEqual([
      { itemId: item.id, count: 1 },
    ]);
  });
});

describe("the Life Support, Industry and Mobility Designs", () => {
  it("each unlock at least one Structure, Launch item or type of Expedition", () => {
    const designs = catalogue.designs.filter(
      (design) => categories.includes(design.category) && !design.starting,
    );

    expect(designs.length).toBeGreaterThanOrEqual(6);
    for (const design of designs) {
      expect(
        [...structures, ...items, ...catalogue.expeditions.types].map(
          (entry) => entry.designId,
        ),
      ).toContain(design.id);
    }
  });
});
