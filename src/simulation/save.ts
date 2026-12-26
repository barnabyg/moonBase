import { validDrivers } from "./mass-driver";
import { validRefuelling } from "./orbital-refuelling";
import { validOutposts } from "./outposts";
import { commissioned } from "./commissioning";
import { validPresence } from "./presence";
import { validUndertakings } from "./undertakings";
import { qualified, validUniversity } from "./university";
import { assembly } from "../catalogue/resources";
import { needsStation, nearbyStations } from "./field-station";
import { facility } from "../catalogue/community";
import { validProduction } from "./fabrication";
import { validWellbeing } from "./wellbeing";
import { validCommunity } from "./community-milestones";
import { validSupplyHistory } from "./sustainability";
import { MINUTES_PER_EARTH_DAY } from "./clock";
import { arrivalMinutes, requiredResidents } from "./arrival-milestones";
import { validReservations } from "./crew-jobs";
import { survival } from "./crew-supplies";
import { candidate, transitMinutes } from "./crew";
import type { Specialism } from "../catalogue/crew";
import { BERTHS, sealedVault } from "./vault-state";
import {
  projectComplete,
  isStaffedLab,
  catalogue,
  type ResourceRef,
} from "../catalogue";
import type { CampaignEnd, CampaignState } from "./campaign";
import type {
  ConstructionStage,
  MachineStage,
  StructureState,
} from "./construction";
import type { DismantlingStage } from "./dismantling";
import type { DeathCause } from "./events";
import {
  canProcessLoad,
  expeditionTypeOf,
  type ExpeditionStage,
} from "./expeditions";
import type { LanderLeg } from "./lander";
import type { MachineActivity } from "./machines";
import type { MissionDirectorResidence } from "./mission-director";
import type { PlantStop } from "./plants";
import { MAX_SEED } from "./random";
import type { RobotActivity, WalkingDestination } from "./robot";
import type { RoverActivity } from "./rovers";
import {
  isRecord,
  isWholeNumber,
  migrations,
  type Migration,
} from "./save-migrations";
import type {
  MachineWorkOrderKind,
  RoverWorkOrderKind,
  StructureWorkOrderKind,
  WorkOrder,
  WorkOrderKind,
} from "./work-orders";
import { findStructureType } from "./construction";

/** What every save document says it is, to tell it from any other JSON. */
const SAVE_FORMAT = "moonbase-save";

export type LoadRefusal =
  /** It isn't JSON, or isn't a Moon Base save document. */
  | "not-a-save"
  /** It comes from a newer save format version than this game can load. */
  | "newer-version"
  /** It is a save document, but something in it is missing or wrong. */
  | "damaged";

export type ReadResult =
  | { readonly ok: true; readonly state: CampaignState }
  | {
      readonly ok: false;
      readonly reason: LoadRefusal;
      /** The reason in words the player can read. */
      readonly message: string;
    };

/**
 * Writes the Campaign state as the text of a save document: JSON with the
 * format, its version, the random generator state and the rest of the
 * simulation state. Anything undefined is written as null, so that every
 * field is there to see.
 */
export function writeSaveDocument(state: CampaignState): string {
  const { random, ...rest } = state;
  const history = state.crew?.presence;
  return JSON.stringify(
    {
      format: SAVE_FORMAT,
      version: migrations.length + 1,
      random,
      state: rest,
    },
    (_key, value: unknown) => {
      // A full history repeats these fifteen field names tens of thousands of times.
      // Keep all numeric precision while staying under the desktop file limit.
      if (history && value === history.balances)
        return history.balances.map((b) => [
          b.minutes,
          b.food,
          b.water,
          b.oxygen,
          b.medical,
          b.spares,
          b.made,
          b.used,
          b.change.food,
          b.change.water,
          b.change.oxygen,
          b.change.medical,
          b.change.spares,
          b.change.made,
          b.change.used,
        ]);
      return value === undefined ? null : value;
    },
    history ? undefined : 2,
  );
}

/**
 * Reads the text of a save document back into a Campaign state, first
 * bringing an older format version up to date through the chain of
 * migrations. Anything that isn't a save document of a version it can load,
 * with every field present and valid, is refused with the reason; the one
 * thing that may be missing is a count in the base's stock (see
 * `componentStock`).
 */
export function readSaveDocument(
  text: string,
  chain: readonly Migration[] = migrations,
): ReadResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return notASave;
  }
  if (!isRecord(parsed) || parsed["format"] !== SAVE_FORMAT) return notASave;
  const version = parsed["version"];
  if (!isWholeNumber(version) || version < 1) {
    return damaged("its version isn't a whole number from 1 up");
  }
  const currentVersion = chain.length + 1;
  if (version > currentVersion) {
    return {
      ok: false,
      reason: "newer-version",
      message: `It was saved by a newer version of Moon Base, in save format version ${version}. This version can load up to version ${currentVersion}.`,
    };
  }
  let document: Record<string, unknown> = parsed;
  for (const [index, migration] of chain.entries()) {
    const from = index + 1;
    if (from < version) continue;
    try {
      document = { ...migration(document), version: from + 1 };
    } catch {
      return damaged(
        `it couldn't be brought up to date from format version ${from}`,
      );
    }
  }
  try {
    const { random, state } = saveDocument(document, "");
    const campaign = { random, ...state };
    if (!validDrivers(campaign))
      return damaged("invalid Mass driver commitment");
    if (!validOutposts(campaign)) return damaged("invalid Outpost deliveries");
    if (!validRefuelling(campaign))
      return damaged("invalid orbital refuelling schedule");
    // Only Workshops produce recorded spares. Salvage and imports never enter this history.
    const history = campaign.spareComponentSufficiency;
    if (
      !campaign.furnaceBatch &&
      (history.current.made > 0 || history.records.some((r) => r.made > 0))
    )
      campaign.furnaceBatch = true;
    for (const cargo of [
      campaign.bulkResources,
      campaign.lander.exports,
      campaign.exportsToLoad,
    ]) {
      if (
        cargo.some(
          (line) =>
            line.resourceId === assembly.resourceId &&
            line.kilograms % assembly.kilograms !== 0,
        )
      )
        return damaged("incomplete spacecraft assembly");
    }
    const works = campaign.undertakings?.find((p) => p.kind === "works");
    const units = (cargo: typeof campaign.lander.exports) =>
      cargo.reduce(
        (n, line) =>
          line.resourceId === assembly.resourceId
            ? n + line.kilograms / assembly.kilograms
            : n,
        0,
      );
    const stock = units(campaign.bulkResources),
      loading = units(campaign.exportsToLoad);
    const total =
      stock +
      units(campaign.lander.exports) +
      (campaign.exportLoading?.collected ? loading : 0) +
      (works?.results ?? 0);
    const panels =
      campaign.production?.find((p) => p.componentId === "solar-panel")
        ?.discarded ?? 0;
    if (
      (!campaign.exportLoading?.collected && loading > stock) ||
      (total > 0 && (!works || !commissioned(works))) ||
      total !== (works?.fabricated ?? 0) ||
      total > panels
    )
      return damaged("inconsistent spacecraft fabrication");
    if (!validUndertakings(campaign) || !validProduction(campaign))
      return damaged("inconsistent local Component production");
    if (!validUniversity(campaign) || !validReservations(campaign))
      return damaged(
        "invalid Crew reservation, qualification or workplace capacity",
      );
    return { ok: true, state: campaign };
  } catch (error) {
    if (error instanceof DamagedSave) return damaged(error.message);
    throw error;
  }
}

const notASave: ReadResult = {
  ok: false,
  reason: "not-a-save",
  message: "It isn't a Moon Base save file.",
};

function damaged(problem: string): ReadResult {
  return {
    ok: false,
    reason: "damaged",
    message: `The save file is damaged: ${problem}.`,
  };
}

// What follows checks a parsed save document against the current format,
// field by field, and rebuilds it as a Campaign state. Each decoder takes the
// value and its path in the document, for the reason it gives if refused.

class DamagedSave extends Error {}

type Decoder<T> = (value: unknown, path: string) => T;

function refuse(path: string, problem: string): DamagedSave {
  return new DamagedSave(`${path} ${problem}`);
}

function at(path: string, key: string | number): string {
  return path === "" ? String(key) : `${path}.${key}`;
}

const finiteNumber: Decoder<number> = (value, path) => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw refuse(path, "isn't a number");
  }
  return value;
};

/** A number from 0 up, not necessarily whole, such as working time done at less than full speed. */
const amount: Decoder<number> = (value, path) => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw refuse(path, "isn't a number from 0 up");
  }
  return value;
};

const wholeNumber: Decoder<number> = (value, path) => {
  if (!isWholeNumber(value) || value < 0) {
    throw refuse(path, "isn't a whole number from 0 up");
  }
  return value;
};

/**
 * A word of the random generator's state: 32 bits, which the generator keeps
 * as a signed or an unsigned number.
 */
const randomWord: Decoder<number> = (value, path) => {
  if (!isWholeNumber(value) || value < -(2 ** 31) || value > MAX_SEED) {
    throw refuse(path, "isn't a 32-bit whole number");
  }
  return value;
};

const boolean: Decoder<boolean> = (value, path) => {
  if (typeof value !== "boolean") throw refuse(path, "isn't true or false");
  return value;
};

const text: Decoder<string> = (value, path) => {
  if (typeof value !== "string") throw refuse(path, "isn't text");
  return value;
};

/** One of the given words; a record of them all, so the compiler checks none is left out. */
function oneOf<T extends string>(options: Record<T, true>): Decoder<T> {
  const words = Object.keys(options);
  return (value, path) => {
    if (typeof value !== "string" || !words.includes(value)) {
      throw refuse(path, `isn't one of ${quoted(words)}`);
    }
    return value as T;
  };
}

function quoted(words: readonly string[]): string {
  return words.map((word) => `"${word}"`).join(", ");
}

function exactly<T extends string>(word: T): Decoder<T> {
  return oneOf({ [word]: true } as Record<T, true>);
}

/** The id of something in the data catalogue. */
function catalogueId(
  entries: readonly { readonly id: string }[],
  kind: string,
): Decoder<string> {
  return (value, path) => {
    if (!entries.some((entry) => entry.id === value)) {
      throw refuse(path, `isn't a ${kind} in the data catalogue`);
    }
    return value as string;
  };
}

/** Undefined in the Campaign state, which is written as null. */
function optional<T>(decoder: Decoder<T>): Decoder<T | undefined> {
  return (value, path) =>
    value === null || value === undefined ? undefined : decoder(value, path);
}

function list<T>(decoder: Decoder<T>): Decoder<T[]> {
  return (value, path) => {
    if (!Array.isArray(value)) throw refuse(path, "isn't a list");
    return value.map((item, index) => decoder(item, at(path, index)));
  };
}

/** What a decoder, or any of a union of decoders, gives. */
type Decodes<D> = D extends Decoder<infer T> ? T : never;

type Fields = Record<string, Decoder<unknown>>;
type Decoded<F extends Fields> = { -readonly [K in keyof F]: Decodes<F[K]> };

/**
 * An object with exactly these fields. It keeps the fields in the order the
 * document gives them, so that saving a loaded Campaign again writes the
 * same text.
 */
function object<F extends Fields>(fields: F): Decoder<Decoded<F>> {
  return (value, path) => {
    if (!isRecord(value)) throw refuse(path, "isn't an object");
    const result: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) {
      const decoder = Object.hasOwn(fields, key) ? fields[key] : undefined;
      if (decoder === undefined) {
        throw refuse(at(path, key), "isn't part of the save format");
      }
      result[key] = decoder(child, at(path, key));
    }
    for (const [key, decoder] of Object.entries(fields)) {
      if (!Object.hasOwn(value, key)) decoder(undefined, at(path, key));
    }
    return result as Decoded<F>;
  };
}

/** One of two kinds of object, told apart by whether they have a field. */
function byField<A, B>(
  key: string,
  withField: Decoder<A>,
  withoutField: Decoder<B>,
): Decoder<A | B> {
  return (value, path) =>
    isRecord(value) && Object.hasOwn(value, key)
      ? withField(value, path)
      : withoutField(value, path);
}

/** One of several kinds of object, told apart by the word in one field. */
function tagged<C extends Record<string, Decoder<unknown>>>(
  key: string,
  cases: C,
): Decoder<Decodes<C[keyof C]>> {
  const words = Object.keys(cases);
  return (value, path) => {
    if (!isRecord(value)) throw refuse(path, "isn't an object");
    const word = value[key];
    const decoder =
      typeof word === "string" && Object.hasOwn(cases, word)
        ? cases[word]
        : undefined;
    if (decoder === undefined) {
      throw refuse(at(path, key), `isn't one of ${quoted(words)}`);
    }
    return decoder(value, path) as Decodes<C[keyof C]>;
  };
}

const groundPosition = object({ x: finiteNumber, y: finiteNumber });

const componentCount = object({
  componentId: catalogueId(catalogue.componentTypes, "Component"),
  count: wholeNumber,
});

/**
 * The base's stock of Components: one count for every Component, in catalogue
 * order, and none of any the save has no count for, as it was written before
 * that Component was added. A count of a Component the data catalogue doesn't
 * have is refused, as any other unknown id is.
 */
const componentStock: Decoder<{ componentId: string; count: number }[]> = (
  value,
  path,
) => {
  const saved = list(componentCount)(value, path);
  return catalogue.componentTypes.map(
    ({ id }) =>
      saved.find((stock) => stock.componentId === id) ?? {
        componentId: id,
        count: 0,
      },
  );
};

/** The base's stock of bulk resources, read as `componentStock` reads Components. */
const bulkStock: Decoder<{ resourceId: string; kilograms: number }[]> = (
  value,
  path,
) => {
  const saved = list(
    object({
      resourceId: catalogueId(catalogue.bulkResources, "bulk resource"),
      kilograms: amount,
    }),
  )(value, path);
  if (
    saved.some(
      (s) =>
        s.resourceId === "wastewater" &&
        s.kilograms > catalogue.crew.wastewaterCapacityKilograms,
    )
  )
    throw refuse(
      path,
      "has more domestic wastewater than the collection tank holds",
    );
  if (
    saved.some(
      (s) =>
        s.resourceId === "respiration" &&
        s.kilograms > catalogue.crew.respirationCapacityKilograms,
    )
  )
    throw refuse(path, "has more exhaled gas than the collector holds");
  return catalogue.bulkResources.map(
    ({ id }) =>
      saved.find((stock) => stock.resourceId === id) ?? {
        resourceId: id,
        kilograms: 0,
      },
  );
};

const structureTypeId = catalogueId(catalogue.structureTypes, "Structure type");

const researchTaskId = catalogueId(catalogue.researchTasks, "Research Task");

const designId = catalogueId(catalogue.designs, "Design");
const expeditionTypeId = catalogueId(
  catalogue.expeditions.types,
  "type of Expedition",
);

const resourceRef: Decoder<ResourceRef> = tagged("kind", {
  "bulk-resource": object({
    kind: exactly("bulk-resource"),
    resourceId: catalogueId(catalogue.bulkResources, "bulk resource"),
  }),
  "life-support": object({
    kind: exactly("life-support"),
    stockId: catalogueId(catalogue.lifeSupportStocks, "life support stock"),
  }),
} satisfies Record<ResourceRef["kind"], unknown>);

const plantStop: Decoder<PlantStop> = tagged("reason", {
  broken: object({ reason: exactly("broken") }),
  "no-input": object({ reason: exactly("no-input"), resource: resourceRef }),
  "output-full": object({
    reason: exactly("output-full"),
    resource: resourceRef,
  }),
  night: object({ reason: exactly("night") }),
  "no-power": object({ reason: exactly("no-power") }),
  "switched-off": object({ reason: exactly("switched-off") }),
  "switched-on": object({ reason: exactly("switched-on") }),
  "no-engineer": object({ reason: exactly("no-engineer") }),
  "no-research-task": object({ reason: exactly("no-research-task") }),
  daylight: object({ reason: exactly("daylight") }),
  "too-close": object({ reason: exactly("too-close") }),
} satisfies Record<PlantStop["reason"], unknown>);

/**
 * A commissioned Structure. If it is a Plant, its recipe, and that of any
 * batch it has started, must be one of its type's; if it isn't, it has no
 * recipe, batch or reason it didn't run, and isn't switched off.
 */
const cropMode = oneOf({
  science: true,
  staple: true,
  fresh: true,
  experimental: true,
});
const structure: Decoder<StructureState> = (() => {
  const fields = object({
    vault: optional(
      object({
        oxygenKilograms: amount,
        waterKilograms: amount,
        backupMinutes: optional(amount),
        trialBerths: wholeNumber,
        occupiedBerths: wholeNumber,
        bookedBerths: wholeNumber,
        connectedRequested: boolean,
        passed: boolean,
      }),
    ),
    id: text,
    structureTypeId,
    position: groundPosition,
    powered: boolean,
    lit: boolean,
    storedKilowattHours: finiteNumber,
    conditionPercent: finiteNumber,
    dustCoatingPercent: finiteNumber,
    dustScreen: optional(oneOf({ ordered: true, installed: true })),
    localComponents: optional(list(componentCount)),
    purified: optional(boolean),
    recipeId: optional(text),
    workshopRemaining: optional(wholeNumber),
    batch: optional(
      object({
        recipeId: text,
        minutesWorked: amount,
        purified: optional(boolean),
        bonus: optional(amount),
      }),
    ),
    plantStop: optional(plantStop),
    switchedOff: boolean,
    crop: optional(
      object({
        mode: cropMode,
        next: optional(cropMode),
        careMinutes: amount,
      }),
    ),
    growingMinutes: amount,
    observedMinutes: amount,
    driverSections: optional(wholeNumber),
    arrayId: optional(text),
  });
  return (value, path) => {
    const decoded = fields(value, path);
    if (
      decoded.crop &&
      (!findStructureType(decoded.structureTypeId)?.growing ||
        decoded.crop.careMinutes > 1440 ||
        (decoded.crop.mode !== "science" &&
          decoded.growingMinutes >= catalogue.food.cropDays * 1440))
    )
      throw refuse(at(path, "crop"), "has invalid cultivation progress");
    const { vault } = decoded;
    if ((decoded.structureTypeId === "crew-habitat") !== (vault !== undefined))
      throw refuse(at(path, "vault"), "doesn't match the Structure type");
    if (vault !== undefined) {
      const capacity = sealedVault();
      if (
        vault.oxygenKilograms > capacity.oxygenKilograms ||
        vault.waterKilograms > capacity.waterKilograms ||
        vault.occupiedBerths + vault.bookedBerths > BERTHS ||
        vault.trialBerths > BERTHS ||
        (vault.backupMinutes ?? 0) > survival.backup ||
        (vault.trialBerths > 0 && vault.occupiedBerths > 0)
      )
        throw refuse(at(path, "vault"), "has invalid stores or berths");
    }
    const recipes = findStructureType(decoded.structureTypeId)?.recipes ?? [];
    const notAPlant = "isn't null, though the Structure isn't a Plant";
    /** Refuses a recipe the Structure's type doesn't have, or any recipe if it isn't a Plant. */
    const refuseUnknownRecipe = (
      recipeId: string | undefined,
      field: string,
    ) => {
      const known =
        recipes.length === 0
          ? recipeId === undefined
          : recipes.some((recipe) => recipe.id === recipeId);
      if (!known) {
        throw refuse(
          field,
          recipes.length === 0
            ? notAPlant
            : `isn't one of ${quoted(recipes.map((recipe) => recipe.id))}`,
        );
      }
    };
    if (
      (decoded.purified &&
        decoded.structureTypeId !== "water-recovery-plant") ||
      (decoded.batch?.purified && !decoded.purified)
    )
      throw refuse(at(path, "purified"), "has invalid filtration equipment");
    refuseUnknownRecipe(decoded.recipeId, at(path, "recipeId"));
    if (decoded.batch !== undefined) {
      if (
        (decoded.batch.bonus ?? 0) >
        (decoded.batch.recipeId === "recover-water" ? 0 : 1)
      )
        throw refuse(at(path, "batch"), "has excessive extra yield");
      refuseUnknownRecipe(
        decoded.batch.recipeId,
        at(at(path, "batch"), "recipeId"),
      );
    }
    if (recipes.length === 0 && decoded.plantStop !== undefined) {
      throw refuse(at(path, "plantStop"), notAPlant);
    }
    if (
      recipes.length === 0 &&
      decoded.switchedOff &&
      decoded.structureTypeId !== "mass-driver" &&
      !facility(decoded.structureTypeId)
    ) {
      throw refuse(
        at(path, "switchedOff"),
        "is true, though the Structure isn't a Plant",
      );
    }
    if (
      decoded.growingMinutes > 0 &&
      findStructureType(decoded.structureTypeId)?.growing === undefined
    ) {
      throw refuse(
        at(path, "growingMinutes"),
        "isn't 0, though the Structure isn't a Greenhouse",
      );
    }
    if (
      decoded.observedMinutes > 0 &&
      findStructureType(decoded.structureTypeId)?.observingRounds ===
        undefined &&
      findStructureType(decoded.structureTypeId)?.radioArray === undefined
    ) {
      throw refuse(
        at(path, "observedMinutes"),
        "isn't 0, though the Structure isn't an infrared telescope or a radio telescope array",
      );
    }
    return decoded;
  };
})();

const exportLine = object({
  resourceId: catalogueId(
    catalogue.exports.map((sold) => ({ id: sold.resourceId })),
    "Export",
  ),
  kilograms: amount,
});

const missionDirector: Decoder<MissionDirectorResidence> = tagged("residence", {
  lander: object({ residence: exactly("lander") }),
  habitat: object({
    residence: exactly("habitat"),
    habitatId: text,
    movedInAtMinute: wholeNumber,
  }),
} satisfies Record<MissionDirectorResidence["residence"], unknown>);

const deathCause: Decoder<DeathCause> = tagged("kind", {
  "ran-out": object({
    kind: exactly("ran-out"),
    stockId: catalogueId(catalogue.lifeSupportStocks, "life support stock"),
  }),
  "habitat-power-failed": object({
    kind: exactly("habitat-power-failed"),
    habitatId: text,
  }),
  "radiation-dose-limit": object({ kind: exactly("radiation-dose-limit") }),
} satisfies Record<DeathCause["kind"], unknown>);

const campaignEnd: Decoder<CampaignEnd> = object({
  atMinute: wholeNumber,
  cause: deathCause,
});

const robotActivity: Decoder<RobotActivity> = (() => {
  const drivingOrActivating = byField(
    "structureId",
    object({
      kind: oneOf({ "driving-machine": true, "activating-machine": true }),
      structureId: text,
      machineId: text,
    }),
    object({
      kind: oneOf({ "driving-machine": true, "activating-machine": true }),
      machineId: text,
      purpose: exactly("digging"),
    }),
  );
  const working = object({
    kind: oneOf({
      "loading-components": true,
      "unloading-components": true,
      assembling: true,
      commissioning: true,
      "laying-cable": true,
      dismantling: true,
      "returning-components": true,
      "loading-cargo": true,
      "unloading-cargo": true,
      maintaining: true,
      cleaning: true,
    }),
    structureId: text,
  });
  // Loading the Exports onto the Lander on a landing pad.
  const forExports = object({
    kind: oneOf({ "loading-exports": true, "putting-exports-aboard": true }),
  });
  // Maintenance of a Machine.
  const forMachine = object({
    kind: oneOf({ "loading-components": true, maintaining: true }),
    machineId: text,
  });
  // Maintenance of a Rover.
  const forRover = object({
    kind: oneOf({ "loading-components": true, maintaining: true }),
    roverId: text,
  });
  const walking = byField(
    "roverId",
    object({
      kind: exactly("walking"),
      roverId: text,
      destination: oneOf({ stockpile: true, rover: true }),
    }),
    byField(
      "machineId",
      object({
        kind: exactly("walking"),
        machineId: text,
        destination: oneOf({ stockpile: true, machine: true }),
      }),
      byField(
        "purpose",
        object({
          kind: exactly("walking"),
          purpose: exactly("exports"),
          destination: oneOf({ stockpile: true, lander: true }),
        }),
        object({
          kind: exactly("walking"),
          structureId: text,
          destination: oneOf<WalkingDestination>({
            site: true,
            stockpile: true,
            machine: true,
            cable: true,
            lander: true,
          }),
        }),
      ),
    ),
  );
  const repairing = object({
    kind: oneOf({ "loading-spare-components": true, "repairing-itself": true }),
  });
  return tagged("kind", {
    idle: object({ kind: exactly("idle") }),
    walking,
    "walking-to-repair": object({
      kind: exactly("walking-to-repair"),
      destination: oneOf({ stockpile: true, habitat: true, lander: true }),
    }),
    "loading-spare-components": repairing,
    "repairing-itself": repairing,
    "driving-machine": drivingOrActivating,
    "activating-machine": drivingOrActivating,
    "driving-rover": byField(
      "structureId",
      object({
        kind: exactly("driving-rover"),
        roverId: text,
        structureId: text,
      }),
      object({
        kind: exactly("driving-rover"),
        roverId: text,
        purpose: exactly("expedition"),
      }),
    ),
    "on-expedition": object({ kind: exactly("on-expedition") }),
    "unloading-expedition": object({ kind: exactly("unloading-expedition") }),
    "climbing-down": object({ kind: exactly("climbing-down") }),
    "walking-to-stockpile": object({ kind: exactly("walking-to-stockpile") }),
    "loading-components": byField(
      "roverId",
      forRover,
      byField("machineId", forMachine, working),
    ),
    "unloading-components": working,
    assembling: working,
    commissioning: working,
    "laying-cable": working,
    dismantling: working,
    "returning-components": working,
    "loading-cargo": working,
    "unloading-cargo": working,
    "loading-exports": forExports,
    "putting-exports-aboard": forExports,
    maintaining: byField(
      "roverId",
      forRover,
      byField("machineId", forMachine, working),
    ),
    cleaning: working,
  } satisfies Record<RobotActivity["kind"], unknown>);
})();

const workOrder: Decoder<WorkOrder> = (() => {
  const onRover = object({
    roverId: text,
    kind: oneOf<RoverWorkOrderKind>({
      "maintain-rover": true,
      "park-rover": true,
    }),
  });
  const onMachine = object({
    machineId: text,
    kind: oneOf<MachineWorkOrderKind>({
      "maintain-machine": true,
      "park-machine": true,
      dig: true,
    }),
  });
  const onStructure = object({
    structureId: text,
    kind: oneOf<StructureWorkOrderKind>({
      "prepare-site": true,
      "deliver-components": true,
      assemble: true,
      commission: true,
      "lay-cable": true,
      dismantle: true,
      "return-components": true,
      "unload-lander": true,
      "load-lander": true,
      maintain: true,
    }),
  });
  return tagged("kind", {
    "prepare-site": onStructure,
    "deliver-components": onStructure,
    assemble: onStructure,
    commission: onStructure,
    "lay-cable": onStructure,
    dismantle: onStructure,
    "return-components": onStructure,
    "unload-lander": onStructure,
    "load-lander": onStructure,
    maintain: onStructure,
    "maintain-machine": onMachine,
    "park-machine": onMachine,
    dig: onMachine,
    "maintain-rover": onRover,
    "park-rover": onRover,
  } satisfies Record<WorkOrderKind, unknown>);
})();

const machineActivity: Decoder<MachineActivity> = (() => {
  const busy = object({
    kind: oneOf({ "being-positioned": true, working: true }),
    constructionId: text,
  });
  return tagged("kind", {
    idle: object({ kind: exactly("idle") }),
    "being-positioned": busy,
    working: busy,
    "being-parked": object({
      kind: exactly("being-parked"),
      structureId: text,
    }),
    "being-positioned-to-dig": object({
      kind: exactly("being-positioned-to-dig"),
    }),
    digging: object({ kind: exactly("digging") }),
  } satisfies Record<MachineActivity["kind"], unknown>);
})();

const machineAssignment = object({
  constructionId: text,
  stage: oneOf<MachineStage>({ "site-preparation": true, assembly: true }),
  destination: groundPosition,
  activationMinutes: amount,
  working: boolean,
});

const lifeSupportRecord = object({
  producedKilograms: amount,
  usedKilograms: amount,
});

const spareComponentRecord = object({ made: amount, used: amount });

const specialismField = oneOf<Specialism>({
  scientist: true,
  engineer: true,
  botanist: true,
  technician: true,
  geologist: true,
  medic: true,
});
const person = {
  qualifications: optional(list(specialismField)),
  studies: optional(
    list(object({ role: specialismField, minutes: wholeNumber })),
  ),
  visitor: optional(boolean),
  id: text,
  name: text,
  specialism: specialismField,
  portrait: wholeNumber,
  experienceDays: amount,
  doseMillisieverts: optional(amount),
  doseWarningDays: optional(wholeNumber),
  history: optional(list(object({ atMinute: wholeNumber, event: text }))),
  work: optional(
    object({
      day: wholeNumber,
      minutes: wholeNumber,
      productiveMinutes: wholeNumber,
    }),
  ),
  treatment: optional(
    object({
      cause: oneOf<import("./medical-care").Treatment["cause"]>({
        dehydration: true,
        hunger: true,
        "oxygen loss": true,
        "work injury": true,
      }),
      remaining: wholeNumber,
      supplied: boolean,
    }),
  ),
  exposure: optional(
    object({
      foodDebt: amount,
      waterDebt: amount,
      airUsed: amount,
      danger: optional(text),
      airShort: optional(boolean),
      waterShort: optional(boolean),
    }),
  ),
};
const passenger = { ...person, vaultId: text, berth: wholeNumber };
const resident = {
  fieldRoverId: optional(text),
  wellbeing: optional(
    object({
      units: wholeNumber,
      lowMinutes: wholeNumber,
      fullShifts: optional(wholeNumber),
      restrictedMinutes: optional(wholeNumber),
    }),
  ),
  reservation: optional(text),
  ...passenger,
  arrivedAtMinute: wholeNumber,
};
const simulationFields = object({
  elapsedMinutes: wholeNumber,
  nextStructureNumber: wholeNumber,
  nextPlanNumber: wholeNumber,
  lander: object({
    position: groundPosition,
    trip: optional(
      object({
        leg: oneOf<LanderLeg>({
          "travelling-to-earth": true,
          turnaround: true,
          "travelling-to-moon": true,
        }),
        legStartedAtMinute: wholeNumber,
        legEndsAtMinute: wholeNumber,
      }),
    ),
    cargo: list(componentCount),
    exports: list(exportLine),
  }),
  missionDirector,
  lifeSupport: list(
    object({
      stockId: catalogueId(catalogue.lifeSupportStocks, "life support stock"),
      kilograms: finiteNumber,
    }),
  ),
  selfSufficiency: list(
    object({
      stockId: catalogueId(catalogue.lifeSupportStocks, "life support stock"),
      current: lifeSupportRecord,
      records: list(lifeSupportRecord),
    }),
  ),
  spareComponentSufficiency: object({
    current: spareComponentRecord,
    records: list(spareComponentRecord),
  }),
  radiationDoseMillisieverts: finiteNumber,
  solarParticleEvent: object({
    warnsAtMinute: wholeNumber,
    startsAtMinute: wholeNumber,
    endsAtMinute: wholeNumber,
  }),
  micrometeorite: object({ strikesAtMinute: wholeNumber }),
  spareComponentsWarnedMinutes: optional(wholeNumber),
  fundingMillionDollars: finiteNumber,
  undertakings: optional(
    list(
      object({
        kind: oneOf({ observatory: true, works: true, garden: true }),
        siteId: text,
        stages: list(
          object({
            localKilograms: wholeNumber,
            kilograms: wholeNumber,
            localComponents: list(componentCount),
          }),
        ),
        minutes: finiteNumber,
        fabricated: optional(wholeNumber),
        results: wholeNumber,
        lastResultMinute: optional(wholeNumber),
      }),
    ),
  ),
  production: optional(
    list(
      object({
        componentId: text,
        made: wholeNumber,
        installed: wholeNumber,
        discarded: wholeNumber,
      }),
    ),
  ),
  furnaceBatch: optional(boolean),
  crew: optional(
    object({
      payroll: optional(
        object({
          startedAtMinute: wholeNumber,
          arrears: optional(
            object({ since: wholeNumber, millionDollars: amount }),
          ),
        }),
      ),
      arrival: optional(
        object({ minutes: wholeNumber, interruption: optional(text) }),
      ),
      presence: optional(
        object({
          minutes: wholeNumber,
          populationMinutes: wholeNumber,
          lastImport: optional(wholeNumber),
          interruption: optional(text),
          made: wholeNumber,
          used: wholeNumber,
          results: list(object({ siteId: text, minute: wholeNumber })),
          balances: list((value, path) => {
            if (!Array.isArray(value) || value.length !== 15)
              throw refuse(path, "isn't an independence sample");
            const [
              minutes,
              food,
              water,
              oxygen,
              medical,
              spares,
              made,
              used,
              df,
              dw,
              dox,
              dm,
              ds,
              dp,
              du,
            ] = value as unknown[];
            return {
              minutes: wholeNumber(minutes, path),
              food: amount(food, path),
              water: amount(water, path),
              oxygen: amount(oxygen, path),
              medical: wholeNumber(medical, path),
              spares: wholeNumber(spares, path),
              made: wholeNumber(made, path),
              used: wholeNumber(used, path),
              change: {
                food: finiteNumber(df, path),
                water: finiteNumber(dw, path),
                oxygen: finiteNumber(dox, path),
                medical: finiteNumber(dm, path),
                spares: finiteNumber(ds, path),
                made: finiteNumber(dp, path),
                used: finiteNumber(du, path),
              },
            };
          }),
        }),
      ),
      community: optional(
        object({
          minutes: wholeNumber,
          healthy: wholeNumber,
          interruption: optional(text),
          healthInterruption: optional(text),
        }),
      ),
      sustainability: optional(
        object({
          minutes: wholeNumber,
          totals: object({
            minimum: wholeNumber,
            consumerMinutes: wholeNumber,
            food: amount,
            water: amount,
            oxygen: amount,
          }),
          belowTeamsAt: optional(wholeNumber),
          nightVaults: optional(list(text)),
          imports: list(
            object({
              atMinute: wholeNumber,
              food: amount,
              water: amount,
              oxygen: amount,
            }),
          ),
          balances: list(
            object({
              minutes: wholeNumber,
              food: amount,
              water: amount,
              oxygen: amount,
              change: object({
                food: finiteNumber,
                water: finiteNumber,
                oxygen: finiteNumber,
              }),
            }),
          ),
          runs: list(
            object({
              minutes: wholeNumber,
              residents: wholeNumber,
              consumers: wholeNumber,
              food: amount,
              water: amount,
              oxygen: amount,
            }),
          ),
          interruption: optional(text),
          interruptedAt: optional(wholeNumber),
        }),
      ),
      university: optional(
        object({
          started: boolean,
          graduated: boolean,
          course: optional(
            object({
              role: specialismField,
              mentorId: text,
              learnerId: text,
              labId: text,
            }),
          ),
        }),
      ),
      careSeed: optional(randomWord),
      generations: list(wholeNumber),
      bookings: list(object(passenger)),
      oxygenRecovery: optional(
        object({
          grossKilograms: amount,
          overflowKilograms: amount,
          returnedKilograms: amount,
          processedKilograms: amount,
        }),
      ),
      waterRecovery: optional(
        object({
          grossKilograms: amount,
          overflowKilograms: amount,
          returnedKilograms: amount,
        }),
      ),
      parallelResearch: optional(boolean),
      researchHour: optional(
        object({
          hour: wholeNumber,
          projectId: text,
          labId: text,
          changedLab: boolean,
          changedProject: boolean,
        }),
      ),
      contractsPaid: optional(wholeNumber),
      fieldEvidence: optional(wholeNumber),
      projects: optional(
        list(
          object({
            id: text,
            labId: optional(text),
            workedMinutes: amount,
            deadlineMinute: optional(wholeNumber),
          }),
        ),
      ),
      jobs: optional(
        list(object({ id: text, target: wholeNumber, priority: wholeNumber })),
      ),
      halfRations: optional(boolean),
      acceptedRisk: optional(text),
      forecastWarning: optional(text),
      residents: list(object(resident)),
      casualties: optional(
        list(
          object({
            ...resident,
            vaultId: optional(text),
            berth: optional(wholeNumber),
            cause: text,
            atMinute: wholeNumber,
          }),
        ),
      ),
      stranded: list(object(person)),
      strandedAtMinute: optional(wholeNumber),
      returnIds: optional(list(text)),
      returning: optional(list(object(person))),
      alumni: optional(list(object(person))),
    }),
  ),
  food: optional(
    object({
      kilograms: amount,
      stores: wholeNumber,
      kits: optional(wholeNumber),
      nutrients: optional(wholeNumber),
      recovery: optional((value, path) => {
        const bin = object({
          wasteKg: amount,
          overflowKg: amount,
          minutes: wholeNumber,
          packsMade: wholeNumber,
        })(value, path);
        const rules = catalogue.food.recovery;
        if (
          bin.wasteKg > rules.wasteCapacityKg ||
          bin.minutes >= rules.batchMinutes ||
          (bin.minutes && bin.wasteKg + 1e-9 < rules.batchKg)
        )
          throw refuse(path, "has invalid organic waste or batch progress");
        return bin;
      }),
      harvestedKilograms: optional(amount),
      cropEvidence: optional(wholeNumber),
      freshHarvestMinute: optional(wholeNumber),
      recentVarieties: optional(
        list(oneOf({ staple: true, fresh: true, experimental: true })),
      ),
    }),
  ),
  launchManifest: list(
    object({
      itemId: catalogueId(catalogue.launch.items, "Launch item"),
      count: wholeNumber,
    }),
  ),
  launchFeePaidMillionDollars: optional(amount),
  exportsToLoad: list(exportLine),
  exportsSold: list(exportLine),
  driverPaidAt: optional(wholeNumber),
  driverShipment: optional(
    object({ structureId: text, productiveMinutes: wholeNumber }),
  ),
  orbitalRefuelling: optional(
    object({ firstOpening: wholeNumber, lastFulfilled: optional(wholeNumber) }),
  ),
  science: wholeNumber,
  researchTask: optional(object({ researchTaskId, workedMinutes: amount })),
  researchQueue: list(researchTaskId),
  completedResearchTaskIds: list(researchTaskId),
  observingMinutes: amount,
  unlockedDesignIds: list(designId),
  reachedMilestoneIds: list(catalogueId(catalogue.milestones, "Milestone")),
  ended: optional(campaignEnd),
  robots: list(
    object({
      id: text,
      position: groundPosition,
      activity: robotActivity,
      carrying: list(componentCount),
      workOrder: optional(workOrder),
      conditionPercent: finiteNumber,
      selfRepair: optional(
        object({
          home: oneOf({ habitat: true, lander: true }),
          spot: groundPosition,
          spareComponents: optional(wholeNumber),
          workedMinutes: wholeNumber,
        }),
      ),
      arrival: optional(object({ workedMinutes: wholeNumber })),
    }),
  ),
  machines: list(
    object({
      id: text,
      machineTypeId: catalogueId(catalogue.machineTypes, "Machine type"),
      position: groundPosition,
      activity: machineActivity,
      assignment: optional(machineAssignment),
      digging: optional(
        object({
          destination: groundPosition,
          activationMinutes: amount,
          working: boolean,
        }),
      ),
      conditionPercent: finiteNumber,
      powered: boolean,
    }),
  ),
  rovers: list(
    object({
      id: text,
      position: groundPosition,
      activity: tagged("kind", {
        idle: object({ kind: exactly("idle") }),
        "being-parked": object({
          kind: exactly("being-parked"),
          structureId: text,
        }),
        "on-expedition": object({ kind: exactly("on-expedition") }),
      } satisfies Record<RoverActivity["kind"], unknown>),
      conditionPercent: finiteNumber,
      powered: boolean,
    }),
  ),
  stockpile: object({
    position: groundPosition,
    components: componentStock,
  }),
  bulkResources: bulkStock,
  constructions: list(
    object({
      id: text,
      structureTypeId,
      position: groundPosition,
      planNumber: wholeNumber,
      workSpot: groundPosition,
      stage: oneOf<ConstructionStage>({
        "site-preparation": true,
        "component-delivery": true,
        assembly: true,
        commissioning: true,
      }),
      workedMinutes: amount,
      localComponents: optional(list(componentCount)),
      componentsTaken: boolean,
      failedCommissionings: wholeNumber,
      arrayId: optional(text),
    }),
  ),
  structures: list(structure),
  dismantlings: list(
    object({
      id: text,
      structureTypeId,
      position: groundPosition,
      planNumber: wholeNumber,
      workSpot: groundPosition,
      stage: oneOf<DismantlingStage>({
        "taking-apart": true,
        "returning-components": true,
      }),
      workedMinutes: amount,
      recovered: list(componentCount),
      collected: boolean,
    }),
  ),
  unloading: optional(
    object({
      landingPadId: text,
      planNumber: wholeNumber,
      cargo: list(componentCount),
      workedMinutes: amount,
      collected: boolean,
    }),
  ),
  exportLoading: optional(
    object({
      landingPadId: text,
      planNumber: wholeNumber,
      workedMinutes: amount,
      collected: boolean,
    }),
  ),
  cables: list(
    object({
      fromStructureId: text,
      toStructureId: text,
      start: groundPosition,
      end: groundPosition,
      route: list(groundPosition),
      complete: boolean,
    }),
  ),
  reconnections: list(object({ structureId: text, planNumber: wholeNumber })),
  maintenance: list(
    object({
      target: tagged("kind", {
        structure: object({ kind: exactly("structure"), structureId: text }),
        machine: object({ kind: exactly("machine"), machineId: text }),
        rover: object({ kind: exactly("rover"), roverId: text }),
      }),
      workSpot: groundPosition,
      visit: optional(
        object({
          spareComponents: wholeNumber,
          cleaning: boolean,
          installScreen: optional(boolean),
        }),
      ),
      workedMinutes: amount,
      diagnosis: optional(amount),
      assisted: optional(boolean),
    }),
  ),
  parking: list(
    object({
      target: tagged("kind", {
        machine: object({ kind: exactly("machine"), machineId: text }),
        rover: object({ kind: exactly("rover"), roverId: text }),
      }),
      structureId: text,
      bayIndex: optional(wholeNumber),
      destination: groundPosition,
    }),
  ),
  expeditions: list(
    object({
      robotId: text,
      roverId: text,
      resupply: optional(boolean),
      processLoad: optional(boolean),
      stationFailed: optional(boolean),
      stationId: optional(text),
      recalled: optional(boolean),
      typeId: expeditionTypeId,
      stage: oneOf<ExpeditionStage>({
        boarding: true,
        "driving-out": true,
        away: true,
        "driving-back": true,
        unloading: true,
      }),
      exitPoint: optional(groundPosition),
      returnsAtMinute: optional(wholeNumber),
      awayMinutes: optional(wholeNumber),
      workedMinutes: amount,
    }),
  ),
  observingSites: list(
    object({
      kindId: catalogueId(
        catalogue.expeditions.observingSites.kinds,
        "kind of observing site",
      ),
      position: groundPosition,
    }),
  ),
  deposits: list(
    object({
      kindId: catalogueId(
        catalogue.expeditions.deposits.kinds,
        "kind of Deposit",
      ),
      position: groundPosition,
    }),
  ),
  outposts: list(
    object({
      typeId: expeditionTypeId,
      delivered: wholeNumber,
      commissionedAtMinute: optional(wholeNumber),
      nextPaymentMinute: optional(wholeNumber),
      reserve: optional(boolean),
    }),
  ),
  surveyedLandmarkIds: list(
    catalogueId(
      catalogue.expeditions.types.filter(({ kind }) => kind === "landmark"),
      "Landmark",
    ),
  ),
}) satisfies Decoder<Omit<CampaignState, "random">>;

/**
 * The Campaign state apart from the random generator's. An antenna field,
 * commissioned or being built, must join a commissioned radio telescope array,
 * and nothing else may join one. Its queue is refused
 * if it holds one twice, the one running or one completed, any of which would
 * pay its Science again, or anything with nothing running ahead of it, which
 * would never start. Its length and what its Research Tasks need are left to
 * the data catalogue, whose changes mustn't make a released save unreadable.
 */
const simulationState: Decoder<Omit<CampaignState, "random">> = (
  value,
  path,
) => {
  const state = simulationFields(value, path);
  for (const array of state.structures) {
    if (
      array.dustScreen &&
      (!state.unlockedDesignIds.includes("electrodynamic-dust-screens") ||
        findStructureType(array.structureTypeId)?.solarArray?.screened !==
          false)
    )
      throw refuse(at(path, "structures"), "has an invalid dust screen");
  }
  for (const { target, visit } of state.maintenance) {
    if (
      visit?.installScreen &&
      (visit.spareComponents !== 1 ||
        visit.cleaning ||
        target.kind !== "structure" ||
        !state.structures.some(
          (s) => s.id === target.structureId && s.dustScreen === "ordered",
        ))
    )
      throw refuse(
        at(path, "maintenance"),
        "has an invalid dust screen installation",
      );
  }
  const food = state.food;
  // Older saves prove retained trial crops, but not when a fresh crop came in.
  if (food?.recentVarieties)
    food.cropEvidence ??= food.recentVarieties.filter(
      (mode) => mode === "experimental",
    ).length;
  if (
    (food?.cropEvidence && !food.harvestedKilograms) ||
    (food?.recentVarieties?.length ?? 0) > 3 ||
    (food?.freshHarvestMinute !== undefined &&
      (food.freshHarvestMinute > state.elapsedMinutes ||
        !food.harvestedKilograms))
  )
    throw refuse(at(path, "food"), "has invalid harvest history");
  const { crew } = state;
  const booked = crew?.bookings ?? [];
  const residents = crew?.residents ?? [];
  for (const { vault, id } of state.structures) {
    if (
      vault &&
      (vault.bookedBerths !== booked.filter((p) => p.vaultId === id).length ||
        vault.occupiedBerths !==
          residents.filter((p) => p.vaultId === id).length)
    )
      throw refuse(at(path, "crew"), "has inconsistent berth counts");
  }
  if (crew) {
    const field = at(path, "crew");
    const occupiedRovers = new Set<string>();
    for (const person of residents) {
      const rover = person.fieldRoverId;
      if (rover === undefined) continue;
      const journey = state.expeditions.find((e) => e.roverId === rover);
      if (
        !qualified(person, "geologist") ||
        crew.returnIds?.includes(person.id) ||
        occupiedRovers.has(rover) ||
        !journey ||
        !state.rovers.some((r) => r.id === rover) ||
        !catalogue.expeditions.deposits.kinds.some(
          (k) =>
            k.expeditionTypeId === journey.typeId &&
            state.deposits.some((d) => d.kindId === k.id),
        )
      )
        throw refuse(field, "has invalid Expedition staffing");
      occupiedRovers.add(rover);
    }
    const pay = crew.payroll;
    if (
      pay &&
      (pay.startedAtMinute > state.elapsedMinutes ||
        (pay.arrears &&
          (pay.arrears.since < pay.startedAtMinute + arrivalMinutes ||
            pay.arrears.since > state.elapsedMinutes ||
            !pay.arrears.millionDollars)))
    )
      throw refuse(field, "has invalid payroll dates or arrears");
    if (!validSupplyHistory(state))
      throw refuse(field, "has an invalid supply history");
    if (!validPresence(state))
      throw refuse(field, "has invalid independence history");
    if (!validCommunity(state))
      throw refuse(field, "has invalid Community clocks");
    const elapsed = crew.arrival?.minutes ?? 0;
    if (
      elapsed > Math.min(state.elapsedMinutes, arrivalMinutes) ||
      (elapsed > 0 &&
        elapsed < arrivalMinutes &&
        (residents.filter((p) => !p.visitor).length < requiredResidents ||
          (crew.casualties?.at(-1)?.atMinute ?? 0) >
            state.elapsedMinutes - elapsed))
    )
      throw refuse(field, "has an invalid residency interval");
    if (crew.stranded.length) {
      crew.strandedAtMinute ??= state.elapsedMinutes;
      const elapsed = state.elapsedMinutes - crew.strandedAtMinute;
      if (elapsed < 0 || elapsed >= transitMinutes)
        throw refuse(field, "has invalid transit supplies");
    } else if (crew.strandedAtMinute !== undefined)
      throw refuse(field, "has no stranded passengers");
    if (
      state.maintenance.some(
        (order) => (order.diagnosis ?? 0) > catalogue.crew.diagnosisMinutes,
      )
    )
      throw refuse(at(path, "maintenance"), "has invalid diagnosis progress");
    const roles = catalogue.crew.specialisms;
    const projects = crew.projects ?? [];
    const mark = crew.researchHour;
    if (
      mark &&
      (mark.hour * 60 >= state.elapsedMinutes ||
        !projects.some((p) => p.id === mark.projectId) ||
        (mark.changedLab && mark.changedProject))
    )
      throw refuse(field, "has invalid research hour");
    if (crew.parallelResearch && projects.length < 2)
      throw refuse(field, "needs two staffed projects");
    const labs = new Set<string>();
    if (
      new Set(projects.map((p) => p.id)).size !== projects.length ||
      projects.some((p) => {
        const spec = catalogue.crew.projects.find((t) => t.id === p.id);
        if (!spec) return true;
        const required = spec.personDays * catalogue.crew.shiftMinutes;
        if (p.workedMinutes > required) return true;
        if (p.deadlineMinute !== undefined) {
          if (
            !("sponsor" in spec) ||
            p.workedMinutes >= required ||
            p.deadlineMinute <= state.elapsedMinutes ||
            p.deadlineMinute > state.elapsedMinutes + spec.deadlineMinutes ||
            p.deadlineMinute < spec.deadlineMinutes
          )
            return true;
        } else if (
          "sponsor" in spec &&
          (p.labId !== undefined ||
            (p.workedMinutes !== 0 &&
              (p.workedMinutes !== required || !crew.contractsPaid)))
        )
          return true;
        if (p.labId === undefined) return false;
        if (projectComplete(spec, p) || labs.has(p.labId)) return true;
        labs.add(p.labId);
        return !state.structures.some(
          (s) => s.id === p.labId && isStaffedLab(s.structureTypeId),
        );
      })
    )
      throw refuse(field, "has invalid staffed projects");
    const jobs = crew.jobs ?? [];
    if (
      new Set(jobs.map((j) => j.id)).size !== jobs.length ||
      jobs.some(
        (j) =>
          j.priority < 1 ||
          j.priority > 3 ||
          j.target >
            state.nextStructureNumber *
              (j.id === "scientist" ? catalogue.crew.laboratoryCapacity : 1) ||
          (j.target > catalogue.crew.laboratoryCapacity &&
            state.structures.some(
              (s) => s.id === j.id && isStaffedLab(s.structureTypeId),
            )) ||
          ((j.id === "maintenance" ||
            j.id === "technician" ||
            j.id === "field-geology" ||
            j.id === "advanced-purification") &&
            j.target > 1) ||
          (j.target > 1 &&
            state.structures.some(
              (s) =>
                s.id === j.id &&
                (s.structureTypeId === "infirmary" ||
                  facility(s.structureTypeId)),
            )) ||
          (j.id !== "maintenance" &&
            !state.undertakings?.some(
              (p) =>
                p.kind !== "garden" &&
                p.kind === j.id &&
                commissioned(p) &&
                j.target <= 1,
            ) &&
            j.id !== "field-geology" &&
            j.id !== "advanced-purification" &&
            !roles.some((r) => r === j.id) &&
            !state.structures.some((s) => s.id === j.id)),
      )
    )
      throw refuse(field, "has invalid staffing targets");
    const trip = state.lander.trip;
    const locked = trip?.leg === "travelling-to-moon";
    const selected = crew.returnIds ?? [];
    const aboard = crew.returning?.length ?? 0;
    const waiting = selected.length + crew.stranded.length;
    const sent =
      trip?.leg === "travelling-to-earth" &&
      state.elapsedMinutes === trip.legStartedAtMinute;
    if (
      selected.some((id) => !residents.some((p) => p.id === id)) ||
      new Set(selected).size !== selected.length ||
      waiting + aboard > catalogue.crew.seats ||
      (selected.length > 0 && trip !== undefined && !sent) ||
      (crew.stranded.length > 0 &&
        trip !== undefined &&
        (trip.leg !== "travelling-to-earth" || (!sent && !aboard))) ||
      (aboard > 0 && (trip?.leg !== "travelling-to-earth" || sent))
    )
      throw refuse(field, "has invalid return passengers");
    if (
      crew.generations.length !== roles.length ||
      booked.length > catalogue.crew.seats ||
      crew.casualties?.some(
        (p) =>
          p.atMinute > state.elapsedMinutes ||
          p.arrivedAtMinute > p.atMinute ||
          !p.cause.trim(),
      ) ||
      residents.some((p) => p.arrivedAtMinute > state.elapsedMinutes)
    )
      throw refuse(field, "has invalid Crew records");
    for (const p of [...residents, ...(crew.casualties ?? [])]) {
      if (
        p.wellbeing &&
        !validWellbeing(p.wellbeing, state.elapsedMinutes - p.arrivedAtMinute)
      )
        throw refuse(field, "has invalid wellbeing");
      p.history ??= [
        {
          atMinute: p.arrivedAtMinute,
          event: "Arrived at berth " + String(p.berth),
        },
      ];
    }
    const guests = [
      ...booked,
      ...residents,
      ...crew.stranded,
      ...(crew.returning ?? []),
    ].filter((p) => p.visitor);
    if (
      guests.length > 1 ||
      guests.some((p) => p.specialism !== "scientist") ||
      booked.some(
        (p) => p.visitor && (p.work || p.history?.length || p.experienceDays),
      ) ||
      residents.some(
        (p) =>
          p.visitor &&
          (p.work?.productiveMinutes ?? 0) >
            state.elapsedMinutes - p.arrivedAtMinute,
      ) ||
      crew.alumni?.some((p) => p.visitor)
    )
      throw refuse(field, "has invalid visiting researchers");
    const ids = new Set<string>();
    for (const person of [
      ...booked,
      ...residents,
      ...crew.stranded,
      ...(crew.casualties ?? []),
      ...(crew.returning ?? []),
      ...(crew.alumni ?? []),
    ]) {
      if (
        person.history?.some(
          (e, i, list) =>
            !e.event ||
            e.atMinute > state.elapsedMinutes ||
            e.atMinute < (list[i - 1]?.atMinute ?? 0),
        )
      )
        throw refuse(field, "has invalid career events");
      const learned = [
        ...(person.qualifications ?? []),
        ...(person.studies ?? []).map((s) => s.role),
      ];
      if (
        new Set([person.specialism, ...learned]).size !== 1 + learned.length ||
        person.studies?.some(
          (s) => s.minutes < 1 || s.minutes >= catalogue.crew.courseMinutes,
        ) ||
        (learned.length && (person.visitor || !crew.university?.started)) ||
        (person.qualifications?.length && !crew.university?.graduated)
      )
        throw refuse(field, "has invalid qualifications or training");
      const dose = person.doseMillisieverts ?? 0;
      if (
        dose > catalogue.radiation.doseLimitMillisieverts ||
        (!("cause" in person) &&
          dose >= catalogue.radiation.doseLimitMillisieverts) ||
        (booked.some((p) => p.id === person.id) &&
          dose >=
            catalogue.radiation.doseLimitMillisieverts *
              catalogue.crew.medicalRemovalFraction)
      )
        throw refuse(field, "has invalid Radiation Dose");
      if (
        person.treatment &&
        (person.treatment.remaining < 1 ||
          person.treatment.remaining > catalogue.crew.care.vaultRecoveryMinutes)
      )
        throw refuse(field, "has invalid treatment time");
      const exposure = person.exposure;
      if (
        !("cause" in person) &&
        exposure &&
        (exposure.airUsed >= survival.air ||
          exposure.waterDebt >= survival.waterDeath ||
          exposure.foodDebt >= survival.foodDeath)
      )
        throw refuse(field, "has invalid exposure");
      const work = person.work;
      if (
        work &&
        (work.day > Math.floor(state.elapsedMinutes / MINUTES_PER_EARTH_DAY) ||
          work.minutes > catalogue.crew.shiftMinutes ||
          work.productiveMinutes < work.minutes ||
          work.productiveMinutes > state.elapsedMinutes)
      )
        throw refuse(field, "has invalid working hours");
      const index = roles.indexOf(person.specialism);
      const next = crew.generations[index] ?? 0;
      const serial = Number(person.id.split("-")[1]);
      const profile = candidate(person.specialism, serial);
      const pending = booked.some((b) => b.id === person.id);
      if (
        !Number.isSafeInteger(serial) ||
        serial < 0 ||
        ids.has(person.id) ||
        profile.id !== person.id ||
        profile.name !== person.name ||
        profile.portrait !== person.portrait ||
        (pending && person.visitor && serial !== next - Number(locked)) ||
        (pending && !locked ? serial > next : serial >= next)
      )
        throw refuse(field, "has an invalid or duplicate passenger");
      ids.add(person.id);
    }
    const berths = new Set<string>();
    for (const p of [...booked, ...residents]) {
      const key = `${p.vaultId}#${p.berth}`;
      if (
        !state.structures.some((s) => s.vault && s.id === p.vaultId) ||
        p.berth < 1 ||
        p.berth > BERTHS ||
        berths.has(key)
      )
        throw refuse(field, "has an invalid or duplicate berth");
      berths.add(key);
    }
  }
  for (const key of ["structures", "constructions"] as const) {
    for (const [index, joining] of state[key].entries()) {
      const isField =
        findStructureType(joining.structureTypeId)?.antennaField !== undefined;
      const where = at(at(at(path, key), index), "arrayId");
      if (!isField) {
        if (joining.arrayId !== undefined) {
          throw refuse(where, "isn't null, though it isn't an antenna field");
        }
        continue;
      }
      const array = state.structures.find(
        (other) => other.id === joining.arrayId,
      );
      if (
        array === undefined ||
        findStructureType(array.structureTypeId)?.radioArray === undefined
      ) {
        throw refuse(
          where,
          "isn't a commissioned radio telescope array, though it is an antenna field",
        );
      }
    }
  }
  const sites = state.observingSites;
  for (const [index, site] of sites.entries()) {
    if (sites.findIndex(({ kindId }) => kindId === site.kindId) !== index) {
      throw refuse(
        at(at(path, "observingSites"), index),
        `is a second "${site.kindId}" site, though a Survey finds only one of each kind`,
      );
    }
  }
  const { deposits } = state;
  for (const [index, deposit] of deposits.entries()) {
    if (
      deposits.findIndex(({ kindId }) => kindId === deposit.kindId) !== index
    ) {
      throw refuse(
        at(at(path, "deposits"), index),
        `is a second "${deposit.kindId}" Deposit, though a Survey finds only one of each kind`,
      );
    }
  }
  const surveyed = state.surveyedLandmarkIds;
  for (const [index, id] of surveyed.entries()) {
    if (surveyed.indexOf(id) !== index) {
      throw refuse(
        at(at(path, "surveyedLandmarkIds"), index),
        `names "${id}" twice, though a Landmark is surveyed only once`,
      );
    }
  }
  for (const [index, expedition] of state.expeditions.entries()) {
    const where = at(at(path, "expeditions"), index);
    if (
      expedition.stationFailed &&
      (!expedition.recalled || !expedition.stationId)
    )
      throw refuse(where, "has an invalid station recall");
    if (
      expedition.stationId !== undefined &&
      (!expedition.stationId ||
        !catalogue.expeditions.deposits.kinds.some(
          (k) =>
            k.expeditionTypeId === expedition.typeId &&
            deposits.some((d) => d.kindId === k.id) &&
            (!needsStation(expedition, state.elapsedMinutes) ||
              nearbyStations(state, k.id).some(
                (site) => site.id === expedition.stationId,
              )),
        ) ||
        (!expedition.recalled &&
          expedition.stage === "away" &&
          (!expedition.returnsAtMinute ||
            (expedition.awayMinutes ?? 0) < 2 * MINUTES_PER_EARTH_DAY)))
    )
      throw refuse(where, "has an invalid field station visit");
    if (
      expedition.processLoad &&
      (!canProcessLoad(expeditionTypeOf(expedition), deposits) ||
        state.crew?.residents.some(
          (p) => p.fieldRoverId === expedition.roverId,
        ) ||
        expedition.recalled ||
        expedition.stationId)
    )
      throw refuse(
        where,
        "cannot process a load without an unstaffed visit to a known Deposit",
      );
    if (surveyed.includes(expedition.typeId)) {
      throw refuse(
        at(where, "typeId"),
        `is "${expedition.typeId}", a Landmark already surveyed`,
      );
    }
    const earlier = state.expeditions.slice(0, index);
    if (earlier.some(({ roverId }) => roverId === expedition.roverId)) {
      throw refuse(
        at(where, "roverId"),
        `names "${expedition.roverId}" again, though a Rover goes on one Expedition at a time`,
      );
    }
    if (earlier.some(({ robotId }) => robotId === expedition.robotId)) {
      throw refuse(
        at(where, "robotId"),
        `names "${expedition.robotId}" again, though a Robot goes on one Expedition at a time`,
      );
    }
    if (
      earlier.some(
        ({ typeId }) =>
          typeId === expedition.typeId &&
          catalogue.expeditions.types.some(
            (type) => type.id === typeId && type.kind === "landmark",
          ),
      )
    ) {
      throw refuse(
        at(where, "typeId"),
        `is "${expedition.typeId}" again, though a Landmark is gone to once at a time`,
      );
    }
  }
  const field = at(path, "researchQueue");
  const queue = state.researchQueue;
  if (queue.length > 0 && state.researchTask === undefined) {
    throw refuse(field, "isn't empty, though no Research Task is running");
  }
  for (const [index, id] of queue.entries()) {
    if (queue.indexOf(id) !== index) {
      throw refuse(field, `names "${id}" twice`);
    }
    if (id === state.researchTask?.researchTaskId) {
      throw refuse(field, `names "${id}", which is running`);
    }
    if (state.completedResearchTaskIds.includes(id)) {
      throw refuse(field, `names "${id}", which is completed`);
    }
  }
  return state;
};

const saveDocument = object({
  format: exactly(SAVE_FORMAT),
  version: wholeNumber,
  random: object({
    a: randomWord,
    b: randomWord,
    c: randomWord,
    d: randomWord,
  }),
  state: simulationState,
});
