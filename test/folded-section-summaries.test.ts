import { describe, expect, it } from "vitest";
import { readClock } from "../src/simulation";
import { formatExpeditionLine } from "../src/ui/status-panel-expedition-text";
import type {
  ExpeditionSnapshot,
  ObservingProgrammeSnapshot,
  LanderSnapshot,
  PowerNetworkSnapshot,
} from "../src/simulation";
import { summariseBulkResources } from "../src/ui/status-panel-bulk-text";
import { summariseMilestones } from "../src/ui/status-panel-milestone-text";
import { summarisePower } from "../src/ui/status-panel-power-text";
import { summariseResearch } from "../src/ui/status-panel-research-text";
import {
  summariseMissionDirector,
  summariseStock,
  summariseTravel,
} from "../src/ui/status-panel-text";
import { toGameMinutes } from "./scenario";

/** A power network as the status panel reads it, with nothing in it unless given. */
function network(
  figures: Partial<PowerNetworkSnapshot> = {},
): PowerNetworkSnapshot {
  return {
    structureIds: [],
    generationKilowatts: 0,
    consumptionKilowatts: 0,
    storedKilowattHours: 0,
    storageCapacityKilowattHours: 0,
    powered: true,
    ...figures,
  };
}

describe("a folded Power section", () => {
  it("shows the power to spare across the base and how full its battery banks are", () => {
    expect(
      summarisePower({
        networks: [
          network({
            generationKilowatts: 10,
            consumptionKilowatts: 0.3,
            storedKilowattHours: 42,
            storageCapacityKilowattHours: 60,
          }),
          network({
            generationKilowatts: 2,
            consumptionKilowatts: 0.5,
            storedKilowattHours: 15,
            storageCapacityKilowattHours: 15,
          }),
        ],
      }),
    ).toBe("+11.2 kW · 76%");
  });

  it("shows power falling short, without battery banks to fill", () => {
    expect(
      summarisePower({ networks: [network({ consumptionKilowatts: 0.3 })] }),
    ).toBe("−0.3 kW");
  });
});

describe("a folded Mission Director section", () => {
  const oxygen = {
    stockId: "oxygen",
    kilograms: 24.9,
    limitKilograms: 100,
    inUse: true,
  };
  const water = {
    stockId: "water",
    kilograms: 20,
    limitKilograms: 400,
    inUse: true,
  };
  const inHabitat = {
    residence: "habitat",
    habitatId: "s1",
    movedInAtMinute: 0,
  } as const;

  it("shows how long the oxygen and water last, to the Earth Day", () => {
    expect(
      summariseMissionDirector(
        inHabitat,
        [oxygen, water],
        [
          {
            stockId: "oxygen",
            kilogramsPerEarthDay: -0.84,
            minutesUntilEmpty: toGameMinutes({ earthDays: 29, hours: 15 }),
            holdingFull: false,
            minutesUntilReserve: undefined,
          },
          {
            stockId: "water",
            kilogramsPerEarthDay: -3.5,
            minutesUntilEmpty: toGameMinutes({ earthDays: 5, hours: 17 }),
            holdingFull: false,
            minutesUntilReserve: undefined,
          },
        ],
      ),
    ).toBe("O₂ 29d · H₂O 5d");
  });

  it("shows a stock that the base's Plants keep rising, and one that ran out", () => {
    expect(
      summariseMissionDirector(
        inHabitat,
        [oxygen, { ...water, kilograms: 0 }],
        [
          {
            stockId: "oxygen",
            kilogramsPerEarthDay: 2.8,
            minutesUntilEmpty: undefined,
            holdingFull: false,
            minutesUntilReserve: undefined,
          },
          {
            stockId: "water",
            kilogramsPerEarthDay: 0,
            minutesUntilEmpty: 0,
            holdingFull: false,
            minutesUntilReserve: undefined,
          },
        ],
      ),
    ).toBe("O₂ rising · H₂O ran out");
  });

  it("shows hours left once a stock has less than an Earth Day", () => {
    expect(
      summariseMissionDirector(
        inHabitat,
        [oxygen],
        [
          {
            stockId: "oxygen",
            kilogramsPerEarthDay: -0.84,
            minutesUntilEmpty: toGameMinutes({ hours: 22, minutes: 10 }),
            holdingFull: false,
            minutesUntilReserve: undefined,
          },
        ],
      ),
    ).toBe("O₂ 23h");
  });

  it("says they are aboard the Lander, where nothing is used", () => {
    expect(
      summariseMissionDirector({ residence: "lander" }, [oxygen, water], []),
    ).toBe("aboard the Lander");
  });
});

describe("a folded Stock section", () => {
  it("shows how many spare Components there are and how long they last", () => {
    expect(
      summariseStock({
        inStock: 6,
        forPendingRepairs: 0,
        perEarthDay: 0.6,
        madePerEarthDay: 0,
        countedOn: 6,
        minutesUntilEmpty: toGameMinutes({ earthDays: 9, hours: 4 }),
      }),
    ).toBe("6 spares, last 9d");
  });

  it("leaves out how long spares last while nothing wears down, and says when they are too few", () => {
    const spares = {
      inStock: 1,
      forPendingRepairs: 0,
      perEarthDay: 0,
      madePerEarthDay: 0,
      countedOn: 1,
      minutesUntilEmpty: undefined,
    };
    expect(summariseStock(spares)).toBe("1 spare");
    expect(
      summariseStock({
        ...spares,
        forPendingRepairs: 2,
        minutesUntilEmpty: 0,
      }),
    ).toBe("1 spare, too few");
  });
});

describe("a folded Bulk resources section", () => {
  const stock = (resourceId: string, kilograms: number) => ({
    resourceId,
    kilograms,
  });
  const falling = (resourceId: string, earthDays: number) => ({
    resourceId,
    kilogramsPerHour: -1,
    minutesUntilEmpty: toGameMinutes({ earthDays }),
    holdingFull: false,
  });

  it("shows what will run out soonest, then the first other in stock", () => {
    expect(
      summariseBulkResources(
        [
          stock("regolith", 1250.7),
          stock("metals", 30),
          stock("silicon", 10),
          stock("wafers", 5),
        ],
        [falling("metals", 9), falling("silicon", 2), falling("regolith", 20)],
      ),
    ).toBe("Silicon 2d · Regolith 1250 kg");
  });

  it("shows the first in stock while none is falling", () => {
    expect(
      summariseBulkResources(
        [stock("regolith", 0), stock("metals", 30), stock("silicon", 10)],
        [
          {
            resourceId: "metals",
            kilogramsPerHour: 1,
            minutesUntilEmpty: undefined,
            holdingFull: false,
          },
        ],
      ),
    ).toBe("Metals 30 kg");
  });

  it("shows only what is falling when nothing else is in stock", () => {
    expect(
      summariseBulkResources([stock("silicon", 2)], [falling("silicon", 1)]),
    ).toBe("Silicon 1d");
  });

  it("says when there is none in stock, even with something still falling on paper", () => {
    expect(
      summariseBulkResources([stock("silicon", 0)], [falling("silicon", 0)]),
    ).toBe("none in stock");
  });
});

describe("a folded Lander & Expeditions section", () => {
  const now = toGameMinutes({ earthDays: 40 });
  const away = (
    state: LanderSnapshot["state"],
    left: number,
  ): LanderSnapshot => ({
    state,
    position: { x: 0, y: 0 },
    landingPadId: "s4",
    legStartedAtMinute: now - 60,
    legEndsAtMinute: now + left,
    cargo: [],
  });
  const landed: LanderSnapshot = {
    ...away("landed-free", 0),
    legStartedAtMinute: undefined,
    legEndsAtMinute: undefined,
  };

  it("shows where the Lander is and when it next arrives or leaves", () => {
    const twoDays = toGameMinutes({ earthDays: 2, hours: 3 });
    expect(summariseTravel(landed, [], now)).toBe("landed");
    expect(summariseTravel(away("travelling-to-earth", twoDays), [], now)).toBe(
      "at Earth in 2d",
    );
    expect(summariseTravel(away("turnaround", twoDays), [], now)).toBe(
      "leaves Earth in 2d",
    );
    expect(summariseTravel(away("travelling-to-moon", twoDays), [], now)).toBe(
      "lands in 2d",
    );
  });

  it("adds the Rover on an Expedition, and when it is back", () => {
    const expedition: ExpeditionSnapshot = {
      robotId: "r1",
      roverId: "v1",
      stage: "away",
      exitPoint: undefined,
      returnSpot: undefined,
      returnsAtMinute: now + toGameMinutes({ hours: 5 }),
      awayMinutes: toGameMinutes({ hours: 72 }),
      typeId: "water-ice",
      label: "Water ice",
      reward: { kind: "bulk-resource", resourceId: "water-ice", kilograms: 0 },
    };
    expect(summariseTravel(landed, [expedition], now)).toBe(
      "landed · Rover back in 5h",
    );
    expect(
      summariseTravel(
        landed,
        [{ ...expedition, stage: "driving-out", returnsAtMinute: undefined }],
        now,
      ),
    ).toBe("landed · Rover on Expedition");
  });

  it("counts the Rovers out once more than one is, and says when the next is back", () => {
    const expedition: ExpeditionSnapshot = {
      robotId: "r1",
      roverId: "v1",
      stage: "away",
      exitPoint: undefined,
      returnsAtMinute: now + toGameMinutes({ hours: 30 }),
      returnSpot: undefined,
      awayMinutes: toGameMinutes({ hours: 72 }),
      typeId: "water-ice",
      label: "Water ice",
      reward: { kind: "bulk-resource", resourceId: "water-ice", kilograms: 0 },
    };
    const boarding: ExpeditionSnapshot = {
      ...expedition,
      robotId: "r2",
      roverId: "v2",
      stage: "boarding",
      returnsAtMinute: undefined,
    };

    expect(
      formatExpeditionLine({
        clock: readClock(now),
        rovers: [],
        expeditions: [boarding, expedition],
        expeditionForecasts: [],
      }).value,
    ).toBe("2 under way, next back in 1d 6h");
    expect(summariseTravel(landed, [boarding, expedition], now)).toBe(
      "landed · 2 Rovers out, next back in 1d",
    );
    expect(
      summariseTravel(
        landed,
        [boarding, { ...boarding, robotId: "r3", roverId: "v3" }],
        now,
      ),
    ).toBe("landed · 2 Rovers out");
  });
});

describe("a folded Research section", () => {
  /** The observing programme of a base with no telescope, unless given. */
  const programme = (
    figures: Partial<ObservingProgrammeSnapshot> = {},
  ): ObservingProgrammeSnapshot => ({
    progress: 0,
    telescopes: 0,
    observing: 0,
    minutesLeft: undefined,
    stoppedFor: undefined,
    ...figures,
  });
  const seismic = {
    researchTaskId: "seismic-monitoring",
    progress: 0.456,
    minutesLeft: toGameMinutes({ earthDays: 2 }),
    rate: 1,
    minutesLeftAtRate: toGameMinutes({ earthDays: 2 }),
  };

  it("shows the Research Task running and how far it has got", () => {
    expect(summariseResearch(seismic, programme())).toBe(
      "Seismic monitoring · 45%",
    );
    expect(summariseResearch(undefined, programme())).toBe("none running");
  });

  it("shows how far the observing programme's round has got once the base has a telescope, with or without a Research Task running", () => {
    const observing = programme({
      progress: 0.208,
      telescopes: 1,
      observing: 1,
      minutesLeft: 2280,
    });

    expect(summariseResearch(seismic, observing)).toBe(
      "Seismic monitoring · 45%, Night-sky survey · 20%",
    );
    expect(summariseResearch(undefined, observing)).toBe(
      "none running, Night-sky survey · 20%",
    );
  });
});

describe("a folded Milestones section", () => {
  it("shows the Milestone to aim for now", () => {
    expect(summariseMilestones({ currentId: "moved-in" })).toBe(
      "Habitat commissioned, Mission Director moved in",
    );
    expect(summariseMilestones({ currentId: undefined })).toBe(
      "every Milestone reached",
    );
  });
});
