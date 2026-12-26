import { describeExpeditionReward } from "./status-panel-expedition-text";
import { catalogue } from "../catalogue";
import { formatDepositFound } from "./deposits-text";
import { formatSiteFound } from "./observing-sites-text";
import {
  actAsks,
  actLabel,
  designLabel,
  launchItemLabel,
  milestoneLabel,
  type GameEvent,
  type ManifestLine,
  type RobotSnapshot,
  type RoverSnapshot,
  type StrikeTarget,
  findStructureType,
} from "../simulation";
import {
  formatCondition,
  formatDuration,
  formatKilogramAmount,
  formatKilograms,
  formatMillionDollars,
  formatScience,
  listInWords,
  plural,
} from "./format";
import { describeCause } from "./game-over-text";
import {
  componentInSentence,
  dismantlingReturn,
  formatComponents,
  formatExportLines,
  machineLabel,
  researchTaskLabel,
  resourceLabel,
  resourceRefLabel,
  robotLabel,
  roverLabel,
  stockLabel,
  structureLabel,
  subjectLabel,
  inSentence,
} from "./labels";

// What happened in each event, in words, for the notification list.

/** What cost a Greenhouse its round. */
const GREENHOUSE_ROUND_LOST = {
  water: "its round of growing lost for want of water",
  power: "its round of growing lost for want of power",
  "switched-off": "its round of growing given up, as it was switched off",
} as const;

const INFRARED_ROUND_LOST = {
  propellant: "its round of observing lost for want of propellant",
  power: "its round of observing lost for want of power",
  light: "its round of observing lost to a light within its dark radius",
  "switched-off": "its round of observing given up, as it was switched off",
} as const;

const RADIO_ROUND_LOST = {
  power: "its round of its survey lost for want of power",
  plant: "its round of its survey lost to a Plant within its quiet radius",
} as const;

/**
 * Says what happened in an event, for the notification list, for example
 * "Night has fallen". Given the base's Robots, it says which Robot an
 * event is about when there are several, as the Base panel names them;
 * otherwise it just says "Robot".
 */
export function formatEvent(
  event: GameEvent,
  robots: readonly Pick<RobotSnapshot, "id">[] = [],
  rovers: readonly Pick<RoverSnapshot, "id">[] = [],
): string {
  switch (event.kind) {
    case "night-started":
      return "Night has fallen";
    case "daylight-started":
      return "Daylight has come";
    case "lights-switched-off":
      return "Lights switching off to save power, so the battery banks carry the rest of the base through the Night";
    case "workshop-unit-completed":
      return `Workshop delivered 1 ${componentInSentence(event.componentId)} to the Stockpile. ${event.remaining ? `${event.remaining} left.` : "Order complete."}`;
    case "construction-completed":
      return `${structureLabel(event.structureTypeId)} commissioned`;
    case "structure-dismantled": {
      const recovered = dismantlingReturn(event.structureTypeId);
      return recovered === undefined
        ? `${structureLabel(event.structureTypeId)} dismantled`
        : `${structureLabel(event.structureTypeId)} dismantled, ${recovered} back in the base's stock`;
    }
    case "life-support-warning":
      return `${stockLabel(event.stockId)} will run out in ${formatDuration(event.minutesUntilEmpty)}`;
    case "habitat-power-warning":
      return `Habitat power will fail in ${formatDuration(event.minutesUntilPowerLost)}`;
    case "radiation-dose-warning":
      return `Radiation Dose will reach the limit in ${formatDuration(event.minutesUntilLimit)}`;
    case "solar-particle-event-warning":
      return `Solar Particle Event coming in ${formatDuration(event.startsAtMinute - event.atMinute)}, lasting ${formatDuration(event.endsAtMinute - event.startsAtMinute)}`;
    case "solar-particle-event-started":
      return `Solar Particle Event under way, for ${formatDuration(event.endsAtMinute - event.atMinute)}`;
    case "solar-particle-event-ended":
      return "Solar Particle Event over";
    case "milestone-reached":
      return `Milestone reached: ${milestoneLabel(event.milestoneId)}`;
    case "act-started":
      return `${actLabel(event.actId)} begins. ${actAsks(event.actId)}`;
    case "lander-took-off":
      return event.exports.length === 0
        ? "Lander took off for Earth"
        : `Lander took off for Earth with ${formatExportLines(event.exports)}`;
    case "lander-reached-earth":
      return event.sold.length === 0
        ? "Lander reached Earth for turnaround"
        : `Lander reached Earth for turnaround, and sold ${formatExportLines(event.sold)} for ${formatMillionDollars(event.earnedMillionDollars)}`;
    case "crew-danger":
    case "project-completed":
    case "crew-warning":
    case "crew-travel":
      return event.message;
    case "lander-left-earth":
      return event.chargedMillionDollars === 0
        ? "Lander left Earth for the Moon, with nothing aboard"
        : `Lander left Earth for the Moon; the Launch cost ${formatMillionDollars(event.chargedMillionDollars)}`;
    case "lander-landed":
      return event.delivered.length === 0
        ? "Lander landed"
        : `Lander landed with ${formatManifestLines(event.delivered)}`;
    case "lost-on-landing":
      return `The base had no room for ${formatKilogramAmount(event.kilograms)} kg of the ${stockLabel(event.stockId).toLowerCase()} the Lander brought, and it was lost`;
    case "storage-tank-lost":
      return event.cause === "broken"
        ? `${structureLabel(event.structureTypeId)} is Broken, and the ${formatKilogramAmount(event.kilograms)} kg of ${resourceRefLabel(event.resource).toLowerCase()} it held was lost`
        : `${structureLabel(event.structureTypeId)} is being taken apart, and the ${formatKilogramAmount(event.kilograms)} kg of ${resourceRefLabel(event.resource).toLowerCase()} with no room left was lost`;
    case "storage-tank-without-power":
      return `${structureLabel(event.structureTypeId)} has no power, and loses what it holds until it has or Daylight comes`;
    case "lander-unloaded":
      return `Robot unloaded the Lander: ${formatComponents(event.components)} now in the base's stock`;
    case "lander-loaded":
      return `Robot loaded the Lander: ${formatExportLines(event.exports)} now aboard`;
    case "plume-ejecta-damage":
      return `Plume Ejecta wore down ${listInWords(
        event.damaged.map(
          (damage) =>
            `the ${inSentence(structureLabel(damage.structureTypeId))} to ${formatCondition(damage.conditionPercent)}`,
        ),
      )}`;
    case "structure-broken":
      return `${structureLabel(event.structureTypeId)} is Broken, and has stopped working until the Robot repairs it`;
    case "machine-broken":
      return `${machineLabel(event.machineTypeId)} is Broken, and has stopped where it stood until the Robot repairs it`;
    case "rover-broken":
      return `${roverLabel(event.roverId, rovers)} is Broken, and has stopped where it stood until the Robot repairs it`;
    case "maintenance-needed":
      return `${subjectLabel(event.target)} needs Maintenance: ${listInWords([
        ...(event.restoresCondition
          ? [`Condition down to ${formatCondition(event.conditionPercent)}`]
          : []),
        ...(event.cleans
          ? [`Dust coating up to ${Math.round(event.dustCoatingPercent)}%`]
          : []),
      ])}; the Robot will ${listInWords([
        ...(event.restoresCondition ? ["repair"] : []),
        ...(event.cleans ? ["clean"] : []),
      ])} it by itself${event.restoresCondition ? ", using spare Components" : ""}`;
    case "maintenance-completed":
      if (event.screenInstalled)
        return `${subjectLabel(event.target)} fitted with a dust screen using 1 spare Component`;
      return `${subjectLabel(event.target)} maintained: ${listInWords([
        ...(event.spareComponents > 0
          ? [
              `back to 100% Condition, using ${plural(event.spareComponents, "spare Component")}`,
            ]
          : []),
        ...(event.cleaned ? ["cleaned of Dust"] : []),
      ])}`;
    case "robot-self-repair-started":
      return event.makeshift
        ? `${robotLabel(event.robotId, robots)} at ${formatCondition(event.conditionPercent)} Condition, going to the ${event.home === "habitat" ? "Habitat" : "Lander"} for a makeshift repair: there aren't enough spare Components`
        : `${robotLabel(event.robotId, robots)} at ${formatCondition(event.conditionPercent)} Condition, going to repair itself at the ${event.home === "habitat" ? "Habitat" : "Lander"}`;
    case "robot-repaired":
      return event.spareComponents > 0
        ? `${robotLabel(event.robotId, robots)} repaired itself, back to ${formatCondition(event.conditionPercent)}, using ${plural(event.spareComponents, "spare Component")}`
        : `${robotLabel(event.robotId, robots)} made a makeshift repair, back to ${formatCondition(event.conditionPercent)}, and works on slowly`;
    case "robot-arrived":
      return `${robots.length > 1 ? robotLabel(event.robotId, robots) : "A Robot"} has arrived from Earth, and is ready for work at the stockpile`;
    case "expedition-left":
      return `Expedition left the map, back in ${formatDuration(event.returnsAtMinute - event.atMinute)}`;
    case "expedition-returned": {
      if (event.bonus)
        return (
          "Expedition back with " +
          describeExpeditionReward({
            kind: "bulk-resource",
            resourceId: event.resourceId,
            kilograms: event.kilograms,
            bonus: event.bonus,
          })
        );
      const back = `Expedition back with ${formatKilograms(event.kilograms)} of ${resourceLabel(event.resourceId).toLowerCase()}, now in the base's stock`;
      return event.depositKindId === undefined
        ? back
        : `${back}. It ${formatDepositFound(event.depositKindId)}. The Expeditions screen shows it on the map`;
    }
    case "launch-items-retired":
      return `No longer made, so off the Launch manifest: ${event.itemIds
        .map((id) => {
          const item = catalogue.launch.items.find(
            (candidate) => candidate.id === id,
          );
          return item === undefined ? id : launchItemLabel(item);
        })
        .join(", ")}. Choose their replacements on it`;
    case "survey-returned": {
      const back = "Survey back, earning " + String(event.science) + " Science";
      const found = [];
      if (event.observingSiteKindId !== undefined)
        found.push(formatSiteFound(event.observingSiteKindId));
      if (event.depositKindId !== undefined)
        found.push(formatDepositFound(event.depositKindId));
      if (!found.length) return back;
      return (
        back +
        ", and " +
        found.join(". It also ") +
        ". The Expeditions screen shows " +
        (found.length === 1 ? "it" : "both") +
        " on the map"
      );
    }
    case "outpost-paid":
    case "outpost-delivered": {
      const paid = [
        ...(event.funding ? [formatMillionDollars(event.funding)] : []),
        ...(event.science ? [formatScience(event.science)] : []),
      ];
      if (event.kind === "outpost-paid")
        return `${event.label} earned ${listInWords(paid)} for a supplied period`;
      return `${event.label}: ${event.stage} complete${paid.length ? ", earned " + listInWords(paid) : ""}`;
    }
    case "landmark-surveyed": {
      const label =
        catalogue.expeditions.types.find(({ id }) => id === event.typeId)
          ?.label ?? event.typeId;
      const from = `Expedition back from the ${inSentence(label)}`;
      const { reward } = event;
      return reward.kind === "science"
        ? `${from}, earning ${formatScience(reward.science)}. The Landmark is surveyed`
        : `${from} with ${reward.count} ${componentInSentence(reward.componentId)}${reward.count === 1 ? "" : "s"}, now in the base's stock. The Landmark is surveyed`;
    }
    case "expedition-called-off":
      return "Expedition called off: the Rover is Broken";
    case "research-task-completed":
      return `${researchTaskLabel(event.researchTaskId)} complete, earning ${formatScience(event.science)}`;
    case "research-task-started":
      return `${researchTaskLabel(event.researchTaskId)} started from the queue`;
    case "food-harvested":
      return `Food harvest: ${Number(event.kept.toFixed(2))} kg stored, ${Number(event.lost.toFixed(2))} kg lost to overflow.`;
    case "greenhouse-round-completed":
      return `${structureLabel(event.structureTypeId)}: a round of growing complete, earning ${formatScience(event.science)}`;
    case "greenhouse-round-lost":
      return `${structureLabel(event.structureTypeId)}: ${GREENHOUSE_ROUND_LOST[event.reason]}. It starts a new one by itself`;
    case "infrared-round-completed":
      return `${surveyLabel(event.structureTypeId)}: a round of observing complete, earning ${formatScience(event.science)}`;
    case "infrared-round-lost":
      return `${structureLabel(event.structureTypeId)}: ${INFRARED_ROUND_LOST[event.reason]}. It starts a new one by itself`;
    case "radio-round-completed":
      return `${radioSurveyLabel(event.structureTypeId)}: a round complete, earning ${formatScience(event.science)}`;
    case "radio-round-lost":
      return `${structureLabel(event.structureTypeId)}: ${RADIO_ROUND_LOST[event.reason]}. It starts a new one by itself`;
    case "observing-round-completed":
      return `${catalogue.observingProgramme.label}: a round of observing complete, earning ${formatScience(event.science)}`;
    case "mass-driver-section-installed":
      return `Mass driver section ${event.sections} installed`;
    case "mass-driver-shipment-ordered":
      return `Mass driver shipment ordered · ${formatKilogramAmount(event.kilograms)} kg of metals for the orbital fabricator`;
    case "mass-driver-shipment-paid":
      return `Orbital fabricator paid ${formatMillionDollars(event.earnedMillionDollars)} for the mass driver shipment`;
    case "tanker-refuelled":
      return `Orbital refuelling: sold ${formatKilogramAmount(event.kilograms)} kg of propellant for ${formatMillionDollars(event.earnedMillionDollars)}`;
    case "design-unlocked":
      return `${designLabel(event.designId)} unlocked, for ${formatScience(event.science)}`;
    case "self-sufficiency-gained":
      return `The base is now self-sufficient in ${selfSufficiencySubject(event.stockId)}`;
    case "self-sufficiency-lost":
      return `The base is no longer self-sufficient in ${selfSufficiencySubject(event.stockId)}`;
    case "spare-components-warning":
      return `Spare Components will run out in ${formatDuration(event.minutesUntilEmpty)}, with ${event.inStock} in stock`;
    case "micrometeorite-strike":
      return `Micrometeorite struck ${strikeTargetLabel(event.target, robots, rovers)}, leaving it at ${formatCondition(event.conditionPercent)} Condition`;
    case "mission-director-died":
      return `The Mission Director has died: ${describeCause(event.cause)}`;
  }
}

/**
 * Lists what a Launch brings the way a sentence would, for example "2 ×
 * Solar panel and 1 × Oxygen, 25 kg".
 */
function formatManifestLines(lines: readonly ManifestLine[]): string {
  return listInWords(
    lines.map(({ itemId, count }) => {
      const item = catalogue.launch.items.find(
        (candidate) => candidate.id === itemId,
      );
      return `${count} × ${item === undefined ? itemId : launchItemLabel(item)}`;
    }),
  );
}

/** What the base is or isn't self-sufficient in, for a sentence. */
function selfSufficiencySubject(stockId: string): string {
  return stockId === catalogue.maintenance.spareComponentId
    ? "spare Components"
    : stockLabel(stockId).toLowerCase();
}

/**
 * Names what a Micrometeorite struck, for example "the solar array", "the
 * Robot", or "Robot 2" when there are several.
 */
function strikeTargetLabel(
  target: StrikeTarget,
  robots: readonly Pick<RobotSnapshot, "id">[],
  rovers: readonly Pick<RoverSnapshot, "id">[],
): string {
  switch (target.kind) {
    case "structure":
      return `the ${inSentence(structureLabel(target.structureTypeId))}`;
    case "machine":
      return `the ${machineLabel(target.machineTypeId).toLowerCase()}`;
    case "rover":
      return rovers.length > 1
        ? roverLabel(target.roverId, rovers)
        : `the ${catalogue.rover.label}`;
    case "robot":
      return robots.length > 1
        ? robotLabel(target.robotId, robots)
        : "the Robot";
  }
}

/** The name of the survey a type of infrared telescope observes for. */
function surveyLabel(structureTypeId: string): string {
  return (
    findStructureType(structureTypeId)?.observingRounds?.label ??
    structureLabel(structureTypeId)
  );
}

/** The name of the survey a type of radio telescope array works on. */
function radioSurveyLabel(structureTypeId: string): string {
  return (
    findStructureType(structureTypeId)?.radioArray?.label ??
    structureLabel(structureTypeId)
  );
}
