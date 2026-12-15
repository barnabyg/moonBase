import { catalogue } from "../catalogue";
import type { CampaignState } from "./campaign";
import { diggingHold, type DiggingHold } from "./digging";
import { machinePerformance } from "./machines";
import {
  consumptionPerHour,
  isHeldFull,
  kilogramsToCountOn,
  productionPerHour,
} from "./plants";

/** How fast the base's stock of a bulk resource is changing, and how long it will last. */
export interface BulkResourceForecast {
  readonly resourceId: string;
  /**
   * How fast it is changing now: what the Plants make of it and the
   * excavator digs, less what the Plants use up, as they worked during the
   * latest game-minute. Negative while it is falling.
   */
  readonly kilogramsPerHour: number;
  /**
   * Game-minutes until it runs out at that rate, or undefined while it
   * isn't falling, from what the base can count on of it as the Plants'
   * batches go (see `kilogramsToCountOn`).
   */
  readonly minutesUntilEmpty: number | undefined;
  /**
   * Whether the Plants that make it are keeping it at its limit, so that it is
   * neither rising nor running out (see `isHeldFull`).
   */
  readonly holdingFull: boolean;
  /**
   * For the resource the data catalogue has dug, why the Machine that digs
   * it isn't, while the base needs it dug (see `diggingHold`); left out for
   * any other, and while nothing keeps it from digging.
   */
  readonly diggingHold?: DiggingHold;
}

/** Says how long each of the base's bulk resources will last, in catalogue order, as things stand. */
export function forecastBulkResources(
  state: CampaignState,
): BulkResourceForecast[] {
  const keptFromDigging = diggingHold(state);
  return state.bulkResources.map((stock) => {
    const withDiggingHold =
      stock.resourceId === catalogue.digging.resourceId &&
      keptFromDigging !== undefined
        ? { diggingHold: keptFromDigging }
        : {};
    const resource = {
      kind: "bulk-resource" as const,
      resourceId: stock.resourceId,
    };
    if (isHeldFull(state, resource)) {
      return {
        resourceId: stock.resourceId,
        kilogramsPerHour: 0,
        minutesUntilEmpty: undefined,
        holdingFull: true,
        ...withDiggingHold,
      };
    }
    const dug =
      stock.resourceId === catalogue.digging.resourceId
        ? state.machines
            .filter((machine) => machine.activity.kind === "digging")
            .reduce(
              (sum, machine) =>
                sum +
                catalogue.digging.kilogramsPerWorkingHour *
                  machinePerformance(machine),
              0,
            )
        : 0;
    const collected =
      stock.resourceId === "respiration"
        ? ((state.crew?.residents.filter((p) => !p.exposure?.airShort).length ??
            0) *
            catalogue.crew.oxygen) /
          24
        : stock.resourceId === "wastewater"
          ? ((state.crew?.residents.filter((p) => !p.exposure?.waterShort)
              .length ?? 0) *
              catalogue.crew.water) /
            24
          : 0;
    const perHour =
      collected +
      productionPerHour(state, resource) +
      dug -
      consumptionPerHour(state, resource);
    const collectorFull =
      collected > 0 &&
      stock.kilograms ===
        (stock.resourceId === "respiration"
          ? catalogue.crew.respirationCapacityKilograms
          : catalogue.crew.wastewaterCapacityKilograms) &&
      perHour >= 0;
    const kilograms = kilogramsToCountOn(state, resource);
    return {
      resourceId: stock.resourceId,
      kilogramsPerHour: collectorFull ? 0 : perHour,
      minutesUntilEmpty:
        perHour < 0 ? Math.floor((kilograms / -perHour) * 60) : undefined,
      holdingFull: collectorFull,
      ...withDiggingHold,
    };
  });
}
