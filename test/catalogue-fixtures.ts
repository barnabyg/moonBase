import { vi } from "vitest";
import { safeHabitat, type HabitatDanger } from "./safe-habitat";
import { withDesigns } from "./with-designs";
import { withoutCold } from "./without-cold";
import { withoutDigging } from "./without-digging";
import { withoutDust } from "./without-dust";
import { withoutMicrometeorites } from "./without-micrometeorites";

// Import this module inside vi.mock so the hoisted factory can reach the real
// catalogue. Each fixture builds a fresh replacement and keeps the other exports.
const actual =
  await vi.importActual<typeof import("../src/catalogue")>("../src/catalogue");
const { catalogue } = actual;

export function habitatCatalogue(from: readonly HabitatDanger[]) {
  return { ...actual, catalogue: safeHabitat(catalogue, from) };
}

export function constructionCatalogue() {
  return { ...actual, catalogue: withoutDigging(catalogue) };
}

export function expeditionCatalogue() {
  return {
    ...actual,
    catalogue: withoutMicrometeorites(withoutDigging(catalogue)),
  };
}

export function lunationCatalogue() {
  return {
    ...actual,
    catalogue: withoutMicrometeorites(withoutCold(catalogue)),
  };
}

/** Keep the Robot free and Machines warm. Some tests still need Dust wear. */
export function plantCatalogue(
  from: readonly HabitatDanger[],
  { dust }: { dust: boolean },
) {
  const base = withoutDigging(catalogue);
  const machines = withoutCold(
    withoutMicrometeorites(dust ? base : withoutDust(base)),
  );
  return { ...actual, catalogue: safeHabitat(machines, from) };
}

/** One extra set of Components per listed Structure, including repeats. */
export function researchCatalogue(
  designs: readonly string[],
  extraStructures: readonly string[],
) {
  const habitat = safeHabitat(catalogue, [
    "power",
    "radiation",
    "solar-particle-events",
  ]);
  const base = withDesigns(
    withoutDigging(withoutMicrometeorites(withoutCold(withoutDust(habitat)))),
    designs,
  );
  const components = extraStructures.flatMap(
    (id) =>
      catalogue.structureTypes.find((type) => type.id === id)?.components ?? [],
  );
  return {
    ...actual,
    catalogue: {
      ...base,
      startingStock: [
        ...base.startingStock,
        ...components,
        { componentId: catalogue.maintenance.spareComponentId, count: 30 },
      ],
    },
  };
}
