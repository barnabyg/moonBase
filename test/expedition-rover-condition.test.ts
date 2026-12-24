import { describe, expect, it, vi } from "vitest";
import {
  catalogue,
  type Catalogue,
  type ExpeditionType,
} from "../src/catalogue";
import {
  loadCampaign,
  type Campaign,
  type ExpeditionForecast,
  type GameEvent,
} from "../src/simulation";
import { ATTENTION_ORDER, listAttention } from "../src/ui/attention-text";
import { formatCondition, formatDuration } from "../src/ui/format";
import {
  describeExpedition,
  describeRoverCost,
  formatExpeditionLine,
} from "../src/ui/status-panel-expedition-text";
import { warnsOfWornRover } from "../src/ui/status-warnings";
import { freshSaveWith } from "./try-scenarios";
import { stockOf } from "./try-scenarios/save-editing";
import { changed, worn } from "./worn";

// What an Expedition costs the Rover, and what a worn Rover costs an
// Expedition (#353). Nothing strikes at random, and the Robot digs no
// Regolith, so that only the Expedition wears the Rover.
vi.mock("../src/catalogue", async (importOriginal) => {
  const actual = await importOriginal<{ catalogue: Catalogue }>();
  const { withoutDigging } = await import("./without-digging");
  const { withoutMicrometeorites } = await import("./without-micrometeorites");
  return {
    ...actual,
    catalogue: withoutMicrometeorites(withoutDigging(actual.catalogue)),
  };
});

const { types } = catalogue.expeditions;
const [waterIce] = types;
const survey = typeOf("survey");
const wearPerHour = catalogue.rover.dustWearPercentPerDrivingHour;
const curve = catalogue.machinePerformance;

function typeOf(id: string): ExpeditionType {
  const found = types.find((type) => type.id === id);
  if (found === undefined) throw new Error(`expected an Expedition "${id}"`);
  return found;
}

/** How long a type is away with the Rover at full performance, in game-minutes. */
function fullMinutes(type: ExpeditionType): number {
  return type.awayEarthDays * 24 * 60;
}

/** The Rover's performance at a Condition, by the data catalogue's curve. */
function performanceAt(conditionPercent: number): number {
  return conditionPercent >= curve.thresholdPercent
    ? 1
    : (conditionPercent / curve.thresholdPercent) ** curve.exponent;
}

/**
 * The Condition as it leaves the map at which a type's time away alone would
 * wear the Rover to 0%: where the Condition equals the wear for the time,
 * which is the type's time divided by the performance at that Condition.
 * With today's numbers, about 19% for water ice, 27% for fieldwork and 35%
 * for a Survey. The drive to the map edge and back wears it too, so the
 * Condition an Expedition is refused below is a little higher.
 */
function wornOutByTimeAwayAt(type: ExpeditionType): number {
  const wear = wearPerHour * type.awayEarthDays * 24;
  return wear >= curve.thresholdPercent
    ? wear
    : (wear * curve.thresholdPercent ** curve.exponent) **
        (1 / (1 + curve.exponent));
}

/**
 * A Campaign an hour into its first Daylight, with every type of
 * Expedition's Design unlocked, the Rover worn to a Condition, and no spare
 * Components for the Robot to maintain it with.
 */
function baseWithRoverAt(
  conditionPercent: number,
  type?: ExpeditionType,
): Campaign {
  const loaded = loadCampaign(
    freshSaveWith((state) => {
      state.unlockedDesignIds.push(
        ...new Set(types.flatMap(({ designId }) => designId ?? [])),
      );
      if (type?.kind === "outpost") {
        state.surveyedLandmarkIds.push(type.landmarkId);
        for (const id of type.alsoNeedsDesignIds ?? [])
          if (!state.unlockedDesignIds.includes(id))
            state.unlockedDesignIds.push(id);
        stockOf(state, "metals", type.metalsKg);
        stockOf(state, "propellant", type.propellantKg);
      }
    }),
  );
  if (!loaded.ok) throw new Error(loaded.message);
  return worn(loaded.campaign, "rover-1", conditionPercent, 0);
}

function roverCondition(campaign: Campaign): number {
  return campaign.snapshot().rovers[0]?.conditionPercent ?? Number.NaN;
}

function forecastOf(
  campaign: Campaign,
  type: ExpeditionType,
): ExpeditionForecast {
  const found = campaign
    .snapshot()
    .expeditionForecasts.find(({ typeId }) => typeId === type.id);
  if (found === undefined) throw new Error("expected a forecast");
  return found;
}

/** The lowest whole Condition at which an Expedition of a type is started, from where the Rover first stands. */
function lowestSent(type: ExpeditionType): number {
  for (let percent = 1; percent <= 100; percent++) {
    if (baseWithRoverAt(percent, type).startExpedition(type.id).ok)
      return percent;
  }
  throw new Error(`${type.label} was never started.`);
}

interface Watched {
  /** How long it was away, by the event as it left. */
  readonly awayMinutes: number;
  readonly conditionOnLeaving: number;
  /** The Rover's Condition as it stopped beside the stockpile to unload. */
  readonly conditionOnReturn: number;
  readonly events: readonly GameEvent[];
}

/** Starts an Expedition and runs the Campaign until what it brought back is in the base's stock. */
function send(campaign: Campaign, type: ExpeditionType): Watched {
  const started = campaign.startExpedition(type.id);
  if (!started.ok) throw new Error(started.message);
  const events: GameEvent[] = [];
  let away: number | undefined;
  let conditionOnLeaving = Number.NaN;
  let conditionOnReturn = Number.NaN;
  const limit = 60 * 24 * 60;
  for (let minute = 0; campaign.snapshot().expedition !== undefined;) {
    if (minute > limit) throw new Error("The Expedition never came back.");
    const { expedition, clock } = campaign.snapshot();
    // An hour at a time while it is well away, and otherwise by the minute.
    const step =
      expedition?.stage === "away" &&
      (expedition.returnsAtMinute ?? 0) - clock.elapsedMinutes > 120
        ? 60
        : 1;
    const stepped = campaign.advance(step);
    minute += step;
    events.push(...stepped);
    const left = stepped.find((event) => event.kind === "expedition-left");
    if (left?.kind === "expedition-left") {
      away = left.returnsAtMinute - left.atMinute;
      conditionOnLeaving = roverCondition(campaign);
    }
    if (
      Number.isNaN(conditionOnReturn) &&
      campaign.snapshot().expedition?.stage === "unloading"
    ) {
      conditionOnReturn = roverCondition(campaign);
    }
  }
  if (away === undefined) throw new Error("The Expedition never left.");
  return { awayMinutes: away, conditionOnLeaving, conditionOnReturn, events };
}

describe("a worn Rover on an Expedition", () => {
  it.each([100, curve.thresholdPercent + 10])(
    "is away exactly as long as its type says with the Rover at %d%%",
    (percent) => {
      const watched = send(baseWithRoverAt(percent), waterIce);

      expect(watched.conditionOnLeaving).toBeGreaterThanOrEqual(
        curve.thresholdPercent,
      );
      expect(watched.awayMinutes).toBe(fullMinutes(waterIce));
    },
  );

  it("is away longer below the performance threshold, by the Rover's performance as it leaves the map", () => {
    const watched = send(
      baseWithRoverAt(curve.thresholdPercent - 10),
      waterIce,
    );

    const performance = performanceAt(watched.conditionOnLeaving);
    expect(performance).toBeLessThan(1);
    expect(watched.awayMinutes).toBe(
      Math.round(fullMinutes(waterIce) / performance),
    );
    expect(watched.awayMinutes).toBeGreaterThan(fullMinutes(waterIce));
  });

  it("is away twice as long at half the performance", () => {
    // Worn so that the drive to the map edge leaves it at the Condition
    // where the curve gives half.
    const half =
      curve.thresholdPercent * 0.5 ** (1 / curve.exponent) +
      (roverCondition(baseWithRoverAt(100)) -
        send(baseWithRoverAt(100), waterIce).conditionOnLeaving) /
        0.5;
    const watched = send(baseWithRoverAt(half), waterIce);

    expect(watched.awayMinutes / fullMinutes(waterIce)).toBeCloseTo(2, 1);
  });

  it("has its time away set once, as it leaves: it doesn't grow as the Rover wears on while away", () => {
    const campaign = baseWithRoverAt(curve.thresholdPercent - 10);
    campaign.startExpedition(waterIce.id);
    while (campaign.snapshot().expedition?.stage !== "away") {
      campaign.advance(1);
    }
    const { returnsAtMinute } = campaign.snapshot().expedition ?? {};
    const before = roverCondition(campaign);

    campaign.advance(24 * 60);

    expect(roverCondition(campaign)).toBeLessThan(before);
    expect(campaign.snapshot().expedition).toMatchObject({
      stage: "away",
      returnsAtMinute,
    });
  });

  it("shows the longer time on the status panel's line, and skipping to the next event waits for it", () => {
    const campaign = baseWithRoverAt(curve.thresholdPercent - 10);
    const forecast = forecastOf(campaign, waterIce);
    if (!forecast.comesBack) throw new Error("expected it to come back");
    campaign.startExpedition(waterIce.id);
    let left: GameEvent | undefined;
    while (left === undefined) {
      left = campaign
        .advanceToNextEvent()
        .find((event) => event.kind === "expedition-left");
    }
    const state = campaign.snapshot();

    expect(
      describeExpedition(state.expedition, state.clock.elapsedMinutes),
    ).toBe(`away, back in ${formatDuration(forecast.awayMinutes)}`);
    expect(forecast.awayMinutes).toBeGreaterThan(fullMinutes(waterIce));

    let back: GameEvent | undefined;
    for (let skips = 0; back === undefined; skips++) {
      if (skips > 200) throw new Error("The Expedition never came back.");
      back = campaign
        .advanceToNextEvent()
        .find((event) => event.kind === "expedition-returned");
    }
    expect(back.atMinute).toBeGreaterThan(left.atMinute + forecast.awayMinutes);
  });
});

describe("the forecast of what an Expedition costs the Rover", () => {
  it("gives one for each type in the data catalogue, and none while an Expedition is under way", () => {
    const campaign = baseWithRoverAt(100);

    expect(
      campaign.snapshot().expeditionForecasts.map(({ typeId }) => typeId),
    ).toEqual(types.map(({ id }) => id));

    campaign.startExpedition(waterIce.id);
    expect(campaign.snapshot().expeditionForecasts).toEqual([]);
  });

  it.each([
    [100, waterIce.id],
    [curve.thresholdPercent + 10, waterIce.id],
    [curve.thresholdPercent, waterIce.id],
    [curve.thresholdPercent - 5, waterIce.id],
    [curve.thresholdPercent - 10, waterIce.id],
    [curve.thresholdPercent - 20, waterIce.id],
    [curve.thresholdPercent - 5, survey.id],
  ])(
    "is what happens: from %d%%, the Rover is away as long as it said and comes back at the Condition it said (%s)",
    (percent, typeId) => {
      const type = typeOf(typeId);
      const campaign = baseWithRoverAt(percent);
      const forecast = forecastOf(campaign, type);
      if (!forecast.comesBack) throw new Error("expected it to come back");

      const watched = send(campaign, type);

      expect(watched.awayMinutes).toBe(forecast.awayMinutes);
      // To the whole percent, as the screen shows it, and far closer.
      expect(formatCondition(watched.conditionOnReturn)).toBe(
        formatCondition(forecast.returnConditionPercent),
      );
      expect(watched.conditionOnReturn).toBeCloseTo(
        forecast.returnConditionPercent,
        6,
      );
      // It wears for every hour away, as before.
      expect(
        watched.conditionOnLeaving - watched.conditionOnReturn,
      ).toBeGreaterThan((watched.awayMinutes / 60) * wearPerHour);
    },
  );
});

describe("starting an Expedition the Rover wouldn't come back from", () => {
  const unstaffed = types.filter(
    (type) => !(type.kind === "bulk-resource" && type.fieldworkOnly),
  );
  it.each(unstaffed.map((type) => [type.label, type] as const))(
    "is refused below a Condition the data catalogue's wear, time away and performance curve set (%s)",
    (_label, type) => {
      const byTimeAway = wornOutByTimeAwayAt(type);
      const lowest = lowestSent(type);

      // The time away alone rules out everything below this, and the drive
      // to the map edge and back, slow at so low a Condition, a little more.
      expect(lowest).toBeGreaterThan(byTimeAway);
      expect(lowest).toBeLessThan(byTimeAway + 5);
      // The refusal and the forecast are one answer, either side of it.
      for (const percent of [lowest - 1, lowest]) {
        const campaign = baseWithRoverAt(percent, type);
        const sent = percent === lowest;
        expect(forecastOf(campaign, type).comesBack).toBe(sent);
        expect(campaign.startExpedition(type.id).ok).toBe(sent);
      }
    },
  );

  it("is refused at every Condition below the lowest it is sent at", () => {
    const lowest = lowestSent(waterIce);

    for (let percent = 1; percent < lowest; percent++) {
      expect(
        baseWithRoverAt(percent).startExpedition(waterIce.id),
      ).toMatchObject({ ok: false, reason: "rover-too-worn" });
    }
  });

  it("takes a longer type's refusal at a higher Condition", () => {
    // Landmarks among them, which come after the types sent again and again.
    const byLength = unstaffed
      .toSorted((a, b) => a.awayEarthDays - b.awayEarthDays)
      .map(lowestSent);

    expect(byLength).toEqual(byLength.toSorted((a, b) => a - b));
    expect(lowestSent(survey)).toBeGreaterThan(lowestSent(waterIce));
  });

  it("says why, and what to do", () => {
    const percent = lowestSent(survey) - 1;
    const campaign = baseWithRoverAt(percent);

    expect(campaign.startExpedition(survey.id)).toEqual({
      ok: false,
      reason: "rover-too-worn",
      message: `The Rover wouldn't make it back: its Condition is ${percent}%, and a Survey would take more than that. Maintain it first.`,
    });
    expect(campaign.snapshot().expedition).toBeUndefined();
    expect(
      baseWithRoverAt(lowestSent(waterIce) - 1).startExpedition(waterIce.id),
    ).toMatchObject({
      message: `The Rover wouldn't make it back: its Condition is ${lowestSent(waterIce) - 1}%, and an Expedition for water ice would take more than that. Maintain it first.`,
    });
  });

  it("still sends a Rover too worn for a Survey for water ice", () => {
    const campaign = baseWithRoverAt(lowestSent(survey) - 1);

    expect(campaign.startExpedition(survey.id).ok).toBe(false);
    expect(campaign.startExpedition(waterIce.id)).toEqual({ ok: true });
  });

  it("sends it at the lowest Condition it allows, and it comes back unbroken", () => {
    const campaign = baseWithRoverAt(lowestSent(waterIce));

    const watched = send(campaign, waterIce);

    expect(watched.conditionOnReturn).toBeGreaterThan(0);
    expect(watched.events.map((event) => event.kind)).toContain(
      "expedition-returned",
    );
  });
});

describe("an Expedition under way in an older save, with a Rover that wouldn't be sent now", () => {
  /** An Expedition that has left the map, saved, with the Rover's Condition changed in the save. */
  function awayWithRoverAt(conditionPercent: number): {
    readonly campaign: Campaign;
    readonly returnsAtMinute: number | undefined;
  } {
    const campaign = baseWithRoverAt(100);
    campaign.startExpedition(waterIce.id);
    while (campaign.snapshot().expedition?.stage !== "away") {
      campaign.advance(1);
    }
    const { returnsAtMinute } = campaign.snapshot().expedition ?? {};
    return {
      campaign: changed(campaign, (state) => {
        for (const rover of state.rovers) {
          rover.conditionPercent = conditionPercent;
        }
      }),
      returnsAtMinute,
    };
  }

  it("comes back when it would have, with what it went for, and the Rover unbroken", () => {
    const tooWorn = lowestSent(waterIce) / 4;
    const { campaign, returnsAtMinute } = awayWithRoverAt(tooWorn);
    expect(campaign.snapshot().expedition).toMatchObject({
      stage: "away",
      returnsAtMinute,
    });
    const events: GameEvent[] = [];

    for (
      let hours = 0;
      campaign.snapshot().expedition?.stage === "away";
      hours++
    ) {
      if (hours > 40 * 24) throw new Error("It never came back onto the map.");
      events.push(...campaign.advance(60));
    }
    // Back on the map in the hour it was due.
    expect(campaign.snapshot().clock.elapsedMinutes).toBeLessThan(
      (returnsAtMinute ?? 0) + 60,
    );
    for (let hours = 0; campaign.snapshot().expedition !== undefined; hours++) {
      if (hours > 60 * 24) throw new Error("It never reached the stockpile.");
      events.push(...campaign.advance(60));
    }

    expect(events.map((event) => event.kind)).toContain("expedition-returned");
    expect(events.map((event) => event.kind)).not.toContain("rover-broken");
    expect(roverCondition(campaign)).toBeGreaterThan(0);
  });
});

describe("the Expeditions screen's row for a type", () => {
  it("says the Rover's Condition now, how long it will be away and the Condition it will come back at", () => {
    const percent = curve.thresholdPercent - 10;
    const campaign = baseWithRoverAt(percent);
    const forecast = forecastOf(campaign, waterIce);
    if (!forecast.comesBack) throw new Error("expected it to come back");

    const words = describeRoverCost(campaign.snapshot(), waterIce.id);

    expect(words).toBe(
      `Rover ${percent}% now: away for ${formatDuration(forecast.awayMinutes)}, back at about ${formatCondition(forecast.returnConditionPercent)}.`,
    );
    expect(words).toMatch(
      /^Rover \d+% now: away for \d+ Earth Days( \d+ hours?)?, back at about \d+%\.$/,
    );
    // A longer type from the same Rover is away longer and costs it more.
    const longer = forecastOf(campaign, survey);
    if (!longer.comesBack) throw new Error("expected it to come back");
    expect(longer.awayMinutes).toBeGreaterThan(forecast.awayMinutes);
    expect(longer.returnConditionPercent).toBeLessThan(
      forecast.returnConditionPercent,
    );
  });

  it("says a Rover too worn for it wouldn't make it back, and to maintain it", () => {
    const percent = lowestSent(survey) - 1;
    const state = baseWithRoverAt(percent).snapshot();

    expect(describeRoverCost(state, survey.id)).toBe(
      `Rover ${percent}% now: it wouldn't make it back. Maintain it first.`,
    );
    expect(describeRoverCost(state, waterIce.id)).toMatch(/back at about/);
  });

  it("says a Broken Rover can't be driven", () => {
    expect(describeRoverCost(baseWithRoverAt(0).snapshot(), waterIce.id)).toBe(
      "Rover Broken: it can't be driven until it has been maintained.",
    );
  });

  it("gives the Rover's Condition alone while an Expedition is under way", () => {
    const campaign = baseWithRoverAt(80);
    campaign.startExpedition(waterIce.id);

    expect(describeRoverCost(campaign.snapshot(), survey.id)).toBe(
      "Rover 80% now, on the Expedition under way.",
    );
  });
});

describe("the warning that the Rover is too worn for water ice", () => {
  const attention = (campaign: Campaign) =>
    listAttention(campaign.snapshot(), campaign.forecasts());

  it("has its place in the needs-attention list's order, after the spare Components and before what is Broken", () => {
    const place = ATTENTION_ORDER.indexOf("worn-rover");

    expect(place).toBe(ATTENTION_ORDER.indexOf("spare-components") + 1);
    expect(place).toBe(ATTENTION_ORDER.indexOf("broken") - 1);
  });

  it("stands in the status panel and the needs-attention list once starting one would be refused", () => {
    const percent = lowestSent(waterIce) - 1;
    const campaign = baseWithRoverAt(percent);
    const state = campaign.snapshot();

    expect(warnsOfWornRover(state)).toBe(true);
    expect(attention(campaign)).toContainEqual({
      id: "worn-rover",
      text: "Rover is too worn to go for water ice",
      leadsTo: { kind: "status", line: "worn-rover" },
    });
    expect(formatExpeditionLine(state)).toEqual({
      value: "Rover too worn for water ice",
      explanation: `The Rover's Condition is ${percent}%, and an Expedition for water ice would take more than that, so it wouldn't make it back. It has to be maintained first.`,
    });
  });

  it("doesn't stand while the Rover can still go for water ice, even if it is too worn for a Survey", () => {
    for (const percent of [100, lowestSent(survey) - 1, lowestSent(waterIce)]) {
      const campaign = baseWithRoverAt(percent);
      const state = campaign.snapshot();

      expect(warnsOfWornRover(state)).toBe(false);
      expect(attention(campaign).map(({ id }) => id)).not.toContain(
        "worn-rover",
      );
      expect(formatExpeditionLine(state)).toEqual({ value: "none under way" });
    }
  });

  it("leaves a Broken Rover to the line for what is Broken", () => {
    const campaign = baseWithRoverAt(0);

    expect(warnsOfWornRover(campaign.snapshot())).toBe(false);
    expect(attention(campaign).map(({ id }) => id)).toEqual(["broken"]);
  });

  it("goes once the Rover has been maintained", () => {
    const campaign = worn(
      baseWithRoverAt(lowestSent(waterIce) - 1),
      "rover-1",
      lowestSent(waterIce) - 1,
      5,
    );
    expect(warnsOfWornRover(campaign.snapshot())).toBe(true);

    campaign.advance(24 * 60);

    expect(roverCondition(campaign)).toBe(100);
    expect(warnsOfWornRover(campaign.snapshot())).toBe(false);
    expect(campaign.startExpedition(waterIce.id)).toEqual({ ok: true });
  });
});
