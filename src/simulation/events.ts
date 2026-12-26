import type { ComponentCount, LandmarkReward, ResourceRef } from "../catalogue";
import type { ExportLine } from "./exports";
import type { ManifestLine } from "./launch-manifest";
import type { MaintenanceSubject } from "./maintenance";
import type { StrikeTarget } from "./micrometeorites";
import type { PlumeEjectaDamage } from "./plume-ejecta";

/** What cost a Greenhouse its round. */
export type GreenhouseRoundLoss = "water" | "power" | "switched-off";

/** What an infrared telescope lost its round to. */
export type InfraredRoundLoss =
  "propellant" | "power" | "light" | "switched-off";

/** What a radio telescope array lost its round to. */
export type RadioRoundLoss = "power" | "plant";

/**
 * A notable event in the Campaign. "Advance to next event" runs the
 * simulation until one of these happens.
 */
export type GameEvent =
  | {
      readonly kind: "mass-driver-section-installed";
      readonly structureId: string;
      readonly atMinute: number;
      readonly sections: number;
    }
  | {
      readonly kind: "mass-driver-shipment-ordered";
      readonly structureId: string;
      readonly atMinute: number;
      readonly kilograms: number;
    }
  | {
      readonly kind: "mass-driver-shipment-paid";
      readonly structureId: string;
      readonly atMinute: number;
      readonly earnedMillionDollars: number;
    }
  | {
      readonly kind: "outpost-paid";
      readonly atMinute: number;
      readonly label: string;
      readonly science: number;
      readonly funding: number;
    }
  | {
      readonly kind: "outpost-delivered";
      readonly atMinute: number;
      readonly label: string;
      readonly stage: string;
      readonly science: number;
      readonly funding: number;
    }
  | {
      readonly kind: "tanker-refuelled";
      readonly atMinute: number;
      readonly kilograms: number;
      readonly earnedMillionDollars: number;
    }
  | {
      readonly kind: "workshop-unit-completed";
      readonly componentId: string;
      readonly remaining: number;
      readonly atMinute: number;
    }
  | {
      readonly kind: "food-harvested";
      readonly structureId: string;
      readonly atMinute: number;
      readonly kept: number;
      readonly lost: number;
    }
  | {
      readonly kind:
        "crew-travel" | "crew-danger" | "crew-warning" | "project-completed";
      readonly atMinute: number;
      readonly message: string;
    }
  | { readonly kind: "night-started"; readonly atMinute: number }
  | { readonly kind: "daylight-started"; readonly atMinute: number }
  | {
      /**
       * Lights on a power network have started switching themselves off at
       * Night, to keep the energy stored for everything else on it.
       */
      readonly kind: "lights-switched-off";
      readonly atMinute: number;
      /** The lights that switched off in the game-minute. */
      readonly structureIds: readonly string[];
    }
  | {
      readonly kind: "construction-completed";
      readonly atMinute: number;
      /** The id of the newly commissioned Structure. */
      readonly structureId: string;
      readonly structureTypeId: string;
    }
  | {
      /** A Structure has been taken apart and its recovered Components are back in stock. */
      readonly kind: "structure-dismantled";
      readonly atMinute: number;
      readonly structureId: string;
      readonly structureTypeId: string;
    }
  | {
      /** A life support stock has fallen to one of the warning levels set in the data catalogue. */
      readonly kind: "life-support-warning";
      readonly atMinute: number;
      readonly stockId: string;
      /** Game-minutes until it runs out, at the rate it is being used up. */
      readonly minutesUntilEmpty: number;
    }
  | {
      /**
       * The time until the Habitat the Mission Director lives in loses power
       * has fallen to one of the warning levels set in the data catalogue.
       */
      readonly kind: "habitat-power-warning";
      readonly atMinute: number;
      readonly habitatId: string;
      /** Game-minutes until it loses power, as things stand. */
      readonly minutesUntilPowerLost: number;
    }
  | {
      /**
       * The time until the Mission Director's Radiation Dose reaches the
       * limit has fallen to one of the warning levels set in the data
       * catalogue.
       */
      readonly kind: "radiation-dose-warning";
      readonly atMinute: number;
      /** Game-minutes until it reaches the limit, at the rate it is rising. */
      readonly minutesUntilLimit: number;
    }
  | {
      /** A Solar Particle Event will start in the warning time set in the data catalogue. */
      readonly kind: "solar-particle-event-warning";
      readonly atMinute: number;
      readonly startsAtMinute: number;
      readonly endsAtMinute: number;
    }
  | {
      /** A Solar Particle Event has started, multiplying the dose rate where the Mission Director lives. */
      readonly kind: "solar-particle-event-started";
      readonly atMinute: number;
      readonly endsAtMinute: number;
    }
  | {
      /** A Solar Particle Event has ended, and the dose rate is back to usual. */
      readonly kind: "solar-particle-event-ended";
      readonly atMinute: number;
    }
  | {
      /** The Lander has taken off for Earth, with the Exports aboard. */
      readonly kind: "lander-took-off";
      readonly atMinute: number;
      /**
       * The Exports aboard as it took off: from the landing site, those that
       * went aboard from the base's stock as it did; from a landing pad,
       * those the Robot put aboard. None if there were none to load.
       */
      readonly exports: readonly ExportLine[];
    }
  | {
      /**
       * The Lander has arrived on Earth for turnaround, and the Exports
       * aboard have been sold, raising the Funding.
       */
      readonly kind: "lander-reached-earth";
      readonly atMinute: number;
      /** The Exports sold, in catalogue order: none if nothing was aboard. */
      readonly sold: readonly ExportLine[];
      /** The Funding they earned. */
      readonly earnedMillionDollars: number;
    }
  | {
      /** The Lander has left Earth for the Moon, with the Launch manifest paid for and locked. */
      readonly kind: "lander-left-earth";
      readonly atMinute: number;
      /** The Funding the Launch cost: nothing if the manifest was empty. */
      readonly chargedMillionDollars: number;
    }
  | {
      /**
       * The Lander has landed at the base, and its oxygen and water have
       * joined the life support stocks. Its Components have joined the
       * base's stock too, unless it landed on a landing pad, where they stay
       * aboard for the Robot to unload.
       */
      readonly kind: "lander-landed";
      readonly atMinute: number;
      /** Everything on the Launch manifest it brought, in catalogue order. */
      readonly delivered: readonly ManifestLine[];
    }
  | {
      /**
       * The Lander brought more of a life support stock than the base has room
       * for, and what didn't fit was lost.
       */
      readonly kind: "lost-on-landing";
      readonly atMinute: number;
      readonly stockId: string;
      readonly kilograms: number;
    }
  | {
      /**
       * A storage tank stopped holding its share of a stock: it went Broken, and
       * its share was lost, or the Robot started taking it apart, and what no
       * longer fitted was lost.
       */
      readonly kind: "storage-tank-lost";
      readonly atMinute: number;
      readonly structureTypeId: string;
      readonly resource: ResourceRef;
      readonly cause: "broken" | "dismantled";
      readonly kilograms: number;
    }
  | {
      /**
       * A storage tank had no power at Night, with power the game-minute before,
       * so that what it holds has started to go.
       */
      readonly kind: "storage-tank-without-power";
      readonly atMinute: number;
      readonly structureId: string;
      readonly structureTypeId: string;
    }
  | {
      /** The Robot has carried the cargo of the Lander, landed on a landing pad, to the stockpile. */
      readonly kind: "lander-unloaded";
      readonly atMinute: number;
      /** The Components that joined the base's stock. */
      readonly components: readonly ComponentCount[];
    }
  | {
      /** The Robot has carried the Exports to load from the stockpile aboard the Lander, standing on a landing pad. */
      readonly kind: "lander-loaded";
      readonly atMinute: number;
      /** The Exports it put aboard. */
      readonly exports: readonly ExportLine[];
    }
  | {
      /** The Lander's take-off or landing has blasted Plume Ejecta over Structures, wearing down their Condition. */
      readonly kind: "plume-ejecta-damage";
      readonly atMinute: number;
      /** Every Structure worn down, in the order they were commissioned. */
      readonly damaged: readonly PlumeEjectaDamage[];
    }
  | {
      /** A Structure's Condition has reached 0%: it is Broken, and stops working. */
      readonly kind: "structure-broken";
      readonly atMinute: number;
      readonly structureId: string;
      readonly structureTypeId: string;
    }
  | {
      /**
       * A Machine's Condition has reached 0%: it is Broken, has stopped
       * where it stood and has given up any stage of Construction it was
       * carrying out.
       */
      readonly kind: "machine-broken";
      readonly atMinute: number;
      readonly machineId: string;
      readonly machineTypeId: string;
    }
  | {
      /**
       * A Rover's Condition has reached 0%: it is Broken, has stopped where
       * it stood, and can't be driven until it has been maintained.
       */
      readonly kind: "rover-broken";
      readonly atMinute: number;
      readonly roverId: string;
    }
  | {
      /**
       * The Condition of a Structure, Machine or Rover has fallen below the
       * Maintenance threshold set in the data catalogue, or a solar array's
       * Dust coating has passed the threshold for cleaning, and a
       * Maintenance Work Order has been raised for it.
       */
      readonly kind: "maintenance-needed";
      readonly atMinute: number;
      readonly target: MaintenanceSubject;
      readonly conditionPercent: number;
      /** Always 0% for anything but a solar array. */
      readonly dustCoatingPercent: number;
      /** Whether it is to restore the Structure's Condition, as things stand. */
      readonly restoresCondition: boolean;
      /** Whether it is to clean the Dust coating off a solar array. */
      readonly cleans: boolean;
    }
  | {
      /**
       * The Robot has finished Maintenance on a Structure, Machine or Rover,

       * bringing its Condition back to 100% if it used spare Components, so
       * that something Broken works again, and cleaning the Dust coating
       * off a solar array if it cleaned it.
       */
      readonly kind: "maintenance-completed";
      readonly atMinute: number;
      readonly target: MaintenanceSubject;
      /** The spare Components it used up: none if it only cleaned. */
      readonly spareComponents: number;
      readonly cleaned: boolean;
      readonly screenInstalled?: boolean;
      readonly assisted?: boolean;
    }
  | {
      /**
       * A Robot's Condition has fallen below the threshold set in the data
       * catalogue, and it has stopped what it was doing to repair itself
       * where the Mission Director lives.
       */
      readonly kind: "robot-self-repair-started";
      readonly atMinute: number;
      readonly robotId: string;
      readonly conditionPercent: number;
      /** Where it is going to repair itself. */
      readonly home: "habitat" | "lander";
      /** Whether it will be a makeshift repair, for want of spare Components. */
      readonly makeshift: boolean;
    }
  | {
      /**
       * A Robot has repaired itself, back to 100% with spare Components or,
       * with none, to the makeshift level set in the data catalogue, and
       * takes up its Work Order again.
       */
      readonly kind: "robot-repaired";
      readonly atMinute: number;
      readonly robotId: string;
      readonly conditionPercent: number;
      /** The spare Components it used up: none for a makeshift repair. */
      readonly spareComponents: number;
    }
  | {
      /**
       * A Robot a Launch brought has climbed down from the Lander and
       * walked to the stockpile, and is ready for work.
       */
      readonly kind: "robot-arrived";
      readonly atMinute: number;
      readonly robotId: string;
    }
  | {
      /** A Micrometeorite has struck, without warning, wearing down what it hit. */
      readonly kind: "micrometeorite-strike";
      readonly atMinute: number;
      readonly target: StrikeTarget;
      /** The Condition it left what it hit with. */
      readonly conditionPercent: number;
    }
  | {
      /**
       * The time until the base's spare Components run out, at the current
       * rate of wear, has fallen to one of the warning levels set in the
       * data catalogue.
       */
      readonly kind: "spare-components-warning";
      readonly atMinute: number;
      readonly inStock: number;
      readonly minutesUntilEmpty: number;
    }
  | {
      /** An Expedition has driven off the map, to come back at the given game-minute. */
      readonly kind: "expedition-left";
      readonly atMinute: number;
      readonly returnsAtMinute: number;
    }
  | {
      /**
       * An Expedition is over: the Robot has unloaded what it brought back
       * at the stockpile, where it joins the base's stock.
       */
      readonly kind: "expedition-returned";
      readonly bonus?: LandmarkReward;
      readonly atMinute: number;
      readonly resourceId: string;
      readonly kilograms: number;
      /** The kind of Deposit it found, if it found one. */
      readonly depositKindId: string | undefined;
    }
  | {
      /** A Design has replaced these items, so they have come off the manifest. */
      readonly kind: "launch-items-retired";
      readonly atMinute: number;
      readonly itemIds: readonly string[];
    }
  | {
      /** A survey is over: the Robot has handed over what it found, for Science. */
      readonly kind: "survey-returned";
      readonly depositKindId: string | undefined;
      readonly atMinute: number;
      readonly science: number;
      /** The kind of observing site it found, if it found one. */
      readonly observingSiteKindId: string | undefined;
    }
  | {
      /**
       * An Expedition to a Landmark is over: the Robot has handed over what it
       * found, or unloaded what it salvaged into the base's stock, and the
       * Landmark is surveyed.
       */
      readonly kind: "landmark-surveyed";
      readonly atMinute: number;
      /** The Landmark's type of Expedition, in the data catalogue. */
      readonly typeId: string;
      readonly reward: LandmarkReward;
    }
  | {
      /** The Rover was Broken before the Robot could drive it off, so the Expedition is off. */
      readonly kind: "expedition-called-off";
      readonly atMinute: number;
    }
  | {
      /**
       * The first Research Task in the queue has started by itself, as the one
       * before it completed.
       */
      readonly kind: "research-task-started";
      readonly atMinute: number;
      readonly researchTaskId: string;
    }
  | {
      /**
       * A Research Task has run its length and is complete: the Science it
       * pays has been added to the base's, and it can't run again.
       */
      readonly kind: "research-task-completed";
      readonly atMinute: number;
      readonly researchTaskId: string;
      /** The Science it earned. */
      readonly science: number;
    }
  | {
      /**
       * The base's telescopes have observed a whole round of the observing
       * programme, the standing Research Task: the Science it pays has been
       * added to the base's, and the next round has begun.
       */
      readonly kind: "observing-round-completed";
      readonly atMinute: number;
      /** The Science it earned. */
      readonly science: number;
    }
  | {
      /**
       * A Greenhouse has grown a whole round: the Science it pays has been added
       * to the base's, and its next round has begun.
       */
      readonly kind: "greenhouse-round-completed";
      readonly atMinute: number;
      readonly structureId: string;
      /** Which type it is, a Greenhouse or a growing hall, for its name. */
      readonly structureTypeId: string;
      /** The Science it earned. */
      readonly science: number;
    }
  | {
      /**
       * A Greenhouse has lost what it had grown of its round, for want of water
       * or power, or as the player switched it off. It says nothing of a round
       * only just begun, so that a base short of water isn't told so every hour.
       */
      readonly kind: "greenhouse-round-lost";
      readonly atMinute: number;
      readonly structureId: string;
      /** Which type it is, a Greenhouse or a growing hall, for its name. */
      readonly structureTypeId: string;
      readonly reason: GreenhouseRoundLoss;
    }
  | {
      /**
       * An infrared telescope has observed a whole round of its survey: the
       * Science it pays has been added to the base's, and its next round has begun.
       */
      readonly kind: "infrared-round-completed";
      readonly atMinute: number;
      readonly structureId: string;
      readonly structureTypeId: string;
      /** The Science it earned. */
      readonly science: number;
    }
  | {
      /**
       * An infrared telescope has lost what it had observed of its round, for want
       * of propellant or power, as a lit Structure stands within its dark radius,
       * or as the player switched it off. It says nothing of a round only just
       * begun, as a Greenhouse doesn't.
       */
      readonly kind: "infrared-round-lost";
      readonly atMinute: number;
      readonly structureId: string;
      readonly structureTypeId: string;
      readonly reason: InfraredRoundLoss;
    }
  | {
      /**
       * A radio telescope array has done a whole round of its survey: the Science
       * it pays has been added to the base's, and its next round has begun.
       */
      readonly kind: "radio-round-completed";
      readonly atMinute: number;
      readonly structureId: string;
      readonly structureTypeId: string;
      /** The Science it earned. */
      readonly science: number;
    }
  | {
      /**
       * A radio telescope array has lost what it had done of its round, for want
       * of power or as a Plant stands within its quiet radius. It says nothing of
       * a round no more than an hour old.
       */
      readonly kind: "radio-round-lost";
      readonly atMinute: number;
      readonly structureId: string;
      readonly structureTypeId: string;
      readonly reason: RadioRoundLoss;
    }
  | {
      /**
       * The player has unlocked a Design in the Tech Tree, for the Science
       * it cost. Unlocking happens at once, so it comes back from the
       * command, not from advancing the Campaign.
       */
      readonly kind: "design-unlocked";
      readonly atMinute: number;
      readonly designId: string;
      /** The Science it cost. */
      readonly science: number;
    }
  | {
      /**
       * The base has become self-sufficient in a life support stock
       * ("self-sufficiency-gained"): over the data catalogue's window, its
       * Plants made at least as much as the Mission Director used; or it
       * has ceased to be ("self-sufficiency-lost").
       */
      readonly kind: "self-sufficiency-gained" | "self-sufficiency-lost";
      readonly atMinute: number;
      readonly stockId: string;
    }
  | {
      /**
       * A Milestone's condition has held for the first time, and it is
       * reached for good.
       */
      readonly kind: "milestone-reached";
      readonly atMinute: number;
      readonly milestoneId: string;
    }
  | {
      /**
       * Reaching a Milestone has moved the current Act on: the earliest
       * Milestone not reached is now in a later Act, or none is left.
       */
      readonly kind: "act-started";
      readonly atMinute: number;
      readonly actId: string;
    }
  | {
      /** The Mission Director has died, which ends the Campaign. */

      readonly kind: "mission-director-died";
      readonly atMinute: number;
      readonly cause: DeathCause;
    };

/** How the Mission Director died. */
export type DeathCause =
  | {
      readonly kind: "ran-out";
      /** The life support stock that ran out. */
      readonly stockId: string;
    }
  | {
      /** The Habitat they lived in lost power. */
      readonly kind: "habitat-power-failed";
      readonly habitatId: string;
    }
  | {
      /** Their Radiation Dose reached the limit. */
      readonly kind: "radiation-dose-limit";
    };
