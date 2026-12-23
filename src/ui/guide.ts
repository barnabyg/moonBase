import { careAdvice } from "./medical-care";
import { catalogue, resourceOutputs, type ResourceRef } from "../catalogue";
import {
  depositName,
  formatDepositGain,
  plantsSuited,
  whileItRunsFor,
} from "./deposits-text";
import { formatSiteSpeedUp, siteName } from "./observing-sites-text";
import {
  designLabel,
  expeditionReward,
  reserveKilograms,
  isPlannedAsItself,
  type Snapshot,
} from "../simulation";
import { describeExpeditionReward } from "./status-panel-expedition-text";
import {
  describeBuild,
  describeComponentUse,
  describeMassDriver,
  describeStructure,
  describeUnlocks,
  designOf,
  formatHours,
} from "./describe";
import { objective } from "./milestone-guidance";
import { setText } from "./dom";
import {
  formatMillionDollars,
  formatScience,
  listInWords,
  plural,
} from "./format";
import {
  inSentence,
  machineLabel,
  resourceLabel,
  resourceRefLabel,
  stockLabel,
  structureLabel,
} from "./labels";
import { describePriceFalls, formatLaunchItem } from "./launch-manifest-text";
import { describeDesignState } from "./tech-tree-text";
import { createScreen } from "./screen";

export interface GuideScreen {
  open(): void;
  update(snapshot: Snapshot): void;
}

/** What the Guide says of the limit on propellant, from the data catalogue's figures. */
/**
 * What the Guide says of the dug resource's limit, and of a Plant that digs it
 * and a storage tank that holds more of it, if the data catalogue has them.
 */
function dugStorage(): string[] {
  const { digging } = catalogue;
  const isDug = (resource: ResourceRef) =>
    resource.kind === "bulk-resource" &&
    resource.resourceId === digging.resourceId;
  const label = resourceLabel(digging.resourceId);
  const bin = catalogue.structureTypes.find(
    ({ storageTank }) =>
      storageTank !== undefined && isDug(storageTank.resource),
  );
  const digger = catalogue.structureTypes.find(({ recipes }) =>
    recipes?.some(
      (recipe) =>
        recipe.inputs.length === 0 &&
        resourceOutputs(recipe).some((output) => isDug(output.resource)),
    ),
  );
  const recipe = digger?.recipes?.[0];
  const rate =
    recipe === undefined
      ? undefined
      : resourceOutputs(recipe)[0]?.kilogramsPerHour;
  return [
    `The heap holds ${digging.fullKilograms} kg of ${label}, and the status panel shows it against that limit.${
      bin?.storageTank === undefined
        ? ""
        : ` A ${inSentence(bin.label)} (the ${designLabel(bin.designId)} Design) adds ${bin.storageTank.kilograms} kg. It needs no power or cable, and the ${inSentence(machineLabel(digging.machineTypeId))} digs to fill it, starting and topping up as far below the raised limit as it would below the heap's.`
    }${
      digger === undefined || rate === undefined
        ? ""
        : ` A ${inSentence(digger.label)} (the same Design) digs ${rate} kg an hour by itself, a Plant like any other: it runs on power to spare, at Night too, so it can keep the Plants supplied while the ${inSentence(machineLabel(digging.machineTypeId))} is parked, and it waits once the ${label} is at its limit.`
    }`,
  ];
}

function propellantStorage(): string[] {
  const holds = catalogue.structureTypes.find(
    ({ ownStorage }) => ownStorage !== undefined,
  )?.ownStorage;
  const tank = catalogue.structureTypes.find(
    ({ storageTank }) =>
      holds !== undefined &&
      storageTank !== undefined &&
      storageTank.resource.kind === "bulk-resource" &&
      holds.resource.kind === "bulk-resource" &&
      storageTank.resource.resourceId === holds.resource.resourceId,
  )?.storageTank;
  if (holds === undefined || tank === undefined) return [];
  return [
    `Propellant has a limit as well: a propellant plant of either size holds ${holds.kilograms} kg, and a propellant tank (the Propellant production Design) adds ${tank.kilograms} kg. A Plant with no room waits for tank space, and the status panel says it is holding full. Nobody depends on it, so no reserve is kept: a Broken tank's share goes at once and a tank with no power at Night goes on losing its share, however little is left. A Plant that is Broken or taken apart only lowers the limit: what the base has stays, and can be burned or sold, though no more is made until it fits.`,
  ];
}

/**
 * The Guide screen, for a player who wants to know how the base works and
 * what each thing on it does, without leaving the game. A tab says how
 * the base works; the others describe every Structure, the Robot, the
 * Machines and the Rover, and every technology in the Tech Tree, with what
 * unlocking it brings. Every figure and every list in it comes from the
 * data catalogue, so that they never drift from the game. The game runs on
 * while it is open.
 */
export function createGuideScreen(container: HTMLElement): GuideScreen {
  const screen = createScreen(container, {
    className: "guide",
    title: "Guide",
  });
  screen.lead.textContent =
    "How the base works, and what every Structure, Component, Machine and technology does.";
  const [basics, structures, components, fleet, technologies] = screen.addTabs(
    "Topics",
    [
      { id: "basics", label: "How it works" },
      { id: "structures", label: "Structures" },
      { id: "components", label: "Components" },
      { id: "fleet", label: "Robots & Machines" },
      { id: "technologies", label: "Technologies" },
    ],
  );
  if (
    basics === undefined ||
    structures === undefined ||
    components === undefined ||
    fleet === undefined ||
    technologies === undefined
  ) {
    throw new Error("The Guide has no tabs.");
  }

  const topics = createGrid(basics.panel);
  const current = createCard("Current Milestone", [
    "In Milestones, open the Act checklist to see early achievements. The shortcut finds the first step without taking it. Press Esc to return.",
  ]);
  const instruction = current.addState();
  topics.append(current.element);
  for (const topic of basicTopics()) {
    topics.append(createCard(topic.title, topic.paragraphs).element);
  }

  // Each Structure under the category of its Design, as the Tech Tree has it.
  const structureCards = catalogue.designCategories.flatMap((category) => {
    // A solar array's kinds come from its parts, so it has the one card.
    const types = catalogue.structureTypes.filter(
      (type) =>
        designOf(type.designId)?.category === category.id &&
        isPlannedAsItself(type),
    );
    if (types.length === 0) return [];
    const grid = createGrid(structures.panel, category.label);
    return types.map((type) => {
      const card = createCard(type.label, [
        designOf(type.designId)?.description ?? "",
        describeStructure(type),
        describeBuild(type),
      ]);
      const state = card.addState();
      grid.append(card.element);
      return { type, state };
    });
  });

  // Each Component, with what it is for and what a Launch of one costs.
  const componentGrid = createGrid(components.panel);
  const componentCards = catalogue.componentTypes.map((component) => {
    const item = catalogue.launch.items.find(
      ({ brings }) =>
        brings.kind === "component" && brings.componentId === component.id,
    );
    const card = createCard(component.label, [
      describeComponentUse(component.id),
      item === undefined
        ? "Not shipped from Earth."
        : `On the Launch manifest: ${formatLaunchItem(item)}.`,
    ]);
    const state = card.addState();
    componentGrid.append(card.element);
    return { component, item, state };
  });

  const fleetGrid = createGrid(fleet.panel);
  for (const [title, description] of [
    ["Robot", catalogue.robot.description],
    ...catalogue.machineTypes.map((type) => [type.label, type.description]),
    [catalogue.rover.label, catalogue.rover.description],
  ] as const) {
    fleetGrid.append(createCard(title, [description]).element);
  }

  const designCards = catalogue.designCategories.flatMap((category) => {
    const designs = catalogue.designs.filter(
      (design) => design.category === category.id,
    );
    if (designs.length === 0) return [];
    const grid = createGrid(technologies.panel, category.label);
    return designs.map((design) => {
      const card = createCard(design.label, [
        design.description,
        ...(design.prerequisiteDesignIds.length === 0
          ? []
          : [
              `Needs ${listInWords(design.prerequisiteDesignIds.map(designLabel))} first.`,
            ]),
        ...describeUnlocks(design),
      ]);
      if (design.starting) card.addChip("Starting", "chip");
      else
        card.addChip(formatScience(design.scienceCost), "chip chip--science");
      const state = card.addState();
      grid.append(card.element);
      return { design, state };
    });
  });

  return {
    open() {
      screen.open();
    },
    update(snapshot) {
      if (screen.dialog.open) setText(instruction, objective(snapshot));
      for (const { type, state } of structureCards) {
        // A Whipple-shielded large battery bank needs two Designs.
        const locked = [type.designId, ...(type.alsoNeedsDesignIds ?? [])]
          .filter((id) => !snapshot.unlockedDesignIds.includes(id))
          .map(designLabel);
        setText(
          state,
          locked.length === 0
            ? "Unlocked"
            : `Needs the ${listInWords(locked)} Design${locked.length === 1 ? "" : "s"}`,
        );
      }
      for (const { component, item, state } of componentCards) {
        const inStock =
          snapshot.stockpile.components.find(
            ({ componentId }) => componentId === component.id,
          )?.count ?? 0;
        setText(
          state,
          item === undefined ||
            snapshot.unlockedDesignIds.includes(item.designId)
            ? `${inStock} in the base's stock`
            : `Needs the ${designLabel(item.designId)} Design to ship`,
        );
      }
      for (const { design, state } of designCards) {
        setText(state, describeDesignState(design, snapshot).text);
      }
    },
  };
}

/** A grid of cards in a tab, under a heading if there is one. */
function createGrid(panel: HTMLElement, heading?: string): HTMLElement {
  if (heading !== undefined) {
    const title = document.createElement("h3");
    title.className = "screen__section-title guide__heading";
    title.textContent = heading;
    panel.append(title);
  }
  const grid = document.createElement("div");
  grid.className = "guide__grid";
  panel.append(grid);
  return grid;
}

/** A card with a title and paragraphs, and room for a chip and a state line. */
function createCard(
  title: string,
  paragraphs: readonly string[],
): {
  readonly element: HTMLElement;
  addChip(text: string, className: string): void;
  addState(): HTMLElement;
} {
  const element = document.createElement("article");
  element.className = "design-card guide-card";
  element.setAttribute("aria-label", title);
  const top = document.createElement("div");
  top.className = "design-card__top";
  const name = document.createElement("h4");
  name.className = "design-card__name";
  name.textContent = title;
  top.append(name);
  element.append(top);
  for (const text of paragraphs) {
    const paragraph = document.createElement("p");
    paragraph.className = "design-card__description";
    paragraph.textContent = text;
    element.append(paragraph);
  }
  return {
    element,
    addChip(text, className) {
      const chip = document.createElement("span");
      chip.className = className;
      chip.textContent = text;
      top.append(chip);
    },
    addState() {
      const state = document.createElement("p");
      state.className = "design-card__state guide-card__state";
      element.append(state);
      return state;
    },
  };
}

/** How the base works, a topic at a time. */
function basicTopics(): { title: string; paragraphs: string[] }[] {
  const {
    lunation,
    maintenance,
    robot,
    cold,
    launch,
    radiation,
    nightReserveHours,
    daylightChargeMarginHours,
    observingProgramme,
    digging,
  } = catalogue;
  return [
    {
      title: "Your job",
      paragraphs: [
        "You are the Mission Director. You decide what to build and what each Launch brings from Earth; the Robot handles Construction and Maintenance.",
        `During Maintenance, open Crew jobs. Assign one technician. One technician in a powered vault helps the first Robot working on site. Diagnosis takes ${catalogue.crew.diagnosisMinutes} minutes at full rate while the Robot keeps working. Assisted repair then doubles normal speed at full rate. Preventive cleaning skips diagnosis. Compare remaining minutes before assigning someone. Set the count to 0 to leave the Robot working alone.`,
        "Pick a Structure in the build menu and click the map to plan it. The Robot fetches its Components from the stockpile, a Machine prepares the site, and the Robot assembles it, lays it a power cable and commissions it. The Work panel shows what it is doing; work that can't go on, such as a Construction waiting for Components the base hasn't got, is marked by a bar down its side and listed below the rest.",
        "Click a Structure on the map, built or not, to see what it is doing in a pop-up beside it, with the same choices as the Base panel, and Dismantle, to have the Robot take it apart. Click empty ground or press Esc to close it; dragging moves the camera instead.",
        "Click a name in the Base panel to find it on the map: the camera moves to it and a ring marks it, and a Structure's pop-up opens. Pointing at a row marks it without moving the camera.",
        "The Milestones at the top of the status panel say what to do next. Click a section's title to fold it away: its headline figures stay beside the title.",
        "While anything needs you, such as something Broken or a Plant waiting for an input, the status panel lists it above the Milestones, most urgent first. Click a line to go to where it is dealt with.",
        `In Launch manifest, choose a powered vault under Crew. Book a specialist or choose Suggest four with food for a scientist, engineer, botanist and technician with 30 Earth Days of food. Each passenger takes one of ${catalogue.crew.seats} seats and ${catalogue.crew.inboundKilograms} kg. Remove passengers or change supplies until Earth departure. Send the Lander once the Mission Director has moved into a Habitat. At departure, invalid bookings are released and the rest are paid for. On landing, supplies arrive before people move in. Each resident uses ${catalogue.crew.oxygen} kg oxygen and ${catalogue.crew.water} kg water per Earth Day from shared stocks above the Director's reserve, then from their vault.`,
        "With Large-scale Crew Habitats unlocked, build a staffed laboratory under Science from two vault sections and an airlock. Supply 1 kW day and night. In Research Tasks → Staffed projects start Sample analysis for 1 kg Regolith from the excavator. In Crew jobs assign one scientist. One scientist at full rations takes eight working hours to earn 10 Science. Up to three can share the work. Power cuts and breaks pause it without losing the sample or work. Automated experiments labs only help the ordinary Research Task. Spend the 10 Science on Insulated laboratories in the Tech Tree. Build an Insulated laboratory with two vault sections and one airlock to draw 0.5 kW. Existing labs stay at 1 kW. Repeat Thermal study with 2 kg fresh Regolith and one person-day each time for cooling measurements, 5 Science and $1M Funding.",
        "In Crew jobs → Lunar university, use an idle powered staffed or insulated laboratory. Choose a specialism, a qualified mentor with one completed shift and a learner. Both leave their jobs for four hours of teaching. Pause to release them without losing progress. Assign graduates here to put three different new qualifications to work together.",
        "Open Research Tasks → Contracts to compare sponsors. Assign scientists in Crew jobs and check the predicted finish and who loses staff before you accept. Dust profile takes 2 kg Regolith and one scientist-day for $4M. Grain survey takes 6 kg and three scientist-days for $15M. Both allow two Earth Days from acceptance. Your scientists deliver automatically. Expiry loses the sample and earns nothing. Declining costs nothing. Both offers return.",
        "In Research Tasks → Contracts choose Host visitor. Check the berth and return window, then review supplies in Launch manifest. Reserve the visitor at a staffed laboratory in Crew jobs and start a project. Selene University pays $185M at take-off after 480 working minutes within three Earth Days of moving in. The reserved return takes 100 kg away from Exports. Rescues take priority. Return late or early if necessary for health, even if it costs the reward.",
        "For Two programmes, start different projects in two supplied laboratories. Assign two scientists in Crew jobs. Open Workplace limits and priorities under Scientists. Set both limits to 1 so both projects advance in the same clock hour. Compare the finish estimates in Staffed projects. To finish one first, give it both scientists and set the other limit to 0. Moving a project keeps its sample and work. Reservations stay at the laboratory.",
        "Start Carbon dioxide processing under Research Tasks → Staffed projects with 1 kg of oxygen equivalent from Crew breath. Assign scientists in Crew jobs for ten person-days. Spend the 10 Science on the Design and build a carbon dioxide processor with two oxygen separators under Life Support. Each powered hour at 3 kW processes 1 kg and returns 0.6 kg to shared oxygen tanks. Leave room in storage. Check Oxygen balance for overflow and fresh demand. Industry supplies no exhaled gas.",
        "The Crew collect domestic wastewater automatically, up to 200 kg. Start Water recovery in Research Tasks with 1 kg. Assign up to three scientists for 30 person-days. Spend the 10 Science on Water recovery and build the plant under Life Support with two water purifiers. Each hour at 2 kW returns 2.8 kg to shared water tanks from 4 kg of wastewater. After returning 1 kg, spend 10 Science to start Advanced purification under Staffed projects. Reserve an engineer for this study in Crew jobs alongside your scientists for 10 person-days. Upgrade each plant in Staffed projects for one water purifier. New batches return 3.6 kg. Broken plants keep their batch until repaired. Overflow is lost. Check Research Tasks for total recovery and the cost of optics coolant, which cannot be recycled.",
        `Open Crew jobs on the top bar after landing. Assign one engineer and leave a working extraction plant open. At full Condition it can make 0.18 kg of oxygen instead of 0.15 per hour with the same Regolith. Compare yields beside each Plant. Raise a workplace to priority 3 or reserve a named engineer. Use Automatic to release them. A stopped Plant keeps its earned bonus and needs power, storage and inputs to resume. Each person can work up to ${catalogue.crew.shiftMinutes / 60} hours per Earth Day across jobs.`,
        "In Launch manifest, compare the Expansion forecast before and after adding passengers. Check the lowest food and power through dawn. Add supplies before the last departure or improve the vault's own network. Plant output depends on power, inputs and staffing. To fly with a projected shortage, choose Accept risk. Check again after edits. A warning in flight leaves valid bookings in place.",
        "With residents on the Moon, choose Compare resilience under Expansion forecast. Check when the first person runs short if the next harvest fails or the biggest active water or oxygen recovery plant stops. Compare one extra supply pack against the first harm. Add it in Supplies and send the Lander yourself if it helps.",
        "Open Sustainable population in Crew jobs. Keep 12 residents on full supplies and normal power for a Lunation. Compare edible harvests with full food demand, returned water with 80% of use and recovered oxygen with 50%. At 48 residents, compare opening and current stocks too. A supply landing restarts the import-free clock. Rationing, emergency use, shortages and deaths interrupt every clock. Restore supplies and check the new earliest date.",
        `In Crew jobs check Medical care before assigning engineers and technicians. ${careAdvice} Build an infirmary under Life Support with two vault sections, an airlock and a medical kit. Import ${catalogue.crew.care.kitsPerAdmission} extra kit per patient. Keep 1 kW connected and assign a medic for ${catalogue.crew.care.bedsPerMedic} beds. Off shift, vault recovery continues. Treatment resumes without spending another kit.`,
        "Under Life Support build a dining hall and recreation room from two vault sections and one airlock each. In Crew jobs assign a botanist for meals and an engineer for recreation. Open Community to check who gets both. A communications room needs another engineer and an exercise room needs a medic. Each powered room draws 1 kW and serves up to 48 residents on shift, adding 5 to their wellbeing target. Switch off in Base to release power and staff.",
        `Check pay under Crew in Launch manifest. Recruitment costs $${catalogue.crew.recruitmentMillionDollars}M once at Earth departure. Each resident earns $${catalogue.crew.payMillionDollarsPerLunation}M per full Lunation from move-in to take-off. Funding pays the manifest first. Arrears pause new hiring immediately and lower the wellbeing target by ${catalogue.crew.wellbeing.arrearsPenalty} after ${catalogue.crew.graceDays} Earth Days. Sell Exports, complete paid research or reduce the manifest to repay automatically. Life support continues.`,
        "Open Wellbeing in Crew jobs to find the most common unmet need. Check a Career for the individual trend. Restore Full rations, move someone out of a full vault or give a specialist a lighter day after three full shifts. Scores move five points per Earth Day. Good starts at 70. Below 40, work falls to 75% of the rate after experience and rations. One continuous Lunation below 25 prompts a return request. Recover to 25 to clear it or book a seat under Imports. Nobody leaves automatically.",
        "Choose Career beside a resident in Crew jobs for their work, health and last safe return. Every 480 productive minutes adds 1% to work rate, up to 20%. At 540 mSv they leave duty permanently. Choose Return under Imports and send the Lander before 600 mSv. The Lander shields them completely. Neither treatment nor time on Earth erases their dose. Check Other careers for earlier Crew.",
        "If a berth fails at landing, passengers try another powered berth first. Stranded passengers have three Earth Days of transit supplies. Open Launch manifest for deadlines. Prioritise repair or restore power, choose a vault and Relocate each passenger. They get return seats first. Make enough propellant and Send the Lander, or Confirm partial evacuation. Anyone left at the landing site must move into a working berth before supplies run out or they die.",
        "Open an occupied vault to see emergencies and choose Half rations for everyone. Food lasts twice as long at 75% work. Each day adds half a day of deficit. Watch the forecast for who will lose work first and when. Each day of full supply clears a day. Water deficit stops work after one day and kills after three. Food deficit stops work after five days and kills after fifteen. Import supplies in Launch manifest and restore Full rations.",
        "Open Crew jobs → Crew vaults to compare power, usable spare berths and protected stores by network. Pick a resident and a different vault. Check the load with bookings before choosing Move resident. To evacuate, repeat for each person. Backup and supplies stay in their vaults.",
        "Backup lasts 24 hours without power and recharges from surplus generation. A Broken vault skips backup. For a Broken or unpowered vault choose another powered Destination vault in Launch manifest and Relocate each resident. Their deficits and remaining emergency air move with them. Once backup or oxygen runs out, each person has up to six hours of emergency air. Refill stores, switch off optional Plants on the same network or choose Prioritise repair at a damaged Structure. Check spare Components. Replenishing personal air uses extra oxygen. Launch manifest records deaths. You can recruit again.",
        `To send someone home, open Launch manifest and look under Return to Earth. Each of ${catalogue.crew.seats} seats takes ${catalogue.crew.returnKilograms} kg of Return Mass. One passenger can travel alone without extra propellant. Four need 600 kg of propellant. Check the sale and Launch cost, reduce cargo under Exports if necessary, then choose Return. Choose Keep to undo. Send the Lander to free berths at take-off. You can book fit people again once they reach Earth.`,
        "For a Pressurised garden, open Crew jobs → Major undertakings. Fit a growing hall with a kit, leave it on Science and commission the enclosure with two nutrient packs in stock. Keep a Crew vault occupied, powered and supplied with oxygen. Choose an edible crop and assign one botanist. Each sowing uses two packs for twice the hall yield. Losing vault support, water or power costs the crop. Only harvests with food stored count.",
        "To grow food, import a cultivation kit and nutrients under Supplies. Open a Greenhouse or growing hall and choose Fit kit, then Staple. Next round preserves Science. Change now needs confirmation if progress would be lost. Assign one botanist under Crew jobs. A shift tends a whole day. Keep the lamps and water running through Night or lose the crop and its nutrients. Check the harvest date and expected overflow before ordering food.",
        "Compare harvest dates before choosing. Staple yields the most food. Keeping a Fresh harvest raises the wellbeing target by 5 for ten Earth Days. Check the expiry in the fitted building. Keeping an Experimental harvest gives one unit of crop evidence. Spend it in Research Tasks → Staffed projects → Cultivation trials. One scientist-day earns 15 Science. A lost crop or a full store gives no benefit.",
        "Fit kit also installs a waste processor. Even in Science mode, each watered and powered kit contributes one minute per minute to a shared batch. Crew meals leave 25% organic waste. The bin holds 20 kg and loses excess. Every six processor hours, 5 kg makes one 4 kg pack and loses 1 kg. At 12 packs in stock or without a working kit, progress waits. Check the Greenhouse before sowing. Import Nutrients under Supplies if recovery cannot keep up.",
        `Each working Crew vault has room for ${catalogue.food.perVaultKilograms} kg of food and starts empty. After commissioning, open Launch manifest and add packaged food under Supplies. Enter projected residents to see how long it would last at ${catalogue.food.perResidentDayKilograms} kg each per Earth Day. The Mission Director needs none. Add a Food store on the same flight if the food won't fit. Any excess is lost on landing.`,
        "Act 5 starts when Acts 1–4 are complete. You can bring Crew sooner and keep credit. To sustain a dozen residents, allow 9.6 kg food, 10.08 kg oxygen and 42 kg water per Earth Day before recovery, plus the Director’s supplies. Death, a shortage, backup power, half rations or falling below twelve resets the Lunation. Check Milestones for the last interruption.",
        "Act 6 · Living off the Moon. Open Crew jobs → Sustainable population. Compare local harvests with full meals, water returned with 80% of use and oxygen recovered with 50%. Keep at least twelve residents supplied for the entire Lunation. At 24 residents, keep every occupied network at or above 20% storage at dawn after a full Night without interruption.",
        "For 48 residents allow 38.4 kg food, 168 kg water and 40.32 kg oxygen per Earth Day before recovery. Four staffed growing halls can harvest 384 kg of staples in nine days, using another 192 kg water each day. Keep room in shared tanks for recovery. Maintain 48 residents for a Lunation without landing food, water or oxygen and replace every kilogram used, including shared stocks and vault stores.",
        "Open Major undertakings in Crew jobs. Expand a powered Radio telescope array by installing its Foundation, Installation and Commissioning bills. The site is permanent. Keep active Plants outside 120 m of the array and its fields. Assign one scientist for a four-hour survey at full rate. Power cuts and interference erase unfinished rounds. Make three of four extension panels locally for 75% local mass.",
        "Act 8 · A world of our own. In Crew jobs use Lunar university to train graduates in three different specialisms. Assign them together. Install a stage with at least 75% local mass. Support 120 residents on full rations. Budget 96 kg food, 420 kg water and 100.8 kg oxygen a day before recovery, plus agriculture and the Director.",
        "Open Crew jobs → Independence. Keep food, water, oxygen, medical kits and spares at or above opening levels at the end of three Lunations. Make at least as many spares as you use. Avoid supply landings. In each interval deliver a survey, assembly to Earth or edible harvest from the same undertaking. All clocks run together. After the celebration you can keep playing.",
        "Act 7 · Community. Open Crew jobs → Community. Staff a dining hall and a recreation room for 48 residents. For medical cover at 48 or more, divide residents by 12 and round up. At 100 you need nine supplied beds. Assign five medics to powered infirmaries, with one kit per admission. A medic at an exercise room cannot treat patients.",
        "Split scientists across two labs using Workplace limits and priorities. Try Thermal study beside Dust profile under Contracts. Prospect for metals or silicon, then use Plan fieldwork to visit the Deposit. Spend returned evidence on Field geology. After casting Array masts, finish Materials study and reserve an engineer to make thin-film panels for a new Solar array.",
        "At 100 residents budget $100M per Lunation. Seven Grain surveys pay $105M. Test a fifth vault before booking. Keep 100 supplied for a Lunation. To earn both goals together keep at least 90% in good wellbeing throughout. If scores slip, open Wellbeing and tackle the most common need first. The health clock restarts independently once enough scores reach 70.",
        `Act 4 asks you to build a ${inSentence(structureLabel("crew-habitat"))} for two dozen Crew, the dearest thing a base can build, stocked with their oxygen and water before it is sealed. An empty vault stays dormant until tested. Select it in Base and choose Connect power. Once the Robot has laid cable, choose a berth count and check the Night forecast. Test load draws real power on this network. Run the clock until the berth check passes, then choose Stop test. Refill stores transfers only spare oxygen and water. Dismantling loses the protected stores.`,
      ],
    },
    {
      title: "Power and Night",
      paragraphs: [
        `A Lunation is ${lunation.daylightEarthDays} Earth Days of Daylight and ${lunation.nightEarthDays} of Night. Solar arrays generate only in Daylight; battery banks store the surplus and carry the base through the Night. Only Structures joined by cable share power.`,
        "The Habitat is supplied first. If it loses power with the Mission Director inside, they die, so build enough battery banks before Night falls: the status panel shows how long the stored power will last. Only the battery banks on the Habitat's own network can carry it: should some of the base's power be on another network, the status panel says what the Habitat's network holds, apart from the base's total.",
        `Machines and the Rover parked within ${cold.plugInReachMetres} m of a powered Structure draw power for their heaters at Night, and the Robot parks them before Night falls; left in the cold, they wear down.`,
        `Build a parking area to keep them together: once it is cabled to battery banks that will keep their heaters on through the Night and has a bay free, the Robot takes each one there in Daylight as soon as it has nothing else to do, after the work you planned. Before Night falls it parks the rest in its bays too, rather than beside the nearest powered Structure, as long as the bay is no more than ${cold.bayDetourMetres} m further off than that Structure. Put it near where the Machines work, as the Robot drives them there and back.`,
        `The ${inSentence(machineLabel(digging.machineTypeId))} digs the base's ${resourceLabel(digging.resourceId)} beside the stockpile whenever no Construction needs it: once there is less than ${digging.refillBelowKilograms} kg, it digs until there is ${digging.fullKilograms} kg. It is parked through the Night, so in the ${formatHours(digging.topUpHoursBeforeParking)} before the Robot starts parking it also tops the stock up once it is below ${digging.topUpBelowKilograms} kg, to give the Plants the most to draw on. Plants that use it all at Night wait for Daylight, and the status panel's ${resourceLabel(digging.resourceId)} line says why it isn't being dug.`,
        ...dugStorage(),
        "Plants work in batches of their recipe, most of them an hour long: each starts once there is a batch's worth of every input in stock, and its outputs come as it finishes. The Base panel says what each is waiting for, and how much of it there is.",
        `Plants run only on power that nothing else needs: in Daylight, while the battery banks would still be full ${formatHours(daylightChargeMarginHours)} before Night falls with them running, so they run as the banks charge if there is surplus enough for both, and at Night while the battery banks hold more than everything else needs through to Daylight and ${formatHours(nightReserveHours)} more. Build more battery banks to keep them running into the Night. Once there is none to spare they stand idle, or run on and off on the little that is freed, with any batch they have started kept for later, so keep enough oxygen and water in stock to last the Night; the status panel says when a stock won't.`,
        ...catalogue.lifeSupportStocks
          .filter((stock) => stock.id === "water")
          .map(
            (water) =>
              `An optics works and a grinding line use water as coolant, the Mission Director's water, so it has to come from somewhere: Launches, or ice turned into water. They start no batch that would take it below a reserve kept for the Mission Director, ${water.reserveEarthDays} Earth Days of what they use (${reserveKilograms(water.id)} kg): the Base panel then says the Plant is waiting, and the status panel says what is using the water and what is waiting. So they can never drink it all, and what they use doesn't count against being self-sufficient in water, which judges only what the Mission Director uses.`,
          ),
        `The base's own tanks hold ${listInWords(
          catalogue.lifeSupportStocks.map(
            (stock) =>
              `${stock.storageLimitKilograms} kg of ${stock.label.toLowerCase()}`,
          ),
        )}, and the status panel shows each stock against its limit. A Plant that makes only a full stock waits for tank space, using no power or inputs, and starts again as the Mission Director uses some: the status panel says the stock is holding full, and that doesn't count against being self-sufficient in it. A Plant that makes other things as well keeps running and loses what doesn't fit, so that oxygen can't hold up metals. The Launch manifest warns if a Launch would bring more than there is room for: what doesn't fit is lost on landing.`,
        `A storage tank (the Bulk supply tanks Design) raises a stock's limit once it is commissioned. It comes empty and takes a cable, as it draws a little power all through the Night to stop what it holds freezing or boiling off. Every tank, and the base's own, holds its share of the stock. A Broken tank loses its share at once and the limit falls until it is repaired, a tank taken apart loses whatever no longer fits, and with no power at Night a tank loses a little of its share every hour. None of that takes the stock below the Mission Director's reserve.`,
        ...propellantStorage(),
        "Switch a Plant off in the Base panel to keep an input it would use, or to leave its power to other Plants, and switch it on again whenever you like: neither needs the Robot. A batch it has started finishes first. The forecasts count a switched-off Plant as making nothing. It wears no further by Dust while it stands idle, but Micrometeorites can still strike it and the Robot still maintains it.",
        `A Light Mast only helps you see, as work carries on in the dark. At Night it switches itself off to save power once the battery banks hold only enough for everything else through to Daylight and ${formatHours(nightReserveHours)} more.`,
      ],
    },
    {
      title: "Repairs and Maintenance",
      paragraphs: [
        `You never repair anything yourself: the Robot does it. Dust, the cold of Night, Micrometeorites and the Lander's Plume Ejecta wear everything down, and below ${catalogue.structurePerformance.thresholdPercent}% Condition a thing works less well.`,
        `Once a Structure, Machine or Rover is below ${maintenance.thresholdPercent}% Condition, or Broken, the Robot repairs it by itself, ahead of other work: it collects spare Components at the stockpile and brings it back to 100%, using one for every ${maintenance.conditionPercentPerSpareComponent} percentage points. A Robot below ${robot.selfRepairThresholdPercent}% repairs itself where the Mission Director lives.`,
        "Without enough spare Components, Maintenance waits, so keep them coming on the Launch manifest, or make them from metals in a Workshop, once you have its Design; the status panel shows how long they will last, or that they are rising, and beside Self-sufficient whether the base makes as many as it uses. The Robot cleans Dust off solar arrays the same way, with no spares.",
        "For Made on the Moon, power a Workshop or make an array mast at the Array works. Start Materials study in Research Tasks and assign a scientist. Unlock Thin-film solar cells. Choose Thin-film solar panels at the Array works, switch on and reserve an engineer there in Crew jobs. Each panel takes 24 kg metals, 12 kg silicon and six powered engineer-hours at full rate. Make two or pair one with an identical import. Supply a mast. Select Solar array, check the local mass and commission the array. A prefabricated pack contains no local parts.",
        "For field evidence, book a geologist and find a Deposit by Prospecting. In Expeditions choose Plan fieldwork and visit that Deposit. Pack food, water and oxygen. Solar Particle Events increase the Radiation Dose in the Rover tenfold. Recall sends the team back empty and takes travel time. On a normal return, start Field geology in Research Tasks → Staffed projects after unloading. In Crew jobs, assign one geologist to analyse returned samples alongside scientists for faster progress. Check cover before another trip. Repeat at the same Deposit.",
        "For two records, build a field station under Science within 40 m of the Deposit centre. The excavator banks Regolith over one vault section and an airlock. Run a cable and supply 1 kW day and night. In Plan fieldwork choose Extend for 48 hours under cover. Pack an extra day of supplies and one spare Component. A breakdown before work ends recalls the team empty. Check the revised return and restore power or arrange Maintenance.",
        `An Expedition wears the Rover by ${catalogue.rover.dustWearPercentPerDrivingHour} of a percentage point for every hour, as it is driven all the way. A Rover below ${catalogue.machinePerformance.thresholdPercent}% Condition as it leaves the map is slower, so it is away longer, as much longer as its performance has fallen, and worn the more for it. Each type's row on the Expeditions screen says the Condition now of the Rover that would go, how long it would be away and the Condition it would come back at. The nearest free Rover goes, passing over one that is Broken or too worn for it. One that no free Rover would come back from isn't started, and the status panel warns once none is fit to go for ${inSentence(catalogue.expeditions.types[0].label)}, so see that they are maintained first.`,
      ],
    },
    {
      title: "Keeping the Mission Director alive",
      paragraphs: [
        `The Mission Director starts safe aboard the Lander. Once they move into a Habitat, they use ${listInWords(catalogue.lifeSupportStocks.map((stock) => stockLabel(stock.id).toLowerCase()))} every Earth Day and absorb a Radiation Dose. Running out of either, the Habitat losing power or the dose reaching ${radiation.doseLimitMillisieverts} mSv kills them at once.`,
        "Regolith shielding over the Habitat, and later a water wall over that, cuts the dose. Launches bring oxygen and water until the base's Plants and Expeditions make enough.",
        `The dose never falls, and even behind a water wall it reaches the limit in time. A Buried Habitat cuts its rate to ${radiation.doseRateMillisievertsPerEarthDay.buriedHabitat} mSv an Earth Day, under a sixteenth of a water wall's: behind a water wall the limit comes in Act 3, and its kit takes several Launches and a great deal of Funding, so plan for it long before the limit, and the sooner the Habitat over it was shielded, the more of the dose is left. Press "Move here" beside any other commissioned Habitat with power to move the Mission Director, at once. You can then have the old Habitat dismantled, its shielding first, to get its power back. A Broken Buried Habitat protects nobody, and any Habitat they live in that Breaks or loses power kills them.`,
        `Past that, a vault cistern (the ${designLabel("vault-cistern")} Design) goes round a Buried Habitat and cuts its rate to ${radiation.doseRateMillisievertsPerEarthDay.cisternedBuriedHabitat} mSv an Earth Day. It is the dearest thing in the Tech Tree, more than Research Tasks pay for, so it takes Science from Greenhouses, and it has to be filled all at once, so build water tanks to hold what it takes.`,
      ],
    },
    {
      title: "Launches and Funding",
      paragraphs: [
        `The Lander can fly to Earth and back once the Mission Director has moved into a Habitat. Each Launch costs a ${formatMillionDollars(launch.feeMillionDollars)} fee plus the price of what it brings, up to ${launch.payloadMassLimitKilograms} kg; choose it on the Launch manifest.`,
        `Funding starts with the ${formatMillionDollars(catalogue.programmeGrantMillionDollars)} Programme Grant. Exports, such as wafers, circuit boards, metals, propellant and precision optics, earn more: load them on the Launch manifest's Exports tab, and they sell as the Lander reaches Earth, before the next Launch is paid for. What the Exports aboard and to load will sell for counts towards what it can cost, so the Lander can't leave if they fall short of it. A landing pad stops it blasting Plume Ejecta over the base.`,
        ...catalogue.structureTypes.flatMap((type) =>
          type.massDriver === undefined
            ? []
            : [
                `With Parts machining and Propellant production, build a mass driver under Industry. Connect it to a network with ${type.power.drawKilowatts} kW to spare. It ships metals without tying up the Lander or earning Export credit. ${describeMassDriver(type.massDriver)}`,
              ],
        ),
        `After Propellant production, see Orbital refuelling under Launch manifest → Exports. A tanker offers ${formatMillionDollars(catalogue.orbitalRefuelling.paymentMillionDollars)} for ${catalogue.orbitalRefuelling.kilograms} kg of free propellant, including ascent fuel, for ${catalogue.orbitalRefuelling.durationDays} Earth Days every ${catalogue.orbitalRefuelling.intervalDays} Earth Days from unlock. Confirm once for immediate Funding, even while the Lander is away. The offer protects lift fuel and planned sales. Skip it without penalty. Only Earth deliveries count towards Export Milestones.`,
        "For Spacecraft works, choose Solar panels at an Array works to make ordinary panels locally. Run it with 4 kW, silicon and metals. In Crew jobs assign an engineer and install the stages. A local panel and a spare Component make a 75% local extension. Each four engineer-hours converts a local panel into a spacecraft assembly. Enter 60 kg per assembly under Exports. That leaves 40 kg of standard lift after one. Send the Lander and wait for Earth arrival to earn $120M and a result per assembly.",
        ...catalogue.exports.flatMap((sold) => {
          const falls = describePriceFalls(sold);
          return falls === undefined
            ? []
            : [
                `${falls} The Exports tab says what the next kilogram sells for, and counts what those to load will sell for at the prices they will fetch.`,
              ];
        }),
      ],
    },
    {
      title: "Science and technologies",
      paragraphs: [
        "Research Tasks run by themselves and earn Science, which unlocks Designs on the Tech Tree. Unlocking a Design only permits what it covers: its Structures still have to be built, and their Components shipped.",
        `One Research Task runs at a time, and up to ${catalogue.researchQueueLimit} more can wait in the queue on the Research Tasks screen. Each starts by itself as the one before it completes. You can remove a queued one and lose nothing, but one that has started can't be cancelled.`,
        `A telescope works on the ${observingProgramme.label}, a standing Research Task that runs alongside the one you start and never ends. It observes only at Night, while it has power and isn't Broken, and every ${formatHours(observingProgramme.lengthHours)} of observing completes a round for ${formatScience(observingProgramme.science)}; more telescopes get through a round faster. It draws power only while it observes, and, like a Light Mast, stops to save power once the battery banks hold only enough for everything else through to Daylight and ${formatHours(nightReserveHours)} more, so build battery banks enough for it. The Research section of the status panel shows how the ${observingProgramme.label} is going.`,
        ...catalogue.structureTypes.flatMap(
          ({ designId, growing, label, power, recipes }) =>
            growing === undefined
              ? []
              : [
                  `A ${inSentence(label)} (the ${designLabel(designId)} Design) earns ${formatScience(growing.science)} for every ${formatHours(growing.lengthHours)} it grows, Daylight and Night alike, and each has its own round, so more earn more. It drinks ${recipes?.[0]?.inputs[0]?.kilogramsPerHour ?? 0} kg of water an hour and draws ${power.daylightDrawKilowatts ?? 0} kW by day and ${power.nightDrawKilowatts} kW at Night, when Plants that make water may stand idle: store enough to last the Night, as a shortage of water or power loses what it has grown of its round. It never takes water below the reserve, and gives up its lamps before anything else goes without power, so it can't kill the Mission Director. It starts a new round by itself once it is supplied, and switching it off gives up the round.`,
                ],
        ),
        ...catalogue.structureTypes.flatMap(
          ({ designId, speedsResearch, label, power, recipes }) =>
            speedsResearch === undefined
              ? []
              : [
                  `An ${inSentence(label)} (the ${designLabel(designId)} Design) makes the Research Task running advance faster while it has its power, water and oxygen: each adds ${plural(speedsResearch.addedMinutesPerMinute, "game-minute")} of it for every game-minute, so one runs it at ×${1 + speedsResearch.addedMinutesPerMinute} and two at ×${1 + 2 * speedsResearch.addedMinutesPerMinute}. It takes ${listInWords((recipes?.[0]?.inputs ?? []).map((flow) => `${flow.kilogramsPerHour} kg of ${inSentence(resourceRefLabel(flow.resource))}`))} an hour and draws ${power.daylightDrawKilowatts ?? 0} kW by day and ${power.nightDrawKilowatts} kW at Night, more through a Night than a large battery bank stores, so add battery banks or a thermal store for it. It never takes water or oxygen below the reserve, and gives up its power before anything else goes without. A shortage only stops the speed-up, and it takes and draws nothing while no Research Task is running. The Research Tasks screen shows the rate and the time left at it, and says when a lab is short of something.`,
                ],
        ),
        ...catalogue.structureTypes.flatMap(
          ({ designId, observingRounds, keepClear, label, power, recipes }) =>
            observingRounds === undefined
              ? []
              : [
                  `An ${inSentence(label)} (the ${designLabel(designId)} Design) works on the ${observingRounds.label}, a standing survey of its own, at Night only: every ${formatHours(observingRounds.lengthHours)} of its observing completes a round for ${formatScience(observingRounds.science)}, and each has its own round, so more earn more. Its camera is cooled by boiling off ${listInWords((recipes?.[0]?.inputs ?? []).map((flow) => `${flow.kilogramsPerHour} kg of ${inSentence(resourceRefLabel(flow.resource))}`))} an hour, which it never takes from what the Lander needs for the Exports you have set to load, so it competes with the propellant you sell. It draws ${power.nightDrawKilowatts} kW at Night, more through a Night than a large battery bank stores, and gives up its power before anything else goes without. It can't observe while a lit Structure, such as a Light Mast, stands within ${keepClear?.radiusMetres ?? 0} m of it, its dark radius: placing one shows the radius and rings what is in it, so build it away from the base at the end of a long cable. A shortage of propellant or power, or a light within its dark radius, loses what it has observed of its round; Daylight only pauses it. Once ${designLabel(designId)} is unlocked, the next Survey back finds a ${siteName("dark")}: built wholly on it, a telescope observes its rounds ${formatSiteSpeedUp()} faster. The Expeditions screen shows it on the map. The Research section of the status panel shows how its survey is going.`,
                ],
        ),
        ...catalogue.structureTypes.flatMap(
          ({ designId, radioArray, keepClear, label, power }) =>
            radioArray === undefined
              ? []
              : [
                  `A ${inSentence(label)} (the ${designLabel(designId)} Design) works on the ${radioArray.label}, a standing survey of its own, through Daylight and Night alike: every ${formatHours(radioArray.lengthHours)} of its work completes a round for ${formatScience(radioArray.science)}, and each has its own round, so more earn more. It takes nothing from the base's stocks, only a steady ${power.drawKilowatts} kW, by day and at Night. It can't work while a Plant stands within ${keepClear?.radiusMetres ?? 0} m of it, its quiet radius, as the Plants' machinery drowns the sky's faint signals: placing one shows the radius and rings what is in it, so build it away from the base at the end of a long cable. A shortage of power, or a Plant within its quiet radius, loses what it has done of its round. Once ${designLabel(designId)} is unlocked, the next Survey back finds a ${siteName("radio-quiet")}: built wholly on it, an array works its rounds ${formatSiteSpeedUp()} faster. The Expeditions screen shows it on the map. The Research section of the status panel shows how its survey is going.`,
                ],
        ),
        ...catalogue.structureTypes.flatMap(
          ({ antennaField, keepClear, label }) =>
            antennaField === undefined
              ? []
              : [
                  `An array keeps growing: build an ${inSentence(label)} beside it, within ${antennaField.besideWithinMetres} m of it or of one of its fields, and once commissioned the field joins it and adds as much again to how fast it works its round, for Components and the Robot's time. A Broken field, or one without power, adds nothing until it is repaired. Each field has the array's quiet radius of ${keepClear?.radiusMetres ?? 0} m, and a Plant within it stops the whole array, so grow the array away from the base. Dismantle its fields before the array itself.`,
                ],
        ),
        "The last Designs in the Tech Tree cost more than Research Tasks pay: more Greenhouses reach them sooner, for the water and power they take from everything else, and the ice lines, water-processing plants, tanks and battery banks that bring it are where a rich base's Funding goes.",
        "An Expedition can go for more than water ice: Designs add Prospecting, for metals or silicon, a Survey, for Science, and sample return, for samples to sell as an Export. Each ties up a Robot and a Rover while it is away. Prospecting is cheap and needs only Robots, so it can bring metals and silicon before the first extraction plant comes, though until a second Robot lands the base has none while it is away; it brings less than an extraction plant makes in the time, so once the Plants run it tops the base up. Once a Deposit is known, start ordinary Prospecting there for 20 kg of metals and 2 spare Components, or 10 kg of silicon and 12 Science. Plan fieldwork instead for the full raw load and field evidence.",
        describeMoreRovers(),
        describeDeposits(),
        describeLandmarks(),
        "With Parts machining and Propellant production, choose Build Outpost at any surveyed Landmark. Two Rovers with two Robots can serve different sites at once. Each site takes three deliveries, six Earth Days away per trip at full speed, plus travel and unloading. All share the same resupply rules.",
        "At the old landing site, tow 600 kg of metals and 200 kg of propellant per trip. The Heritage monitoring Outpost earns $100M on commissioning and $150M every 30 supplied Earth Days. At the far crater rim, tow 900 kg and 300 kg respectively. The Crater mapping Outpost earns $75M and 60 Science on commissioning, then $75M and 45 Science per supplied period. Neither counts as Export sales.",
        "At the lava tube skylight, each trip to the robotic Remote research station tows 1,200 kg of metals and 400 kg of propellant. Deploy remote research station on the third trip to earn 180 Science on return. You can wait between deliveries. The staffed Field station is separate. The station earns 90 Science at the end of each supplied 30 Earth Days. The first period is included. Resupply for 150 kg of metals and 300 kg of propellant, four Earth Days away at full speed. One extra period can be in reserve or in transit. Without supplies it waits safely. Late delivery starts a new period on unloading.",
        "A technology changes only what can be bought from then on: arrays already built, and Components at the base or on a Lander, stay as they are. Each solar array is as good as the Components it is built from.",
        "The Technologies tab lists every Design and what unlocking it brings. The Tech Tree screen draws them as a tree, each below the Designs it needs first: click one there to see every Design still to unlock to reach it, in an order to unlock them, and what that all costs.",
      ],
    },
  ];
}

/**
 * Says what a second Rover brings: an Expedition for each, with a Robot each, as
 * the Rovers Design ships them.
 */
function describeMoreRovers(): string {
  const item = catalogue.launch.items.find(
    ({ brings }) => brings.kind === "rover",
  );
  if (item === undefined) return "";
  const design = catalogue.designs.find(({ id }) => id === item.designId);
  const after = (design?.prerequisiteDesignIds ?? []).map(designLabel);
  return `The ${designLabel(item.designId)} Design${after.length === 0 ? "" : `, past ${listInWords(after)},`} puts a second Rover on the Launch manifest, at ${item.massKilograms} kg and $${item.priceMillionDollars}M. A Rover is set down beside the Lander as it lands, and is parked and maintained like the first. Each free Rover can take a free Robot on an Expedition of its own, the same type twice if you like, so two can be under way at once: the nearest free Rover goes, with the Robot that would reach it soonest. What a Survey or Prospecting finds goes to the first of them back. Each Rover's heater draws ${catalogue.rover.heaterKilowatts} kW through the Night.`;
}

/**
 * Says what Landmarks are, which Designs bring each, and what each brings back.
 */
function describeLandmarks(): string {
  const landmarks = catalogue.expeditions.types.flatMap((type) =>
    type.kind === "landmark" ? [type] : [],
  );
  const each = landmarks.map(
    (type) =>
      `the ${inSentence(type.label)}${type.designId === undefined ? "" : ` (with ${designLabel(type.designId)})`}, ${type.awayEarthDays} Earth Days away for ${describeExpeditionReward(expeditionReward(type))}`,
  );
  return `Landmarks are named places beyond the map that a Robot surveys once, on an Expedition like any other: ${listInWords(each)}. Each pays well for the Earth Days it takes, but only once: the Expeditions screen shows those surveyed as done. A Landmark finds no observing site and no Deposit, so only the Survey goes on finding observing sites.`;
}

/** What Prospecting finds, and what a Deposit does for an extraction plant on it. */
function describeDeposits(): string {
  const { kinds, radiusMetres, fromLanderMetres } =
    catalogue.expeditions.deposits;
  const suited = plantsSuited();
  return `Prospecting also finds Deposits, where the ground is richer: the first Expedition back for a resource finds that resource's, ${listInWords(kinds.map(({ id }) => `a ${depositName(id)}`))} in a Campaign. Each is a circle ${radiusMetres} m in radius, ${fromLanderMetres.least} m to ${fromLanderMetres.most} m from the Lander. ${suited.charAt(0).toUpperCase()}${suited.slice(1)} built wholly on one makes ${formatDepositGain()} more of its resource ${whileItRunsFor()}, from the same Regolith and power, at the cost of a long cable and the Robots' walk out to it. The Expeditions screen shows a found Deposit on the map, and the build menu's hint says whether a plant would stand on it.`;
}
