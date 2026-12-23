import { facility } from "../catalogue/community";
import { localShare } from "./fabrication";
import { laboratoryStatus } from "./staffed-projects";
import { isStaffedLab, catalogue, type StructureType } from "../catalogue";
import {
  baysTaken,
  habitatDoseRate,
  habitatUnder,
  shieldingOver,
  waterWallOver,
  type ConstructionSnapshot,
  type DismantlingSnapshot,
  type GroundPosition,
  type Snapshot,
  type StructureSnapshot,
  findStructureType,
} from "../simulation";
import {
  describeStructure,
  designOf,
  formatHours,
  powerRatings,
} from "./describe";
import {
  formatDismantlingStage,
  formatStage,
  formatWaiting,
} from "./work-panel-text";
import {
  formatCharge,
  formatCondition,
  formatKilogramAmount,
  formatMillisieverts,
  formatScience,
  formatShortDuration,
  formatStageProgress,
  listInWords,
  LOW_CONDITION_PERCENT,
} from "./format";
import {
  inSentence,
  researchTaskLabel,
  resourceRefLabel,
  structureLabel,
} from "./labels";
import {
  formatInTheWay,
  formatKeptClearOf,
  radiusName,
} from "./keep-clear-text";
import { formatDepositFor } from "./deposits-text";
import { formatSiteFor } from "./observing-sites-text";
import type { MeterKind, Stat } from "./stat";
import { formatPower } from "./status-panel-power-text";
import {
  formatObservingProgramme,
  formatResearchRate,
} from "./status-panel-research-text";
import {
  formatAntennaFields,
  isHome,
  isToBeDismantled,
  structureNotes,
  structureStatus,
} from "./structure-state";

// What the pop-up shown for a Structure clicked on the map says about it,
// from the latest snapshot. Its lines depend only on the Structure's type,
// and keep their order as it goes from Construction to Commissioning to
// dismantling, so that nothing in the pop-up jumps about as it updates:
// what doesn't apply yet shows as a dash.

/**
 * One line of the pop-up: a label, a figure with an optional note, and how
 * full a bar under it is, if it has one, with what that bar's figure means.
 */
export interface DetailLine {
  readonly label: string;
  readonly stat: Stat;
  readonly fraction?: number;
  /** What the bar's figure means, which sets its colour; neutral progress if not given. */
  readonly meter?: MeterKind;
  readonly warning?: boolean;
  /**
   * Whether its figure is low enough to watch, short of a warning, such as a
   * Condition below the low-Condition figure, as the Base panel marks it.
   */
  readonly low?: boolean;
}

export interface StructureDetails {
  readonly structureId: string;
  readonly structureTypeId: string;
  /** Its name, which for a Structure is its type, such as "Solar array". */
  readonly title: string;
  /** What it does, in a sentence, as the Guide says. */
  readonly description: string;
  readonly lines: readonly DetailLine[];
  /** The Structure once it is commissioned, for its controls; undefined while under Construction or being taken apart. */
  readonly commissioned: StructureSnapshot | undefined;
  /** Whether it is to be dismantled, or is being. */
  readonly toBeDismantled: boolean;
  /**
   * The other Structures on the same spot, to switch the pop-up to: for a
   * Habitat, the Regolith shielding and water wall over it, which hide it
   * from clicks; for those, the Habitat under them.
   */
  readonly switchTo: readonly StructureLink[];
}

/** A Structure to switch the pop-up to. */
export interface StructureLink {
  readonly structureId: string;
  readonly title: string;
}

/** Anything with a Structure's footprint, commissioned, under Construction or being dismantled. */
type Footing = Pick<StructureSnapshot, "id" | "structureTypeId" | "position">;

/**
 * The Structure whose pop-up a click on a Structure opens: the Habitat
 * under Regolith shielding or a water wall, which cover it so that every
 * click on it lands on them, or else the Structure clicked.
 */
export function popUpFor(snapshot: Snapshot, clickedId: string): string {
  const clicked = footingOf(snapshot, clickedId);
  return clicked === undefined
    ? clickedId
    : (habitatUnder(snapshot, clicked)?.id ?? clickedId);
}

function footingOf(
  snapshot: Snapshot,
  structureId: string,
): Footing | undefined {
  return (
    snapshot.structures.find(({ id }) => id === structureId) ??
    snapshot.constructions.find(({ id }) => id === structureId) ??
    snapshot.dismantlings.find(({ id }) => id === structureId)
  );
}

/** What to switch to from a Habitat's pop-up, or from that of something over one. */
function switchesFrom(snapshot: Snapshot, footing: Footing): StructureLink[] {
  const habitat = habitatUnder(snapshot, footing);
  const others =
    habitat !== undefined
      ? [habitat]
      : [shieldingOver(snapshot, footing), waterWallOver(snapshot, footing)];
  return others
    .filter((other) => other !== undefined)
    .map(({ id, structureTypeId }) => ({
      structureId: id,
      title: structureLabel(structureTypeId),
    }));
}

/** What doesn't apply yet, such as the Condition of a Structure under Construction. */
const NOT_YET: Stat = { value: "–" };

/** Where a Structure is in its life, with what the snapshot says of it there. */
type Phase =
  | {
      readonly kind: "construction";
      readonly construction: ConstructionSnapshot;
    }
  | {
      /** Commissioned, and perhaps to be dismantled, until the Robot starts taking it apart. */
      readonly kind: "commissioned";
      readonly structure: StructureSnapshot;
      readonly toBeDismantled: boolean;
    }
  | {
      readonly kind: "dismantling";
      readonly dismantling: DismantlingSnapshot;
    };

function phaseOf(snapshot: Snapshot, structureId: string): Phase | undefined {
  const structure = snapshot.structures.find(({ id }) => id === structureId);
  if (structure !== undefined) {
    return {
      kind: "commissioned",
      structure,
      toBeDismantled: isToBeDismantled(snapshot, structureId),
    };
  }
  const construction = snapshot.constructions.find(
    ({ id }) => id === structureId,
  );
  if (construction !== undefined) return { kind: "construction", construction };
  const dismantling = snapshot.dismantlings.find(
    ({ id }) => id === structureId,
  );
  return dismantling === undefined
    ? undefined
    : { kind: "dismantling", dismantling };
}

/** Where it stands, in whichever phase it is in. */
function footingIn(phase: Phase): Footing {
  switch (phase.kind) {
    case "construction":
      return phase.construction;
    case "commissioned":
      return phase.structure;
    case "dismantling":
      return phase.dismantling;
  }
}

/**
 * What the pop-up says about a Structure, commissioned, under
 * Construction or being dismantled, or undefined once it is gone.
 */
export function structureDetails(
  snapshot: Snapshot,
  structureId: string,
): StructureDetails | undefined {
  const phase = phaseOf(snapshot, structureId);
  if (phase === undefined) return undefined;
  const footing = footingIn(phase);
  const { structureTypeId } = footing;
  const type = findStructureType(structureTypeId);
  if (type === undefined) return undefined;
  const structure = phase.kind === "commissioned" ? phase.structure : undefined;
  const localParts =
    phase.kind === "construction"
      ? phase.construction.localComponents
      : structure?.localComponents;
  return {
    structureId,
    structureTypeId,
    title: structureLabel(structureTypeId),
    description:
      type.id === "field-station" || facility(type.id)
        ? describeStructure(type)
        : type.id === "infirmary"
          ? "Assign one medic in Crew jobs for two beds. Each admission needs one medical kit. Keep 1 kW connected day and night."
          : isStaffedLab(type.id)
            ? `Staff an investigation under Research Tasks. This laboratory draws ${type.power.daylightDrawKilowatts} kW even while idle.`
            : (designOf(type.designId)?.description ?? ""),
    lines: [
      stageLine(phase),
      ...(localParts?.length ||
      (type.solarArray &&
        (snapshot.crew.furnaceBatch || snapshot.crew.availableLocal.length) &&
        phase.kind !== "dismantling")
        ? [
            {
              label: phase.kind === "construction" ? "Allocated" : "Installed",
              stat: {
                value: localShare(type, localParts ?? []),
              },
            },
          ]
        : []),
      stateLine(snapshot, phase),
      conditionLine(snapshot, structure),
      {
        label: "Rated",
        stat: { value: describePowerRatings(type, structure) },
      },
      networkLine(snapshot, structure),
      ...(type.power.storageKilowattHours > 0
        ? [batteryLine(type, structure)]
        : []),
      ...(type.storageTank === undefined ? [] : [tankLine(structure)]),
      ...(type.recipes === undefined
        ? []
        : plantLines(snapshot, type, structure)),
      ...(type.habitat ? habitatLines(snapshot, structureId, structure) : []),
      ...(type.growing === undefined ? [] : [roundLine(type, structure)]),
      ...(structure && type.id === "field-station"
        ? [
            {
              label: "Fieldwork",
              stat: {
                value:
                  structure.powered && structure.conditionPercent > 0
                    ? "Regolith cover · 48 h. Extend from Expeditions → Plan fieldwork with one spare Component."
                    : "Repair the station or restore power.",
              },
            },
          ]
        : []),
      ...(isStaffedLab(type.id)
        ? [
            {
              label: "Investigation",
              stat: {
                value:
                  laboratoryStatus(snapshot, structureId) +
                  " Use an idle laboratory for Lunar university in Crew jobs.",
              },
            },
          ]
        : []),
      ...(type.speedsResearch === undefined
        ? []
        : [speedUpLine(snapshot, structure)]),
      ...(type.observingRounds === undefined
        ? []
        : [surveyLine(type, structure)]),
      ...(type.radioArray === undefined
        ? []
        : radioArrayLines(snapshot, type, structure)),
      ...(type.antennaField === undefined ? [] : [antennaFieldLine(structure)]),
      ...(type.keepClear === undefined
        ? []
        : [clearanceLine(snapshot, type, footing.position, structure)]),
      ...siteLines(snapshot, type, footing.position),
      ...(type.lightRadiusMetres > 0 ? [lightLine(snapshot, structure)] : []),
      ...(type.telescope === true ? telescopeLines(snapshot, structure) : []),
      ...(type.parking === undefined ? [] : [baysLine(snapshot, structure)]),
      ...(type.power.generationKilowatts > 0 ? [dustLine(structure)] : []),
    ],
    commissioned: structure,
    toBeDismantled:
      phase.kind === "dismantling" ||
      (phase.kind === "commissioned" && phase.toBeDismantled),
    switchTo: switchesFrom(snapshot, footing),
  };
}

/** Its stage of Construction or dismantling, and how far that has got. */
function stageLine(phase: Phase): DetailLine {
  const label = "Stage";
  switch (phase.kind) {
    case "construction": {
      const { construction } = phase;
      const value = formatStageProgress(
        formatStage(construction.stage),
        construction.stageProgress,
      );
      return {
        label,
        stat:
          construction.waiting === undefined
            ? { value }
            : { value, note: formatWaiting(construction.waiting) },
        fraction: construction.stageProgress,
        meter: "progress",
      };
    }
    case "commissioned":
      return {
        label,
        stat: {
          value: phase.toBeDismantled ? "to be dismantled" : "commissioned",
        },
      };
    case "dismantling":
      return {
        label,
        stat: {
          value: formatStageProgress(
            formatDismantlingStage(phase.dismantling.stage),
            phase.dismantling.stageProgress,
          ),
        },
        fraction: phase.dismantling.stageProgress,
        meter: "progress",
      };
  }
}

/** What state it is in, in a few words, as the Base panel says it once it is commissioned. */
function stateLine(snapshot: Snapshot, phase: Phase): DetailLine {
  const label = "State";
  switch (phase.kind) {
    case "construction":
      return { label, stat: { value: "under Construction" } };
    case "commissioned":
      return {
        label,
        stat: {
          value: structureStatus(
            phase.structure,
            phase.toBeDismantled,
            snapshot.radioArrays,
          ),
        },
        warning: phase.structure.conditionPercent <= 0,
      };
    case "dismantling":
      return { label, stat: { value: "being dismantled" } };
  }
}

function conditionLine(
  snapshot: Snapshot,
  structure: StructureSnapshot | undefined,
): DetailLine {
  const label = "Condition";
  if (structure === undefined) return { label, stat: NOT_YET, meter: "level" };
  const broken = structure.conditionPercent <= 0;
  const { maintenance, performance } = structureNotes(snapshot, structure);
  const notes = [
    broken ? "Broken" : undefined,
    maintenance,
    performance,
  ].filter((note) => note !== undefined);
  const value = formatCondition(structure.conditionPercent);
  return {
    label,
    stat: notes.length === 0 ? { value } : { value, note: notes.join(", ") },
    fraction: structure.conditionPercent / 100,
    meter: "level",
    warning: broken,
    low: !broken && structure.conditionPercent < LOW_CONDITION_PERCENT,
  };
}

/**
 * What it is rated to generate, store and draw once commissioned, from the
 * data catalogue, as the build menu and the Guide say it, rather than
 * what it is doing now.
 */
function describePowerRatings(
  type: StructureType,
  structure: StructureSnapshot | undefined,
): string {
  if (type.id === "crew-habitat") return "Dormant until tested or occupied";
  // A Plant draws what the recipe it runs needs, while it runs.
  const recipe =
    type.recipes?.find(({ id }) => id === structure?.recipeId) ??
    type.recipes?.[0];
  const ratings = powerRatings(type, recipe);
  return ratings.length === 0 ? "needs no power" : listInWords(ratings);
}

/** What the power network it is on makes and uses. */
function networkLine(
  snapshot: Snapshot,
  structure: StructureSnapshot | undefined,
): DetailLine {
  const label = "Network";
  if (structure === undefined) return { label, stat: NOT_YET };
  const network = snapshot.power.networks.find(({ structureIds }) =>
    structureIds.includes(structure.id),
  );
  if (network === undefined) {
    return { label, stat: { value: "not on a network" } };
  }
  return { label, stat: formatPower({ networks: [network] }) };
}

/** How much a battery bank holds, out of what its Condition lets it store. */
function batteryLine(
  type: StructureType,
  structure: StructureSnapshot | undefined,
): DetailLine {
  const label = "Battery";
  if (structure === undefined) return { label, stat: NOT_YET, meter: "level" };
  const capacity = type.power.storageKilowattHours * structure.performance;
  return {
    label,
    stat: { value: formatCharge(structure.storedKilowattHours, capacity) },
    fraction: capacity > 0 ? structure.storedKilowattHours / capacity : 0,
    meter: "level",
  };
}

/** How much of the stock a storage tank holds, and whether it is losing it. */
function tankLine(structure: StructureSnapshot | undefined): DetailLine {
  const label = "Tank";
  const tank = structure?.tank;
  if (tank === undefined) return { label, stat: NOT_YET, meter: "level" };
  const value = `${formatKilogramAmount(tank.heldKilograms)} of ${tank.addsKilograms} kg of ${inSentence(resourceRefLabel(tank.resource))}`;
  return {
    label,
    stat: tank.losing
      ? { value, note: "no power, so losing what it holds" }
      : { value },
    fraction: Math.min(tank.heldKilograms / tank.addsKilograms, 1),
    meter: "level",
  };
}

/** A Plant's recipe and what it makes and uses an hour. */
function plantLines(
  snapshot: Snapshot,
  type: StructureType,
  structure: StructureSnapshot | undefined,
): DetailLine[] {
  if (structure === undefined) {
    return [
      { label: "Recipe", stat: NOT_YET },
      { label: "Output", stat: NOT_YET },
    ];
  }
  const recipe = type.recipes?.find(
    ({ id }) =>
      id ===
      (structure.plant?.workshop
        ? (structure.plant.batch?.recipeId ?? structure.recipeId)
        : structure.recipeId),
  );
  return [
    { label: "Recipe", stat: { value: recipe?.label ?? "–" } },
    {
      label: "Output",
      stat: {
        value:
          structureNotes(snapshot, structure).plantRates ??
          "nothing while it stands idle",
      },
    },
  ];
}

/** Who lives in a Habitat, what shields it, and the Radiation Dose rate inside. */
function habitatLines(
  snapshot: Snapshot,
  structureId: string,
  structure: StructureSnapshot | undefined,
): DetailLine[] {
  const shielding =
    structure?.buried === true
      ? [
          "buried under the Regolith",
          ...(structure.waterWalled ? ["a vault cistern"] : []),
        ]
      : [
          ...(structure?.shielded === true ? ["Regolith shielding"] : []),
          ...(structure?.waterWalled === true ? ["a water wall"] : []),
        ];
  const event = snapshot.solarParticleEvent;
  const multiplier =
    event?.state === "under-way" ? event.doseRateMultiplier : 1;
  const rate = habitatDoseRate(
    {
      shielded: structure?.shielded === true,
      waterWalled: structure?.waterWalled === true,
      buried: structure?.buried === true,
    },
    multiplier,
  );
  const value = `${formatMillisieverts(rate)} mSv a day`;
  const warning = moveWarning(snapshot, structureId, rate, multiplier);
  return [
    {
      label: "Residents",
      stat: {
        value: isHome(snapshot, structureId)
          ? "the Mission Director"
          : "nobody",
      },
    },
    {
      label: "Shielding",
      stat: {
        value: shielding.length === 0 ? "none" : listInWords(shielding),
      },
    },
    {
      label: "Dose rate",
      stat: withNotes(value, [
        ...(multiplier === 1
          ? []
          : [`${multiplier}× during the Solar Particle Event`]),
        ...(warning === undefined ? [] : [warning]),
      ]),
    },
  ];
}

/** A value with any notes it has, joined up. */
function withNotes(
  value: string,
  notes: readonly string[],
): DetailLine["stat"] {
  return notes.length === 0 ? { value } : { value, note: notes.join("; ") };
}

/**
 * Warns that moving to a Habitat would raise the Mission Director's dose rate
 * from what it is where they live now, and how soon the limit would then come;
 * undefined if they live in it, aboard the Lander, or it wouldn't raise it.
 */
function moveWarning(
  snapshot: Snapshot,
  structureId: string,
  rateThere: number,
  multiplier: number,
): string | undefined {
  const { missionDirector } = snapshot;
  if (missionDirector.residence === "lander") return undefined;
  if (isHome(snapshot, structureId)) return undefined;
  const home = snapshot.structures.find(
    (structure) => structure.id === missionDirector.habitatId,
  );
  if (home === undefined) return undefined;
  const rateHome = habitatDoseRate(home, multiplier);
  if (rateThere <= rateHome) return undefined;
  const left =
    catalogue.radiation.doseLimitMillisieverts -
    snapshot.radiationDoseMillisieverts;
  const minutes = (Math.max(left, 0) / rateThere) * 24 * 60;
  return `moving here raises it from ${formatMillisieverts(rateHome)}, and the limit would come in ${formatShortDuration(Math.round(minutes))}`;
}

/** Whether its light is on, or off to save power, as the Base panel says it. */
function lightLine(
  snapshot: Snapshot,
  structure: StructureSnapshot | undefined,
): DetailLine {
  const label = "Light";
  if (structure === undefined) return { label, stat: NOT_YET };
  return {
    label,
    stat: { value: structureNotes(snapshot, structure).light ?? "off" },
  };
}

/** How far a Greenhouse's round has got, and what it pays. */
function roundLine(
  type: StructureType,
  structure: StructureSnapshot | undefined,
): DetailLine {
  const label = "Round";
  if (structure === undefined || type.growing === undefined) {
    return { label, stat: NOT_YET };
  }
  const { science } = type.growing;
  const lengthHours = structure.harvest
    ? catalogue.food.cropDays * 24
    : type.growing.lengthHours;
  const fraction = Math.min(structure.growingMinutes / (lengthHours * 60), 1);
  return {
    label,
    stat: {
      value: `${Math.floor(fraction * 100)}% of ${formatHours(lengthHours)}`,
      note: structure.harvest
        ? `yields ${structure.harvest.kilograms} kg food only. A shortage of water or power loses it.`
        : `pays ${formatScience(science)}; a shortage of water or power loses it`,
    },
    fraction,
    meter: "progress",
  };
}

/** How far an infrared telescope's round of its survey has got, and what it pays. */
function surveyLine(
  type: StructureType,
  structure: StructureSnapshot | undefined,
): DetailLine {
  const label = "Round";
  if (structure === undefined || type.observingRounds === undefined) {
    return { label, stat: NOT_YET };
  }
  const { lengthHours, science, label: survey } = type.observingRounds;
  const fraction = Math.min(structure.observedMinutes / (lengthHours * 60), 1);
  return {
    label,
    stat: {
      value: `${Math.floor(fraction * 100)}% of ${formatHours(lengthHours)} of Night`,
      note: `${survey}, pays ${formatScience(science)}; a shortage of propellant or power, or a light within its dark radius, loses it`,
    },
    fraction,
    meter: "progress",
  };
}

/**
 * How far a radio telescope array's round of its survey has got and what it pays,
 * and how many antenna fields it has and what it earns with them.
 */
function radioArrayLines(
  snapshot: Snapshot,
  type: StructureType,
  structure: StructureSnapshot | undefined,
): DetailLine[] {
  const array = snapshot.radioArrays.find(
    ({ structureId }) => structureId === structure?.id,
  );
  if (
    structure === undefined ||
    type.radioArray === undefined ||
    array === undefined
  ) {
    return [
      { label: "Round", stat: NOT_YET },
      { label: "Antenna fields", stat: NOT_YET },
    ];
  }
  const { lengthHours, science, label: survey } = type.radioArray;
  const kept = formatKeptClearOf(type.id, "none") ?? "something too near";
  return [
    {
      label: "Round",
      stat: {
        value:
          array.antennaFields === 1 || array.minutesLeft === undefined
            ? `${Math.floor(array.progress * 100)}% of ${formatHours(lengthHours)} with one antenna field`
            : `${Math.floor(array.progress * 100)}%, ${formatShortDuration(array.minutesLeft)} left at its rate`,
        note: `${survey}, pays ${formatScience(science)}; a shortage of power, or ${kept}, loses it`,
      },
      fraction: array.progress,
      meter: "progress",
    },
    { label: "Antenna fields", stat: { value: formatAntennaFields(array) } },
  ];
}

/**
 * Whether an antenna field adds its work to the radio telescope array it joins,
 * or why not.
 */
function antennaFieldLine(
  structure: StructureSnapshot | undefined,
): DetailLine {
  const label = "Array";
  if (structure === undefined) return { label, stat: NOT_YET };
  const joins = "its radio telescope array";
  const why =
    structure.conditionPercent <= 0
      ? "Broken"
      : structure.powered
        ? undefined
        : "no power";
  return {
    label,
    stat: {
      value:
        why === undefined
          ? `adds a field's work to ${joins}`
          : `adds nothing to ${joins}: ${why}`,
    },
    warning: why !== undefined,
  };
}

/**
 * What stops a Structure that is kept clear of something working where it stands,
 * for example "1 lit Structure within its dark radius of 80 m: light mast".
 */
function clearanceLine(
  snapshot: Snapshot,
  type: StructureType,
  position: GroundPosition,
  structure: StructureSnapshot | undefined,
): DetailLine {
  const rule = type.keepClear;
  const label =
    rule === undefined ? "Clearance" : capitalised(radiusName(rule));
  return {
    label,
    stat: {
      value:
        formatInTheWay(type.id, position, snapshot.structures, structure?.id) ??
        "",
    },
  };
}

/**
 * Whether it stands on an observing site that speeds its rounds, for a telescope
 * one suits, or on a Deposit where it makes more, for an extraction plant.
 */
function siteLines(
  snapshot: Snapshot,
  type: StructureType,
  position: GroundPosition,
): DetailLine[] {
  const value =
    formatSiteFor(type.id, position, snapshot.observingSites) ??
    formatDepositFor(type.id, position, snapshot.deposits);
  return value === undefined ? [] : [{ label: "Site", stat: { value } }];
}

function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** What an automated experiments lab is doing for the Research Task running. */
function speedUpLine(
  snapshot: Snapshot,
  structure: StructureSnapshot | undefined,
): DetailLine {
  const label = "Research";
  const running = snapshot.researchTask;
  if (structure === undefined) return { label, stat: NOT_YET };
  if (running === undefined) {
    return { label, stat: { value: "no Research Task running" } };
  }
  return {
    label,
    stat: {
      value: researchTaskLabel(running.researchTaskId),
      note: `${structure.plant?.running === true ? "speeding it up" : "not speeding it up"}; running at ${formatResearchRate(running.rate)}, ${formatShortDuration(running.minutesLeftAtRate)} left`,
    },
  };
}

/**
 * Whether a telescope is observing, or why not, as the Base panel says
 * it, and how the observing programme the base's telescopes share is
 * going, as the status panel says it.
 */
function telescopeLines(
  snapshot: Snapshot,
  structure: StructureSnapshot | undefined,
): DetailLine[] {
  const programme = formatObservingProgramme(snapshot.observingProgramme);
  const programmeLine: DetailLine =
    structure === undefined || programme === undefined
      ? { label: "Programme", stat: NOT_YET }
      : {
          label: "Programme",
          stat: programme,
          fraction: snapshot.observingProgramme.progress,
          meter: "progress",
        };
  if (structure === undefined) {
    return [{ label: "Observing", stat: NOT_YET }, programmeLine];
  }
  const notes = structureNotes(snapshot, structure);
  return [
    {
      label: "Observing",
      stat: {
        value:
          notes.observing ??
          notes.light ??
          (snapshot.lunation.part === "daylight"
            ? "waits for Night"
            : "not observing"),
      },
    },
    programmeLine,
  ];
}

/** How many of a parking area's bays have a Machine or the Rover in them. */
function baysLine(
  snapshot: Snapshot,
  structure: StructureSnapshot | undefined,
): DetailLine {
  const label = "Bays";
  if (structure === undefined) return { label, stat: NOT_YET, meter: "limit" };
  const { taken, bays } = baysTaken(structure, [
    ...snapshot.machines.map(({ position }) => position),
    ...snapshot.rovers.map(({ position }) => position),
  ]);
  return {
    label,
    stat: { value: `${taken} of ${bays} taken` },
    fraction: bays === 0 ? 0 : taken / bays,
    meter: "limit",
  };
}

/** How thickly Dust coats a solar array, cutting what it generates. */
function dustLine(structure: StructureSnapshot | undefined): DetailLine {
  const label = "Dust coating";
  if (structure === undefined) return { label, stat: NOT_YET, meter: "limit" };
  return {
    label,
    stat: { value: `${Math.round(structure.dustCoatingPercent)}%` },
    fraction: structure.dustCoatingPercent / 100,
    meter: "limit",
  };
}
