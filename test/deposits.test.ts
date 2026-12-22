import { describe, expect, it } from "vitest";
import { catalogue, resourceOutputs } from "../src/catalogue";
import {
  depositFactor,
  findStructureType,
  loadCampaign,
  type Campaign,
  type GroundPosition,
  type Snapshot,
} from "../src/simulation";
import {
  describeFoundDeposit,
  describeNextDeposit,
  formatDepositFor,
} from "../src/ui/deposits-text";
import { formatEvent } from "../src/ui/notifications-text";
import { formatPlantRates } from "../src/ui/structure-state";
import {
  depositPlantSave,
  prospectingBaseSave,
  RICHER_RECIPE,
  sendExpedition,
} from "./deposits-base";
import { freshSaveWith } from "./try-scenarios";

// Deposits (#351, ADR-0014): the first Prospecting Expedition back for a
// resource finds its Deposit, and an extraction plant standing wholly on one
// makes half as much again of that resource while it runs for metals and
// silicon.

const rules = catalogue.expeditions.deposits;
const MORE = 1 + rules.makesMoreBy;
const METALS = "prospecting-metals";
const SILICON = "prospecting-silicon";

interface Found {
  readonly kindId: string;
  readonly position: GroundPosition;
}

function load(text: string): Campaign {
  const loaded = loadCampaign(text);
  if (!loaded.ok) throw new Error(loaded.message);
  return loaded.campaign;
}

/** A save's text with these Deposits found, and these observing sites if given. */
function withFound(
  text: string,
  deposits: readonly Found[],
  observingSites?: readonly Found[],
): string {
  const save = JSON.parse(text) as {
    state: { deposits: unknown; observingSites: unknown };
  };
  save.state.deposits = deposits;
  if (observingSites !== undefined) save.state.observingSites = observingSites;
  return JSON.stringify(save);
}

function apart(a: GroundPosition | undefined, b: GroundPosition): number {
  return Math.hypot((a?.x ?? Infinity) - b.x, (a?.y ?? Infinity) - b.y);
}

function bulk(snapshot: Snapshot, resourceId: string): number {
  return (
    snapshot.bulkResources.find((stock) => stock.resourceId === resourceId)
      ?.kilograms ?? 0
  );
}

function oxygen(snapshot: Snapshot): number {
  return (
    snapshot.lifeSupport.find(({ stockId }) => stockId === "oxygen")
      ?.kilograms ?? 0
  );
}

function plantOf(campaign: Campaign) {
  const plant = campaign
    .snapshot()
    .structures.find(
      ({ structureTypeId }) => structureTypeId === "extraction-plant",
    );
  if (plant === undefined) throw new Error("expected an extraction plant");
  return plant;
}

/** What an extraction plant makes of a bulk resource in an hour of the recipe that gains. */
function ratePerHour(resourceId: string): number {
  const recipe = findStructureType("extraction-plant")?.recipes?.find(
    ({ id }) => id === RICHER_RECIPE,
  );
  return (
    resourceOutputs(recipe).find(
      ({ resource }) =>
        resource.kind === "bulk-resource" && resource.resourceId === resourceId,
    )?.kilogramsPerHour ?? 0
  );
}

/** The base built on its metals Deposit, played once and loaded by each test that wants it. */
let builtOnDeposit: string | undefined;
function plantOnDeposit(): string {
  builtOnDeposit ??= depositPlantSave();
  return builtOnDeposit;
}

describe("the data catalogue's Deposits", () => {
  it("names a type of Expedition that brings each kind's resource", () => {
    for (const kind of rules.kinds) {
      expect(
        catalogue.expeditions.types.find(
          ({ id }) => id === kind.expeditionTypeId,
        ),
      ).toMatchObject({ kind: "bulk-resource", resourceId: kind.resourceId });
    }
  });

  it("names Plants whose recipe makes every kind's resource", () => {
    expect(rules.plants.map(({ structureTypeId }) => structureTypeId)).toEqual([
      "extraction-plant",
      "large-extraction-plant",
    ]);
    for (const { structureTypeId, recipeId } of rules.plants) {
      const recipe = findStructureType(structureTypeId)?.recipes?.find(
        ({ id }) => id === recipeId,
      );
      const made = resourceOutputs(recipe).map(({ resource }) =>
        resource.kind === "bulk-resource" ? resource.resourceId : undefined,
      );
      expect(made).toEqual(
        expect.arrayContaining(rules.kinds.map((kind) => kind.resourceId)),
      );
    }
  });

  it("puts a Deposit wholly on the map, nearer the Lander than an observing site, with room for several plants", () => {
    const { least, most } = rules.fromLanderMetres;
    expect(most + rules.radiusMetres).toBeLessThanOrEqual(
      Math.min(catalogue.map.widthMetres, catalogue.map.depthMetres) / 2,
    );
    expect(least).toBeGreaterThan(rules.radiusMetres);
    expect(most).toBeLessThanOrEqual(
      catalogue.expeditions.observingSites.fromLanderMetres.least,
    );
    for (const { structureTypeId } of rules.plants) {
      expect(
        findStructureType(structureTypeId)?.footprintRadiusMetres ?? Infinity,
      ).toBeLessThanOrEqual(rules.radiusMetres / 2);
    }
  });
});

describe("Prospecting finding Deposits", () => {
  it("finds the metals Deposit with the first Expedition back for metals, as well as its load, and no more after it", () => {
    const campaign = load(prospectingBaseSave());
    const before = bulk(campaign.snapshot(), "metals");
    const load1 = catalogue.expeditions.types.find(({ id }) => id === METALS);
    const kilograms = load1?.kind === "bulk-resource" ? load1.kilograms : 0;

    const first = sendExpedition(campaign, METALS);

    expect(first).toMatchObject({
      kind: "expedition-returned",
      resourceId: "metals",
      kilograms,
      depositKindId: "metals",
    });
    expect(bulk(campaign.snapshot(), "metals")).toBe(before + kilograms);
    const [deposit, ...others] = campaign.snapshot().deposits;
    expect(others).toEqual([]);
    expect(deposit).toMatchObject({
      kindId: "metals",
      label: "Metals Deposit",
      resourceId: "metals",
      radiusMetres: rules.radiusMetres,
    });
    expect(deposit?.fromLanderMetres).toBeGreaterThanOrEqual(
      rules.fromLanderMetres.least,
    );
    expect(deposit?.fromLanderMetres).toBeLessThanOrEqual(
      rules.fromLanderMetres.most,
    );

    const second = sendExpedition(campaign, METALS);

    expect(second).toMatchObject({
      kilograms: 20,
      depositKindId: undefined,
      bonus: { kind: "components", count: 2 },
    });
    expect(bulk(campaign.snapshot(), "metals")).toBe(before + kilograms + 20);
    expect(campaign.snapshot().deposits).toEqual([deposit]);
  });

  it("finds one Deposit of each kind, the silicon one clear of the metals one, and none going for water ice", () => {
    const campaign = load(prospectingBaseSave());

    const found = [
      sendExpedition(campaign, "water-ice"),
      sendExpedition(campaign, SILICON),
      sendExpedition(campaign, METALS),
      sendExpedition(campaign, SILICON),
    ].map((event) =>
      event.kind === "expedition-returned" ? event.depositKindId : event.kind,
    );

    expect(found).toEqual([undefined, "silicon", "metals", undefined]);
    const [silicon, metals] = campaign.snapshot().deposits;
    expect(silicon).toMatchObject({
      label: "Silicon Deposit",
      resourceId: "silicon",
    });
    expect(
      apart(silicon?.position, metals?.position ?? { x: 0, y: 0 }),
    ).toBeGreaterThanOrEqual(2 * rules.radiusMetres);
  });

  it("finds it in the same place every time the same save plays out, and the hazards to come are as they were", () => {
    const text = prospectingBaseSave();
    const once = load(text);
    const again = load(text);

    sendExpedition(once, METALS);
    sendExpedition(again, METALS);

    const [deposit] = once.snapshot().deposits;
    expect(deposit).toBeDefined();
    expect(again.snapshot().deposits).toEqual([deposit]);
    // With the Deposit already found, the same Expedition finds nothing, and
    // the generator ends where it did when it found one.
    const without = load(
      withFound(text, [
        { kindId: "metals", position: deposit?.position ?? { x: 0, y: 0 } },
      ]),
    );
    expect(sendExpedition(without, METALS)).toMatchObject({
      depositKindId: undefined,
    });
    const randomOf = (campaign: Campaign): unknown =>
      (JSON.parse(campaign.save()) as { random: unknown }).random;
    expect(randomOf(once)).toEqual(randomOf(without));
  });

  it("finds a Deposit clear of an observing site found before it, and an observing site clear of a Deposit", () => {
    const quietRadius =
      findStructureType("radio-telescope-array")?.keepClear?.radiusMetres ?? 0;
    const darkRadius =
      findStructureType("infrared-telescope")?.keepClear?.radiusMetres ?? 0;
    const sites = catalogue.expeditions.observingSites;
    const text = prospectingBaseSave();
    const plain = load(text);
    sendExpedition(plain, METALS);
    const [deposit] = plain.snapshot().deposits;
    if (deposit === undefined) throw new Error("expected a Deposit");

    // A radio-quiet site right where the Deposit would have been found.
    const crowded = load(
      withFound(
        text,
        [],
        [{ kindId: "radio-quiet", position: deposit.position }],
      ),
    );
    sendExpedition(crowded, METALS);

    expect(quietRadius).toBeGreaterThan(0);
    expect(
      apart(crowded.snapshot().deposits[0]?.position, deposit.position),
    ).toBeGreaterThanOrEqual(
      rules.radiusMetres + sites.radiusMetres + quietRadius,
    );

    const surveying = freshSaveWith((state) => {
      state.unlockedDesignIds.push("survey-expeditions", "infrared-astronomy");
    });
    const open = load(surveying);
    sendExpedition(open, "survey");
    const [site] = open.snapshot().observingSites;
    if (site === undefined) throw new Error("expected a dark site");

    // A Deposit right where the dark site would have been found.
    const taken = load(
      withFound(surveying, [{ kindId: "metals", position: site.position }]),
    );
    sendExpedition(taken, "survey");

    expect(darkRadius).toBeGreaterThan(0);
    expect(
      apart(taken.snapshot().observingSites[0]?.position, site.position),
    ).toBeGreaterThanOrEqual(
      rules.radiusMetres + sites.radiusMetres + darkRadius,
    );
  });

  it("keeps the Deposits found in a save", () => {
    const campaign = load(prospectingBaseSave());
    sendExpedition(campaign, METALS);

    const loaded = load(campaign.save());

    expect(loaded.snapshot().deposits).toEqual(campaign.snapshot().deposits);
    expect(sendExpedition(loaded, METALS)).toMatchObject({
      depositKindId: undefined,
    });
  });

  it("refuses a save with two Deposits of one kind, or of a kind there isn't, as damaged", () => {
    const text = prospectingBaseSave();

    expect(
      loadCampaign(
        withFound(text, [
          { kindId: "metals", position: { x: 150, y: 0 } },
          { kindId: "metals", position: { x: -150, y: 0 } },
        ]),
      ),
    ).toMatchObject({ ok: false, reason: "damaged" });
    expect(
      loadCampaign(
        withFound(text, [{ kindId: "helium", position: { x: 150, y: 0 } }]),
      ),
    ).toMatchObject({ ok: false, reason: "damaged" });
  });
});

describe("an extraction plant on a Deposit", () => {
  it("makes half as much again of the Deposit's resource as the same plant off it, from the same Regolith and power", () => {
    // The base prospected, found the metals Deposit and built on it.
    const text = plantOnDeposit();
    const on = load(text);
    const [deposit] = on.snapshot().deposits;
    if (deposit === undefined) throw new Error("expected a Deposit");
    // The same base with no Deposit found, and with it found somewhere else.
    const off = load(withFound(text, []));
    const elsewhere = load(
      withFound(text, [
        {
          kindId: "metals",
          position: { x: -deposit.position.x, y: -deposit.position.y },
        },
      ]),
    );
    const before = on.snapshot();
    const metalsRate = (campaign: Campaign): number =>
      campaign
        .forecasts()
        .bulkResources.find(({ resourceId }) => resourceId === "metals")
        ?.kilogramsPerHour ?? 0;

    expect(plantOf(on).position).toEqual(deposit.position);
    expect(plantOf(on).plant?.makesMore).toEqual([
      {
        resource: { kind: "bulk-resource", resourceId: "metals" },
        times: MORE,
      },
    ]);
    expect(plantOf(off).plant?.makesMore).toBeUndefined();
    expect(plantOf(elsewhere).plant?.makesMore).toBeUndefined();
    expect(metalsRate(off)).toBeCloseTo(ratePerHour("metals"), 9);
    expect(metalsRate(on)).toBeCloseTo(ratePerHour("metals") * MORE, 9);

    const HOURS = 10;
    for (const campaign of [on, off, elsewhere]) campaign.advance(HOURS * 60);

    const gained = (campaign: Campaign, resourceId: string): number =>
      bulk(campaign.snapshot(), resourceId) - bulk(before, resourceId);
    expect(gained(off, "metals")).toBeCloseTo(HOURS * ratePerHour("metals"), 9);
    expect(gained(on, "metals")).toBeCloseTo(gained(off, "metals") * MORE, 9);
    expect(gained(elsewhere, "metals")).toBeCloseTo(gained(off, "metals"), 9);
    // Everything else it makes and takes is as it was.
    expect(gained(on, "silicon")).toBeCloseTo(gained(off, "silicon"), 9);
    expect(gained(on, "silicon")).toBeCloseTo(
      HOURS * ratePerHour("silicon"),
      9,
    );
    expect(gained(on, "regolith")).toBeCloseTo(gained(off, "regolith"), 9);
    expect(gained(on, "regolith")).toBeLessThan(0);
    expect(oxygen(on.snapshot())).toBeCloseTo(oxygen(off.snapshot()), 9);
    expect(on.snapshot().power).toEqual(off.snapshot().power);
  });

  it("makes more silicon, and no more metals, on a silicon Deposit", () => {
    const text = plantOnDeposit();
    const plain = load(withFound(text, []));
    const onSilicon = load(
      withFound(text, [
        { kindId: "silicon", position: plantOf(plain).position },
      ]),
    );
    const before = plain.snapshot();

    plain.advance(180);
    onSilicon.advance(180);

    const gained = (campaign: Campaign, resourceId: string): number =>
      bulk(campaign.snapshot(), resourceId) - bulk(before, resourceId);
    expect(gained(onSilicon, "silicon")).toBeCloseTo(
      gained(plain, "silicon") * MORE,
      9,
    );
    expect(gained(onSilicon, "metals")).toBeCloseTo(gained(plain, "metals"), 9);
  });

  it("makes no more running for oxygen", () => {
    const text = plantOnDeposit();
    const on = load(text);
    const off = load(withFound(text, []));
    for (const campaign of [on, off]) {
      const set = campaign.setPlantRecipe(plantOf(campaign).id, "oxygen");
      if (!set.ok) throw new Error(set.message);
      // The batch it had started for metals and silicon finishes first.
      campaign.advance(60);
    }
    const metals = bulk(on.snapshot(), "metals");
    const offMetals = bulk(off.snapshot(), "metals");

    on.advance(180);
    off.advance(180);

    expect(plantOf(on).plant?.batch?.recipeId).toBe("oxygen");
    expect(plantOf(on).plant?.makesMore).toBeUndefined();
    expect(bulk(on.snapshot(), "metals") - metals).toBeGreaterThan(0);
    expect(bulk(on.snapshot(), "metals") - metals).toBeCloseTo(
      bulk(off.snapshot(), "metals") - offMetals,
      9,
    );
  });

  it("gains nothing standing only partly on the Deposit", () => {
    const text = plantOnDeposit();
    const plant = plantOf(load(text));
    const footprint =
      findStructureType("extraction-plant")?.footprintRadiusMetres ?? 0;
    const shifted = (metres: number): Campaign =>
      load(
        withFound(text, [
          {
            kindId: "metals",
            position: { x: plant.position.x + metres, y: plant.position.y },
          },
        ]),
      );

    // Its footprint just reaches the circle's edge, then runs a metre past it.
    expect(
      plantOf(shifted(rules.radiusMetres - footprint)).plant?.makesMore,
    ).toBeDefined();
    expect(
      plantOf(shifted(rules.radiusMetres - footprint + 1)).plant?.makesMore,
    ).toBeUndefined();
  });

  it("suits a large extraction plant too, and no other Plant, recipe or resource", () => {
    const position = { x: 150, y: 0 };
    const deposits = [{ kindId: "metals", position }];
    const metals = { kind: "bulk-resource", resourceId: "metals" } as const;
    const factor = (
      structureTypeId: string,
      recipeId: string,
      resource: Parameters<typeof depositFactor>[3] = metals,
    ): number =>
      depositFactor(
        deposits,
        { structureTypeId, position },
        recipeId,
        resource,
      );

    expect(factor("extraction-plant", RICHER_RECIPE)).toBe(MORE);
    expect(factor("large-extraction-plant", RICHER_RECIPE)).toBe(MORE);
    expect(factor("large-extraction-plant", "oxygen")).toBe(1);
    expect(
      factor("extraction-plant", RICHER_RECIPE, {
        kind: "bulk-resource",
        resourceId: "silicon",
      }),
    ).toBe(1);
    expect(
      factor("extraction-plant", RICHER_RECIPE, {
        kind: "life-support",
        stockId: "oxygen",
      }),
    ).toBe(1);
    expect(factor("workshop", "spare-components")).toBe(1);
    expect(
      depositFactor(
        [],
        { structureTypeId: "extraction-plant", position },
        RICHER_RECIPE,
        metals,
      ),
    ).toBe(1);
  });
});

describe("what the player reads of Deposits", () => {
  const metals = {
    kindId: "metals",
    label: "Metals Deposit",
    resourceId: "metals",
    position: { x: 180, y: 0 },
    radiusMetres: rules.radiusMetres,
    fromLanderMetres: 180,
  };
  const silicon = {
    kindId: "silicon",
    label: "Silicon Deposit",
    resourceId: "silicon",
    position: { x: -200, y: 0 },
    radiusMetres: rules.radiusMetres,
    fromLanderMetres: 200,
  };

  it("says in the notification what the Expedition found", () => {
    const back = {
      kind: "expedition-returned",
      atMinute: 0,
      resourceId: "metals",
      kilograms: 30,
    } as const;

    expect(formatEvent({ ...back, depositKindId: undefined })).toBe(
      "Expedition back with 30 kg of metals, now in the base's stock",
    );
    expect(formatEvent({ ...back, depositKindId: "metals" })).toBe(
      "Expedition back with 30 kg of metals, now in the base's stock. It found a metals Deposit, where an extraction plant or a large extraction plant makes 50% more metals. The Expeditions screen shows it on the map",
    );
  });

  it("describes a found Deposit, and what the next Expedition back will find", () => {
    expect(describeFoundDeposit(metals)).toBe(
      "Metals Deposit, 180 m from the Lander: an extraction plant or a large extraction plant standing wholly on it makes 50% more metals while it runs for metals and silicon.",
    );
    expect(describeNextDeposit(SILICON, [metals])).toBe(
      "The first one back also finds a silicon Deposit, where an extraction plant or a large extraction plant makes 50% more silicon.",
    );
    expect(describeNextDeposit(METALS, [metals])).toBeUndefined();
    expect(describeNextDeposit("water-ice", [])).toBeUndefined();
  });

  it("says whether an extraction plant stands on a Deposit, and nothing for a Structure none suits", () => {
    expect(formatDepositFor("extraction-plant", { x: 0, y: 0 }, [])).toBe(
      "no Deposit found yet: Prospecting finds one",
    );
    expect(
      formatDepositFor("large-extraction-plant", { x: 190, y: 0 }, [metals]),
    ).toBe(
      "making 50% more metals on the metals Deposit, while it runs for metals and silicon",
    );
    expect(formatDepositFor("extraction-plant", { x: 0, y: 0 }, [metals])).toBe(
      "not wholly on the metals Deposit, 180 m from the Lander",
    );
    // Its 3 m footprint runs a metre past the circle's edge.
    expect(
      formatDepositFor("extraction-plant", { x: 203, y: 0 }, [metals, silicon]),
    ).toBe(
      "not wholly on the metals Deposit, 180 m from the Lander, or the silicon Deposit, 200 m from the Lander",
    );
    expect(
      formatDepositFor("workshop", { x: 180, y: 0 }, [metals]),
    ).toBeUndefined();
    expect(
      formatDepositFor("infrared-telescope", { x: 180, y: 0 }, [metals]),
    ).toBeUndefined();
  });

  it("counts the Deposit in what the plant's pop-up says it makes an hour", () => {
    const text = plantOnDeposit();

    expect(formatPlantRates(plantOf(load(text)))).toBe(
      "making 0.01 kg of oxygen, 0.9 kg of metals and 0.4 kg of silicon an hour from 4 kg of Regolith",
    );
    expect(formatPlantRates(plantOf(load(withFound(text, []))))).toBe(
      "making 0.01 kg of oxygen, 0.6 kg of metals and 0.4 kg of silicon an hour from 4 kg of Regolith",
    );
  });
});
