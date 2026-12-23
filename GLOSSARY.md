# Moon Base

A construction and management game about establishing a base at the lunar south pole, where nothing appears by magic: everything is delivered from Earth or made on the Moon, and building takes real work and time.

## Player and progression

**Mission Director**:
The person the player plays: a real, mortal human living at the base who plans and prioritises the work but never builds anything and is never seen on screen.
_Avoid_: avatar, player character, commander

**Mission Director's Report**:
A screen, opened beside the Guide, in which the Mission Director says what pleases them about the base and what concerns them, as things stand. It only reads what the status panel shows.
_Avoid_: status report, briefing

**Campaign**:
A single open-ended playthrough, advanced by reaching Milestones and lost by hitting a failure state.
_Avoid_: run, scenario, game

**Milestone**:
A named achievement that marks progress through the Campaign, such as the Lander departing for the first time. Each belongs to an Act.
_Avoid_: goal, objective, achievement

**Act**:
A stretch of the Campaign with its own bottleneck, Mechanic, Milestones and pacing target. The current Act is the one holding the earliest Milestone not yet reached, or the last Act once every Milestone is reached. The first Act is followed by Independence, Scale, Permanence, Arrival, Living off the Moon, Community and A world of our own.
_Avoid_: chapter, level, stage, era

**Mechanic**:
A new way of playing that an Act brings, as distinct from more of something already in the game.
_Avoid_: feature, system

**Reference Campaign**:
The scripted playthrough the tests play, with a fixed seed and through the simulation interface alone, from the landing to a self-sufficient, export-funded base and on for three more Lunations. The data catalogue's numbers are balanced against its timeline.
_Avoid_: golden run, benchmark, test game

**Play guide**:
A scripted list of steps that plays a Campaign as a player would, by sending commands and reading the snapshot. The reference Campaign is one, and the long-game play guide carries it on to Earth Day 3,000.
_Avoid_: bot, walkthrough, script

**Unsaved progress**:
What has happened in the Campaign since its save was last kept: since it was last saved to a file or loaded from one, or since it started. Each game-minute that passes is progress, as is each command that changes the Campaign; a refused command, the game speed and what the screen shows are not. There is none once the Campaign has ended. The desktop app asks whether to save before it closes only when there is some.
_Avoid_: dirty state, unsaved changes

**Data catalogue**:
The game's data, in `src/catalogue/`: every rate, mass, price, threshold, duration and Science cost, and every Structure, Design and Launch item they belong to. Every balancing change is made here.
_Avoid_: config, game data, database

## Research and technology

**Research Task**:
A piece of scientific work carried out at the base whose successful completion earns Science.
_Avoid_: experiment, mission, contract

**Staffed laboratory**:
A Structure for one staffed project at a time. Up to three scientists share the work independently of the Research queue.

**Staffed project**:
An investigation that requires a laboratory, scientists and physical evidence. The work is measured in person-days, each equivalent to eight hours at full output. A discovery is a one-time result that can make a Design available to buy with Science.

**Applied study**:
A repeatable staffed project. Each round takes a fresh sample, measures it and earns Science and Funding.

**Research contract**:
A repeatable staffed project sponsored from Earth. Accepting spends a sample and starts the deadline. Delivering the measurements on time earns Funding.

**Two programmes**:
Two different staffed projects advance in separate laboratories within the same clock hour. Moving one study between sites preserves its sample and work and still counts as one project.

**Insulated laboratory**:
A staffed laboratory that draws 0.5 kW. Sample analysis makes its Design available.

**Research queue**:
The Research Tasks waiting behind the one running, up to three, each starting by itself as the one before it completes.
_Avoid_: backlog, schedule

**Observing programme**:
The standing Research Task the base's telescopes carry out at Night, a round at a time, each round earning a little Science; unlike any other Research Task it runs alongside the one started and never ends.
_Avoid_: passive science, science income

**Science**:
The currency spent to unlock Designs in the Tech Tree, earned through staffed projects, Research Tasks, the observing programme, the rounds of growing of Greenhouses and growing halls, and the rounds of infrared telescopes and radio telescope arrays.
_Avoid_: research points, RP, knowledge

**Tech Tree**:
The set of all Designs and the prerequisites between them.
_Avoid_: research tree, tech web

**Design**:
An unlocked technology: permission to have a particular thing, either delivered by Launch or built locally from available materials. Unlocking a Design never creates the thing itself.
_Avoid_: blueprint, recipe, tech

## Economy and logistics

**Wage arrears**:
Unpaid Crew wages after the Launch manifest takes priority. New hiring pauses until Funding clears the balance.

**Funding**:
The programme’s money for Launches and Crew pay. Exports, paid research, Orbital refuelling and mass driver shipments add to it.
_Avoid_: credits, cash, budget

**Programme Grant**:
The fixed lump of Funding the Mission Director starts the Campaign with, before income from Exports or paid research.
_Avoid_: starting money, seed funding, budget

**Mass driver**:
A powered Structure that sends metals to an orbital fabricator for Funding. The Lander stays free for Earth traffic.

**Orbital refuelling**:
An optional sale of surplus propellant to a visiting tanker in lunar orbit. It pays Funding immediately without using the Lander's Return Mass.

**Export**:
A product manufactured at the base, or brought back by an Expedition as samples are, and sold off the Moon for Funding, such as circuit boards or metals. It is carried away within the Lander's Return Mass.
_Avoid_: trade good, sale item

**Import**:
Anything a Launch brings from Earth: the Components, supplies, Robots and Rovers on the Launch manifest, listed on its Imports tab. Imports are limited by the Payload Mass and paid for with Funding.
_Avoid_: shipment, delivery, upmass

**Launch item**:
One of the things the data catalogue lets a Launch bring, with its mass and price, and a row on the Launch manifest's Imports tab. A Launch item is what can be chosen; an Import is what a Launch brings.
_Avoid_: import item, product

**Cargo**:
The Components aboard the Lander after it lands on a landing pad, and on a Robot's way to the Stockpile. The Lander can't leave until the Robot has taken them off. At the Stockpile they become stock, not cargo.
_Avoid_: payload, load

**Transit supplies**:
Three Earth Days of personal life support from landing for a passenger without a working berth. The deadline stays fixed if the Lander leaves without them.

**Return Mass**:
The combined mass of Exports and returning Crew the Lander can lift off the Moon. It can lift 100 kg on what it brings from Earth and up to 400 kg by burning propellant made at the base. Each returning passenger takes 100 kg and one of four seats.
_Avoid_: downmass, return cargo

**Samples**:
Rock and Regolith gathered by sample return, a bulk resource that no Plant makes or uses, sold as an Export to scientists on Earth. They sell for less the more have been sold. They can't be studied for Science at the base.
_Avoid_: specimens, rocks, souvenirs

**Precision optics**:
Permanence's Export: optical parts made in the Moon's vacuum, worth far more for their mass than circuit boards.
_Avoid_: lenses, mirrors

**Propellant**:
Liquid oxygen made at the base, a bulk resource apart from the Mission Director's oxygen. The Lander burns 2 kg of it to carry each kilogram above 100 kg of Exports, and it can be sold as an Export instead. It is the one bulk resource with a storage limit.
_Avoid_: fuel

**Lander**:
The reusable spacecraft that makes every Launch, flying between Earth and the base. It brings the Mission Director at the start of the Campaign and keeps them safe indefinitely while they live aboard, but it can't leave until they've moved into a Habitat.
_Avoid_: spaceship, ship, shuttle

**Launch**:
A single trip of the Lander from Earth to the base, carrying up to a fixed Payload Mass.
_Avoid_: shipment, supply drop, resupply run

**Stockpile**:
The base's stock of Components, and of bulk resources such as Regolith measured in kilograms, kept on the ground beside the landing site, where Robots load Components for Construction and Exports to carry onto the Lander on a landing pad, and unload spare Components recovered by dismantling, or Components carried off the Lander from a landing pad. It belongs to the base, not the Lander, and stays when the Lander leaves.
_Avoid_: cargo, cargo stock, inventory

**Regolith heap**:
The base's stock of Regolith as it lies on the ground: a heap of loose Regolith beside the stockpile's footprint, where the excavator tips what it digs, growing and shrinking with the stock up to what it holds, which is Regolith's storage limit without a Regolith bin.
_Avoid_: spoil heap, mound, pile

**Ice store**:
The base's stock of water ice as it stands on the ground: insulated containers beside the stockpile's footprint, where the Robot unloads what an Expedition brings back, showing more ice as the stock rises and less as it falls. It only shows the stock, which has no limit of its own: past its full containers, it shows no more.
_Avoid_: ice bin, ice depot, ice tank

**Payload Mass**:
The mass a Launch can carry, and the main limit on what can be imported from Earth.
_Avoid_: cargo capacity, weight

**Launch manifest**:
The list of what the next Launch is to bring from Earth: Components, supplies in set amounts, Robots, Rovers and booked Crew. Its cost is the Launch fee plus each item's price, or nothing while it is empty, and it must stay within the Payload Mass and the Funding balance, counting what the Exports aboard the Lander and to load will sell for first. It is paid for and locked as the Lander leaves Earth, and joins the base's stock as the Lander lands, except the Robots, which climb down and join the work, and any oxygen, water or food over the storage limit, which is lost.
_Avoid_: order, shopping list, cargo list

**Launch fee**:
The set amount of Funding every Launch costs on top of the price of what it brings.
_Avoid_: shipping cost, flight cost

## Construction

**Structure**:
Anything built in place on the base, such as a habitat module, a solar array or a landing pad. One that runs a recipe is a **Plant**.
_Avoid_: building, facility

**Plant**:
A Structure that runs a recipe, turning resources into products by itself once it is commissioned, such as the extraction plant that turns Regolith into oxygen, metals and silicon. A recipe is a Plant's inputs and outputs, not a Design. The Mission Director can switch a Plant off, so that it starts no new Batch, and back on, without dismantling it.
_Avoid_: factory, facility, Machine

**Decoration**:
A Structure there for how it looks and what it means, not for what it does: a flag pole, a founding memorial, a rock garden or the Mission Director's viewing area. It draws no power and makes nothing, but it wears and is maintained like any other Structure. The Base panel and build menu list them in a group of their own.
_Avoid_: ornament, monument, cosmetic

**Workshop**:
A Plant that makes spare Components from metals by default and can take a finite order for heavy Components, including propellant tank shells and vault sections.
_Avoid_: factory, fabricator, printer

**Domestic wastewater**:
Water the Crew actually use from the common supply and vault stores. Up to 200 kg waits for sampling or recovery. Industrial water and the Mission Director's share never enter this store.

**Advanced purification**:
A staffed project in which an engineer and scientists test a second filter using measured water recovery. Fitting one extra water purifier to a plant raises its return from 70% to 90% for future Batches.

**Carbon dioxide processor**:
A Plant that converts exhaled gas into breathable oxygen after the Carbon dioxide processing discovery and Design. Each 1 kg of oxygen equivalent yields 0.6 kg at 3 kW in one hour at full Condition.

**Oxygen equivalent**:
The mass of oxygen the Crew breathed from the vault supply, used to measure the gas collected from their breath.

**Water recovery plant**:
A Plant that cleans 4 kg of domestic wastewater in one powered hour at full Condition and returns 2.8 kg (3.6 kg with Advanced purification fitted) to common water storage. Water recovery is the staffed project and Design that enable it.

**Propellant plant**:
A Plant that makes propellant from Regolith. A large one makes three times as much, and holds no more of it: each holds a set amount, which is what the base's storage limit for propellant is made of, with any propellant tanks.
_Avoid_: refinery, fuel plant

**Optics works**:
A Plant that makes precision optics from silicon and metals, with water as coolant, which it never takes below the reserve. A grinding line makes them two and a half times as fast, for two and a half times the water.
_Avoid_: lens factory

**Spacecraft works**:
An undertaking at an Array works. An engineer converts locally made solar panels into spacecraft assemblies, each a 60 kg Export that counts as a result on arrival at Earth.

**Array works**:
A Plant that makes what a solar array is built from at the base, from silicon and metals, so that more power needs no Launch.
_Avoid_: factory, panel plant

**Greenhouse**:
A lit dome of growing racks: a Plant that takes water from the base's stock an hour's worth at a time and draws power day and night, and earns Science by rounds of growing. A shortage of either loses what it has grown of its round, and it starts a new one by itself once it is supplied. It never takes water below the reserve, and gives up its lamps before anything else goes without power.
_Avoid_: farm, hydroponics bay, crop module

**Growing hall**:
A long pressure vault of growing racks, a kind of Greenhouse, far dearer than the domes that earn as much, that takes less water for each Science, on a round longer than a Night.
_Avoid_: farm, large Greenhouse

**Automated experiments lab**:
A pressure module of experiment racks tended by robotic arms: a Plant that takes water and oxygen from the base's stocks an hour's worth at a time and draws power day and night, and while it has all three makes the Research Task running advance faster, by the same again for each lab. It changes no Research Task, and a shortage only stops the speed-up. It never takes water or oxygen below the reserve, takes and draws nothing while no Research Task is running, and gives up its power before anything else goes without.
_Avoid_: research lab, science lab, laboratory

**Infrared telescope**:
A large telescope whose near-infrared camera is cooled by boiling off the base's propellant: a Plant that takes its propellant an hour's worth at a time and draws power as a Night load, and earns Science by rounds of its own survey, at Night only. It can't observe while a lit Structure is within its dark radius. A shortage of propellant or power, or a light within its dark radius, loses what it has observed of its round. It never takes the propellant the Lander needs for the Exports set to load. The telescope, the optical one, is a different Structure.
_Avoid_: IR scope, cryogenic telescope

**Dark radius**:
How near an infrared telescope a lit Structure, one with a light radius such as a Light Mast, may stand before it stops the telescope observing. It is one kind of radius a Structure can be kept clear within; a quiet radius is another.
_Avoid_: light exclusion zone, no-light zone

**Radio telescope array**:
A field of antenna tiles whose signals a correlator combines: a Structure, not a Plant, that draws a steady power by day and at Night, takes nothing from the base's stocks, and earns Science by rounds of its own survey, through Daylight and Night alike. It is built with one antenna field, and works its round faster for each field it has. It can't work while a Plant is within its quiet radius. A shortage of power, or a Plant within its quiet radius, loses what it has done of its round.
_Avoid_: radio telescope, dish, antenna farm

**Antenna field**:
A square of antenna tiles that a radio telescope array works with; an array is built with one. More are Structures of their own, each placed beside a commissioned array or one of its fields, which it joins: once commissioned, each adds a field's work to how fast the array works its round, and nothing while Broken or without power. A Plant within a field's quiet radius stops the whole array. The array can't be dismantled while a field joins it, so its fields are dismantled first.
_Avoid_: antenna, station

**Quiet radius**:
How near a radio telescope array, or any antenna field joining it, a Plant, commissioned, not Broken and not switched off, may stand before it stops the array working. Another array isn't a Plant, so arrays never stop each other.
_Avoid_: radio-quiet zone, exclusion zone

**Round of growing**:
What a Greenhouse or growing hall grows towards, a set time of having its water and power, which earns Science by default or yields food in a fitted Structure. Each grows its own.

**Cultivation kit**:
An import fitted once to a Greenhouse or growing hall to enable edible rounds. Each sowing also costs one pack of nutrients. A fitted kit processes organic waste.

**Dietary variety**

The temporary increase in the wellbeing target after storing food from a Fresh round.

**Crop evidence**

A record of a retained Experimental harvest. A laboratory spends one per round of Cultivation trials.

**Organic waste**

The quarter of eaten Crew food collected for nutrient recovery. Each 5 kg batch supplies one 4 kg pack.

**Harvest**:
The food from a completed edible round. Only what fits in storage counts towards the first food harvest.

**Cold-trap ice line**:
A Plant that brings water ice in from a shadowed crater by a heated line, so that no Robot has to go on an Expedition for it.
_Avoid_: pipeline, ice mine

**Bucket-wheel digger**:
A Plant that digs Regolith by itself with a bucket wheel at the end of a conveyor, into the base's stock, at Night too while it has power to spare. It is built in place and runs by itself, so it is a Plant, not a Machine.
_Avoid_: excavator (the Machine), dredge, Regolith mine

**Batch**:
A game-hour of a Plant's recipe, or longer if its recipe says so, as a Workshop's and an array works' do: the unit a Plant works in. It takes the inputs as it starts and puts out the outputs as it finishes.
_Avoid_: job, run, cycle

**Construction**:
The process that turns a planned Structure into a working one through four stages: Site Preparation, Component delivery, Assembly and Commissioning.
_Avoid_: building (as a verb), placement

**Light Mast**:
A cheap Structure that lights up the area around it at Night, so the player can see what's happening. Darkness never stops work. It switches itself off to save power once its network's battery banks hold only enough for everything else through the rest of the Night and a reserve, so it never leaves the Habitat without power.
_Avoid_: lamp, floodlight

**Concentrator tower**:
A Structure of many mirrors throwing the sun onto one receiver on a tower, which generates in Daylight as much as a field of solar arrays, with far less to clean and repair.
_Avoid_: solar tower, power tower

**Whipple-shielded cabinet**:
A battery bank's cabinet with a thin bumper plate standing clear of it, which shatters a Micrometeorite before it strikes. Either size of battery bank can be built in one, chosen in the build menu; it is dearer and heavier than a plain cabinet, which stays on sale beside it.
_Avoid_: armoured battery, shielded battery

**Thermal store**:
A Structure of sintered Regolith that takes in heat by day and gives it back by night, storing as much as a row of large battery banks.
_Avoid_: heat battery, thermal battery

**Parking area**:
A cheap Structure of graded, marked ground with bays, each with a power socket, where the Robot parks Machines and Rovers together once they have nothing else to do, so that they stand tidily out of the way, plug in and keep warm through the Night. A bay holds one Machine or Rover.
_Avoid_: car park, garage, depot

**Site Preparation**:
The first stage of Construction, when the ground is cleared and graded for a Structure, and, for a Structure the regolith printer prints, the Regolith it is printed from is dug on the site, with none of it going into the base's stock.
_Avoid_: groundwork, levelling

**Major undertaking**:
A permanent expansion of a commissioned Structure. Each stage records the local share of its installed Component mass. An Extension offers another chance to install at least 75% locally made mass in one stage.

**Pressurised garden**:
A Major undertaking that doubles edible output and nutrient use in one growing hall. It needs life support from an occupied Crew vault. Each Harvest that adds food to storage counts once.

**Radio observatory**:
A Major undertaking on a radio telescope array. A scientist completes survey rounds separately from the automatic Radio sky survey.

**Advanced fabrication**:
An engineer making a thin-film solar panel from local metals and silicon at an Array works after Materials study. A locally made panel is an advanced Component. Its mass counts once when the solar array passes Commissioning.

**Component**:
A part needed to assemble a Structure, either delivered by Launch or fabricated locally.
_Avoid_: part, kit, material

**Assembly**:
The stage of Construction in which Components are put together into the Structure.
_Avoid_: building, fitting

**Commissioning**:
The final stage of Construction, when a finished Structure is tested before it goes live. Commissioning can fail.
_Avoid_: activation, startup

**Work Order**:
A unit of physical work generated by the Mission Director's plans, which Robots claim and carry out by themselves.
_Avoid_: job, task, order

## People and machines

**Robot**:
An autonomous humanoid worker that carries out Work Orders by walking to Machines and Rovers to position, programme and activate them, and by doing light Assembly such as unfolding a solar panel.
_Avoid_: drone, bot, unit, android

**Machine**:
A piece of automated equipment that carries out a process, such as printing a Structure from Regolith, once a Robot has positioned and activated it. Anything built in place that runs by itself is a **Plant**, not a Machine.
_Avoid_: device, equipment, building

**Rover**:
What a Robot drives, mainly to go on Expeditions, one at a time. The base starts with one. The Rovers Design allows a second by Launch. Both are parked, maintained and sent alike, and named by number.
_Avoid_: buggy, truck, vehicle

**Field evidence**:
A record brought home by a geologist riding with a Robot on a Prospecting Expedition to a known Deposit. Each record supplies one repeatable Field geology study.

**Field station**:
A powered Structure within 40 m of a known Deposit centre. Local Regolith shelters a geologist for two days of work, yielding two records instead of one.

**Expedition**:
A journey a Robot makes in a Rover beyond the base, returning some time later with resources, Science, or, from a Landmark, spare Components. Each takes a Rover and a Robot of its own, so a base has as many under way at once as it has free Rovers and Robots.
_Avoid_: sortie, trip, run

**Food**:
The shared stock of edible supplies in kilograms. Crew need 0.8 kg each per Earth Day. The Mission Director needs none. A working Large-scale Crew Habitat has room for 600 kg and an imported Food store adds room for 300 kg. Both start empty.

**Department**:
Workplaces for the same Crew specialism. A staffing target limits how many people work at once. A reservation keeps someone for a particular workplace until released.

**Productive shift**:
Eight hours of actual work by one resident, accumulated across interruptions and jobs. The daily limit resets at midnight.

**Weakest occupied network**:
The network serving a Crew vault with the lowest fraction of usable energy storage left. A network without storage counts as empty. During Night the comparison includes vaults vacated since dusk.

**Sustainable population**:
The minimum number of residents supplied continuously at full rations and normal power over a rolling Lunation. Visitors use supplies but do not count towards the minimum.

**Community facility**:
A dining hall, recreation room, communications room or exercise room. Each serves up to 48 residents at base with one specialist on shift and raises their Wellbeing target while powered.

**Wellbeing**:
A resident’s score out of 100 for living and working conditions. At least 70 is good. Below 40 work slows, and a Lunation below 25 prompts a request to return to Earth.

**Half rations**:
An order for all resident Crew to eat 0.4 kg of food each per Earth Day and work at 75% output. Each day adds half a day of food deficit.

**Infirmary**:
A Life Support Structure where one medic on duty can treat two residents at a time. A treatment bed does not replace a resident's berth.

**Medical kit**:
A Component imported by Launch. Assembly of an infirmary uses one kit. Each course of treatment in a staffed bed uses one more, even if interrupted.

**Emergency air**:
Six hours of personal oxygen for a Crew member whose vault cannot supply breathable air. Each person carries what is left when they move. Refilled from real oxygen stocks.

**Visiting researcher**:
A temporary scientist with a sponsored return flight. Visitors need a berth and supplies. Their work helps research, but they earn no resident wages and do not count towards resident goals.

**Crew**:
The people living at the base besides the Mission Director. Each resident needs a powered berth, oxygen, water and food.

**Booking**:
A named passenger on the Launch manifest with a seat and a reserved berth. Editable until the Lander leaves Earth.

**Expansion forecast**:
The Launch manifest's comparison of the current population with the proposed passenger list. It shows the lowest stocks and stored power through dawn, who faces the first shortfall and when to intervene.

**Resilience comparison**:
A read-only replay of Crew supplies through Night and dawn. It compares ordinary operation, a lost harvest and loss of the largest active recycler of each kind, including whether an extra delivery prevents harm.

**Lunar university**:
A powered staffed or insulated laboratory teaching one resident at a time. A mentor with one completed shift trains a learner for four working hours. Graduates keep their original Specialism and can work in their new one.

**Specialism**:
A recruit's qualification as a scientist, engineer, botanist, technician, geologist or medic.
_Avoid_: colonists, astronauts, settlers

**Habitat**:
A Structure in which people live, which provides life support and, once shielded or if it is a Buried Habitat, protection from radiation. The Mission Director lives in one at a time, and can move from one to another.
_Avoid_: accommodation module, hab, living quarters

**Buried Habitat**:
A Habitat built under the Regolith, with neither Regolith shielding nor a water wall over it, that cuts the Radiation Dose rate far enough for the Mission Director to live past the limit behind a water wall.
_Avoid_: bunker, underground base, deep Habitat

**Large-scale Crew Habitat**:
A pressure vault for two dozen Crew, three Buried Habitats' worth of vault sections, stocked with a Lunation of their oxygen and water before it is sealed. Its 24 berths and protected stores are separate from the Mission Director's Habitat. An empty vault draws power only during a load test.
_Avoid_: colony, settlement, crew quarters

**Usable spare berths**:
How many extra residents a Crew vault can power for the next minute after reserving berths and power for booked passengers on the same network.

**Berth check**:
A Crew vault passes when its own network supplies a full game-minute of power for at least one berth, on trial or occupied.

**Water wall**:
Bladders of water laid over a Habitat's Regolith shielding, filled from the base's water, which cut the Radiation Dose inside further than Regolith alone.
_Avoid_: water shield, water jacket, tank

**Vault cistern**:
Cells of water sunk round a Buried Habitat, filled all at once from the base's water, which cut the Radiation Dose inside further than the Buried Habitat alone. It is filled by a water wall's rules, and the code models it as one.
_Avoid_: water jacket, tank

## Condition

**Condition**:
How intact a Structure, Machine, Robot or Rover is, from 100% down to 0%. Hazards wear it down, and performance drops as it falls.
_Avoid_: health, HP, durability

**Broken**:
The state of something whose Condition has reached 0%: it stops working until repaired, but is not destroyed.
_Avoid_: destroyed, dead, disabled

**Diagnosis**:
A technician's first check of a fault during Maintenance. The Robot works throughout the check.

**Assisted repair**:
After Diagnosis, a technician helps a Robot restore Condition. Preventive cleaning of solar arrays needs no Diagnosis.

**Maintenance**:
Work Orders that restore Condition, using up spare Components.
_Avoid_: repair job, servicing

## Resources

**Regolith**:
The loose rock and soil covering the lunar surface, treated as a resource, such as a building material or a source of oxygen and metals.
_Avoid_: soil, dirt, sand

**Survey**:
A type of Expedition that studies the ground far from the base and earns Science, bringing nothing back to store, and may find an Observing site. It can be sent again and again, unlike an Expedition to a Landmark.
_Avoid_: study, scouting

**Observing site**:
A circle on the map, a dark site or a radio-quiet site, that a Survey finds once the Design of a telescope that needs one is unlocked. An infrared telescope standing wholly on the dark site, or a radio telescope array on the radio-quiet site, works its rounds faster. It is not a Deposit.
_Avoid_: dark zone, quiet zone, observatory site

**Deposit**:
A circle on the map where the ground is richer in a resource, a metals Deposit or a silicon Deposit, that the first Prospecting Expedition back for that resource finds. An extraction plant or a large extraction plant standing wholly on it makes more of that resource while it runs for metals and silicon. It doesn't run out, and every Deposit is of the one grade the data catalogue sets.
_Avoid_: node, vein, resource patch

**Landmark**:
A named place beyond the map that a Robot can survey once, on an Expedition to it, such as the old landing site, the lava tube skylight or the far crater rim. It brings back Science or spare Components, and finds no Observing site or Deposit. It is not an Observing site or a Deposit, which are on the map.
_Avoid_: destination, point of interest, site

**Outpost**:
A robotic facility built at a surveyed Landmark in three towed deliveries. A Robot and Rover make each trip. The Remote research station at the lava tube skylight earns Science on commissioning and after each supplied 30 Earth Days. The Heritage monitoring Outpost at the old landing site earns Funding. The Crater mapping Outpost at the far crater rim earns both Funding and Science. A resupply Expedition adds one period on unloading.
_Avoid_: Field station, survey reward

**Prospecting**:
A type of Expedition that brings back metals or silicon from a site richer than the base's own Regolith. The first one back for a resource also finds that resource's Deposit. On further trips there without a geologist the Robot processes part of the load for spare Components or Science.
_Avoid_: scanning, exploring

**Sample return**:
A type of Expedition that brings back samples to sell as an Export, and the Design that offers it.
_Avoid_: sample run, collecting

**Storage limit**:
How much of a life support stock, of propellant or of Regolith the base can hold, as the data catalogue sets: of a stock, in the base's own tanks and its storage tanks; of propellant, in its propellant plants and propellant tanks; and of Regolith, in its heap and Regolith bins. What doesn't fit is lost. A Plant that makes only that stock waits for room instead of making more, and the status panel says the stock is holding full. Domestic wastewater has a separate collection limit. Water ice and the remaining bulk resources have none.
_Avoid_: capacity, cap, maximum

**Storage tank**:
A Structure that raises a stock's storage limit once it is commissioned, shipped empty and cabled to draw a little power through the Night: a water tank, an oxygen tank, the large insulated sphere with a cooler, or a propellant tank, a fat silver capsule with a cooler. It holds its share of the stock, which it loses if it is Broken and loses little by little with no power at Night. A **Regolith bin**, an open bay of metal walls the excavator fills, is one too, but needs no power or cable, as Regolith keeps without it.
_Avoid_: silo, reservoir, water wall

**Reserve**:
The part of a life support stock kept for the Mission Director, set in the data catalogue in Earth Days of what they use. Nothing else that takes from the stock, such as a Plant using water as coolant, may take it below that, so that nothing else can kill them.
_Avoid_: buffer, safety stock, minimum

## Hazards

**Hazard**:
An environmental threat that damages or wears down the base, its Robots or the people living there.
_Avoid_: disaster, event

**Dust**:
The fine, abrasive fraction of Regolith considered as a Hazard: it wears equipment out and coats surfaces.
_Avoid_: regolith (when the hazard is meant)

**Plume Ejecta**:
Dust and rock blasted outwards by a landing or departing lander, which damages nearby Structures until a landing pad exists.
_Avoid_: blast, exhaust damage

**Solar Particle Event**:
A burst of solar radiation, announced a few hours in advance, during which people must be inside shielded Structures.
_Avoid_: solar flare, radiation storm

**Radiation Dose**:
The total radiation a person has absorbed. It rises faster the less shielding they have, never falls, and at the limit they die. Each Crew member keeps their own dose through Earth rotations.
_Avoid_: exposure, rads

**Micrometeorite**:
A tiny, fast-moving particle from space that damages whatever it hits.
_Avoid_: meteor, space debris

## Time

**Earth Day**:
A 24-hour period, the unit the game clock counts in.
_Avoid_: day (unqualified), sol

**Lunation**:
One full cycle of Daylight followed by Night, repeating on a fixed schedule.
_Avoid_: lunar month, day (unqualified)

**Daylight**:
The part of a Lunation when the sun shines on the base and solar power works.
_Avoid_: day, daytime, lunar day

**Night**:
The part of a Lunation when the base gets no sunlight, so solar power is unavailable and the base runs on stored power.
_Avoid_: dark period, lunar night

**Independent supply**

The Act 8 rolling test of 120 supplied residents over three Lunations. It checks five essential stocks, supply landings and local replacement of consumed spare Components. The final Milestone also requires a result in every Lunation from one Major undertaking.
