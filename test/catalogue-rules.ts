import { resourceOutputs, type ExpeditionType } from "../src/catalogue";
import { LONG_GAME_END_EARTH_DAY } from "./long-game";
import {
  beatenDesigns,
  offerings,
  researchEndsOnEarthDay,
  type PacedCatalogue,
} from "./pacing-report";

// Rules that keep the data catalogue's content consistent as it grows, so that
// a bad addition fails with a clear reason and nobody has to replay the game
// to find it. `catalogue-rules.test.ts` holds the real catalogue to them. See
// docs/balancing.md.

/**
 * The parts of the data catalogue the rules read: the pacing report's, and the
 * types of Expedition, which a made-up catalogue may leave out.
 */
export type RuledCatalogue = PacedCatalogue & {
  readonly expeditions?: { readonly types: readonly ExpeditionType[] };
};

/** Something in the catalogue that breaks a rule. */
export interface Breach {
  readonly rule: RuleId;
  /** The id of what breaks it. */
  readonly item: string;
  /** Names the item and the rule, and says what is wrong. */
  readonly message: string;
}

export type RuleId =
  | "design-has-a-purpose"
  | "design-not-beaten"
  | "export-can-be-sold"
  | "bulk-resource-has-a-use"
  | "research-fits-the-campaign";

/** Something agreed to break a rule, and why. */
export interface Exemption {
  readonly rule: RuleId;
  readonly item: string;
  readonly reason: string;
}

/**
 * Where today's catalogue breaks a rule. Each is a decision: changing the
 * balance to meet the rule, or having the long-game play guide use the Design,
 * takes it off this list.
 */
export const exemptions: readonly Exemption[] = [
  {
    rule: "design-has-a-purpose",
    item: "survey-expeditions",
    reason:
      "Offers an Expedition for Science, and the old landing site Landmark, a real choice of what to send the Rover for, which the rule can't see as it counts only Structures and Launch items. The long game goes for water ice, and sends no Landmark: the skylight's and the crater rim's own Designs, the Buried Habitat and Cold-trap mining, are ones it uses for their Structures, so they break no rule.",
  },
  {
    rule: "design-has-a-purpose",
    item: "prospecting-expeditions",
    reason:
      "Offers an Expedition for metals or silicon, a real choice of what to send the Rover for, which the rule can't see as it counts only Structures and Launch items. The long game has its Plants make them.",
  },
  {
    rule: "design-has-a-purpose",
    item: "sample-return",
    reason:
      "Offers an Expedition for samples to sell as an Export, a real choice of what to send the Rover for, which the rule can't see as it counts only Structures and Launch items. The long game earns its Funding from its Plants.",
  },
  {
    rule: "design-has-a-purpose",
    item: "rovers",
    reason:
      "Ships more Rovers, so that more than one Expedition can be under way at once, a real choice of how many Robots to send off the map, which the rule can't see as it counts only Launch items that bring a resource. The reference Campaign and the long game keep to the one Rover the base starts with.",
  },
  {
    rule: "design-has-a-purpose",
    item: "water-electrolysis",
    reason:
      "Makes oxygen from water rather than from Regolith, a real choice the rule can't see, as the extraction plant also makes metals and silicon, so the two don't count as the same job. The long game runs the extraction plant instead.",
  },
  {
    rule: "design-has-a-purpose",
    item: "optical-telescopes",
    reason:
      "Earns a little Science at Night, on top of the Research Tasks, for a player who keeps power in hand. The long game gets through the Tech Tree without one; docs/balancing.md explains why it adds to research rather than replacing it.",
  },
  {
    rule: "design-has-a-purpose",
    item: "parking-areas",
    reason:
      "Keeps idle Machines and Rovers tidy and off the Habitat's network at Night. It is a convenience the long game doesn't need, as the Robot otherwise parks them beside the nearest powered Structure.",
  },
  {
    rule: "design-has-a-purpose",
    item: "decorations",
    reason:
      "Brings Structures that are there for how they look and what they mean, and do nothing, so the long game has no use for them and nothing else could do their job.",
  },
];

function breach(rule: RuleId, item: string, problem: string): Breach {
  return { rule, item, message: `${rule}: ${item} ${problem}` };
}

/**
 * Every Design brings something the long-game play guide uses or that offers a
 * choice: a job something from another Design does too.
 */
function designsWithoutAPurpose(
  catalogue: PacedCatalogue,
  designsUsed: readonly string[],
): Breach[] {
  const all = offerings(catalogue);
  return catalogue.designs
    .filter((design) => {
      if (designsUsed.includes(design.id)) return false;
      return !all.some(
        (offering) =>
          offering.designId === design.id &&
          all.some(
            (other) =>
              other.designId !== design.id && other.job === offering.job,
          ),
      );
    })
    .map((design) =>
      breach(
        "design-has-a-purpose",
        design.id,
        "brings nothing the long-game play guide uses, and offers no choice: nothing from another Design does the same job.",
      ),
    );
}

/** No Design is beaten outright by something at least as cheap. */
function designsBeaten(catalogue: PacedCatalogue): Breach[] {
  return beatenDesigns(catalogue).map(({ designId, beaten }) =>
    breach(
      "design-not-beaten",
      designId,
      `is beaten outright: ${beaten.map(({ thing, by }) => `${by} is at least as cheap and as good as ${thing}`).join("; ")}.`,
    ),
  );
}

/**
 * Every Export can be made by some Plant, or brought back by some type of
 * Expedition, and sold within the Return Mass.
 */
function exportsThatCantBeSold(catalogue: RuledCatalogue): Breach[] {
  return catalogue.exports.flatMap(
    ({ resourceId, priceMillionDollarsPerKilogram }) => {
      const made = catalogue.structureTypes.some((type) =>
        type.recipes?.some((recipe) =>
          resourceOutputs(recipe).some(
            (output) =>
              output.resource.kind === "bulk-resource" &&
              output.resource.resourceId === resourceId,
          ),
        ),
      );
      const broughtBack = (catalogue.expeditions?.types ?? []).some(
        (type) =>
          type.kind === "bulk-resource" && type.resourceId === resourceId,
      );
      const problems = [
        ...(made || broughtBack
          ? []
          : ["no Plant makes it, and no Expedition brings it back"]),
        ...(catalogue.lander.returnMassKilograms > 0
          ? []
          : ["the Lander has no Return Mass to carry it"]),
        ...(priceMillionDollarsPerKilogram > 0
          ? []
          : ["a full Return Mass of it sells for nothing"]),
      ];
      return problems.length > 0
        ? [
            breach(
              "export-can-be-sold",
              resourceId,
              `can't be sold: ${problems.join(", and ")}.`,
            ),
          ]
        : [];
    },
  );
}

/** Every bulk resource goes into some Plant, or is sold. */
function bulkResourcesWithoutAUse(catalogue: PacedCatalogue): Breach[] {
  return catalogue.bulkResources
    .filter(
      ({ id }) =>
        !catalogue.exports.some((sold) => sold.resourceId === id) &&
        !catalogue.structureTypes.some((type) =>
          type.recipes?.some((recipe) =>
            recipe.inputs.some(
              (input) =>
                input.resource.kind === "bulk-resource" &&
                input.resource.resourceId === id,
            ),
          ),
        ),
    )
    .map(({ id }) =>
      breach(
        "bulk-resource-has-a-use",
        id,
        "has no use: no Plant takes it in, and it isn't an Export.",
      ),
    );
}

/**
 * The Research Tasks, back to back from when the guide starts its first, finish
 * by the end of the long-game play guide, which fails if any is left undone.
 */
function researchPastTheEnd(catalogue: PacedCatalogue): Breach[] {
  const endsOn = researchEndsOnEarthDay(catalogue);
  return endsOn > LONG_GAME_END_EARTH_DAY
    ? [
        breach(
          "research-fits-the-campaign",
          "research-tasks",
          `finish on Earth Day ${endsOn.toFixed(1)}, back to back, past the long game's end on Earth Day ${LONG_GAME_END_EARTH_DAY}.`,
        ),
      ]
    : [];
}

/** Everything in a catalogue that breaks a rule, exempt or not. */
export function breaches(
  catalogue: RuledCatalogue,
  designsUsed: readonly string[],
): Breach[] {
  return [
    ...designsWithoutAPurpose(catalogue, designsUsed),
    ...designsBeaten(catalogue),
    ...exportsThatCantBeSold(catalogue),
    ...bulkResourcesWithoutAUse(catalogue),
    ...researchPastTheEnd(catalogue),
  ];
}

/**
 * What is wrong with a catalogue given its exemptions, as messages: each
 * breach with no exemption, and each exemption that no longer excuses a
 * breach, so that the list can't go stale.
 */
export function ruleFailures(
  catalogue: RuledCatalogue,
  designsUsed: readonly string[],
  agreed: readonly Exemption[],
): string[] {
  const found = breaches(catalogue, designsUsed);
  return [
    ...found
      .filter(
        ({ rule, item }) =>
          !agreed.some(
            (exemption) => exemption.rule === rule && exemption.item === item,
          ),
      )
      .map(({ message }) => message),
    ...agreed
      .filter(
        ({ rule, item }) =>
          !found.some((entry) => entry.rule === rule && entry.item === item),
      )
      .map(
        ({ rule, item }) =>
          `${rule}: ${item} is on the exemption list, but no longer breaks the rule. Take it off.`,
      ),
  ];
}
