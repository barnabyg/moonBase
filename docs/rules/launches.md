# Launches and the Lander

The Mission Director starts with the Programme Grant as Funding. "Launch manifest" opens the screen where you choose what the next Launch brings: Components whose Design is unlocked, oxygen and water, once the Robots Design is unlocked, extra Robots, and, once the Rovers Design is, extra Rovers, which cost what a Robot does and are set down beside the Lander as it lands (see [Machines and the Rover](machines-and-the-rover.md)). Bars show the manifest's Payload Mass against the Launch's limit and its cost (the Launch fee plus each item's price, or nothing while empty) against the Funding, and stay in sight as the list scrolls. Each item's row says how much the base already has of what it brings, kept up to date as the game runs on, with "None" fainter so that what it does have stands out, and apart from that anything on a Lander that has left Earth or waiting aboard to be unloaded. This only informs: nothing stops the player ordering more.

The items are listed in groups: first Supplies, the oxygen, water and spare Components a base keeps on buying, then the Tech Tree's categories in its order, each with the other items of its Designs, so that a Robot is under Mobility, where the Robots Design is. A group shows once it has an item unlocked, always in the same place, and items keep their order within it, so an unlocked Design adds rows but never reorders them. Once more than 30 items are listed, which is more than a Campaign starts with, a box beside the bars finds an item: type part of its name, of what it is for, or of its group's name, and only the items with every word typed stay listed, with how many that is out of those listed. Only the player changes what is typed: the game running on, even at 20x, leaves it and the caret alone, and it stays while the screen is closed or the Exports tab is open, until "Clear" empties it.

Unlock the Large-scale Crew Habitats Design, then commission the first Large-scale Crew Habitat to order **Packaged food, 32 kg** ($4M) and a **Food store** (100 kg, $25M) under Supplies. The same tab sells Cultivation kits and Nutrients for [edible rounds](plants.md#edible-rounds). Each working vault adds 600 kg of room with no food. Each empty store adds 300 kg on landing, even on a landing pad, before the food is unloaded. If capacity falls, existing stock stays. Any incoming food that does not fit at landing is lost.

Under **Crew**, choose a commissioned vault connected to enough power for the occupied and reserved berths. Book a scientist, engineer, botanist, technician, geologist or medic. Each costs $20M and counts as 150 kg against Payload Mass. Each resident earns $1M per full Lunation from moving in until take-off. Visitors and passengers in transit earn no pay. One specialist can travel alone. "Suggest four with food" adds the first four specialisms and three packs of food together, 696 kg and $242M including the Launch fee on an empty manifest. Remove passengers individually and adjust food under Supplies.

**Next pay** shows the amount and date for the next group due. Funding covers whole Lunations for current employees after setting aside the unpaid manifest and any arrears. The projection includes booked recruits, planned returns and the proceeds of planned Exports. Future research income counts only when earned.

A shortfall becomes **Wage arrears**. Existing bookings stand. You can remove passengers and order supplies but cannot hire more people. After three Earth Days unpaid, the wellbeing target drops by 70 for employees. Life support continues. Sell Exports, finish paid research or reduce the manifest. Any free Funding pays arrears each minute, even if all residents have left. Full repayment restores hiring and removes the penalty.

From the repository root run `npm.cmd run try -- payroll`. Open Launch manifest. A $154M food order leaves $3M in arrears. Check the grace deadline, close the panel and run four game hours. The Lander sells $600M of precision optics. Funding rises to $751M after repayment. Reopen the manifest and book a specialist.

Each of four seats reserves a particular berth, preventing dismantling. At Earth departure, recheck the vaults in booking order. Release invalid bookings with a reason, charge once for what remains and offer new candidates for the locked seats. On landing, unload supplies first, then move each passenger into their reservation. If a berth is unavailable, try another powered berth or keep the passenger aboard.

**Stranded passengers** each have three Earth Days of transit supplies from landing. Launch manifest shows the remaining minutes, deadline and who can fly. Prioritise repair at the vault with spare Components in stock, or restore power. Choose a working destination and **Relocate** each passenger into a free berth. This starts local demand without another recruitment fee.

Stranded passengers have first claim on return seats in booking order, at 100 kg each. Add 200 kg of propellant per extra seat after the first. **Send the Lander** refuses to leave anyone behind. **Confirm partial evacuation** sends only those who fit. Those left at the landing site have the same deadline to move into a vault, even while the Lander is away. At the deadline anyone still waiting dies. Those taking off that minute have flight life support.

Open **Crew jobs → Crew vaults** to compare occupancy, bookings, protected stores, backup and load by power network. Usable spare berths show how many additional residents a vault can take for the next minute with all bookings honoured. Vaults on one circuit share the same power margin, so check again after each move. A transfer within a network can use power released at the source.

Choose **Resident to move** and **Move to**. Check the destination’s daily oxygen and water needs, its new load and its load with bookings. Choose **Move resident** once for each person to move, including for a partial evacuation. A full, Broken, disconnected or underpowered destination explains what to change. Network demand and occupancy change immediately. Protected supplies and remaining backup stay in their own vault. Residents keep their emergency air, deficits and careers.

A resident in a Broken or unpowered vault can move to a spare berth. In Launch manifest choose a different powered Destination vault and select Relocate beside the resident. The move transfers the load and keeps their emergency air, deficits and career.

From the repository root, run `npm.cmd run try -- crew-rescue`. Open Launch manifest and try moving Nia while the vault is Broken. Confirm partial evacuation. After one Earth Day, relocate the three remaining passengers to the repaired vault. Expect three occupants and Nia on her way to Earth.

In **Expansion forecast**, compare Current (residents and any locked supplies) with With manifest (departures, cargo and the new arrivals). Times run from now. Food days for incoming passengers start at landing. The lows include consumption before delivery, the amount that fits at landing, the local stores accessible to each vault and power on each occupied network through the first full Night starting after landing and its dawn. The comparison also allows time for another round trip when cargo is locked. The estimate holds Condition and existing loads steady. It excludes future damage, repairs, unbuilt equipment and unbooked supplies. Plant output, staffing and the next batch are conditional. Compare output with the largest producer offline.

If an edible crop is growing, compare the stock-only case with the next harvest if its power, supplies and staffing last. The shortfall includes food missed before landing even if a delivery covers every meal afterwards. Half rations stretch food but slow tending. Look for a later date and check the botanist's work deadline.

The first projected shortfall names the person at risk. The earliest extra delivery allows for the current flight leg, remaining Payload Mass, Funding and a further round trip when locked. Robot handling times are a lower bound. An occupied Lander or unfinished loading can prevent dispatch. Skip stops on warnings, including when a day remains to intervene, then at seven, three and one days for stocks or 24, six and one hours for power. New threats in flight give warnings without cancelling a valid booking.

Before sending a risky passenger manifest, change the order or choose **Accept risk**. Editing passengers, cargo or rations clears acceptance. A risky addition or cargo change while away needs **Accept risk and apply edit**. Acceptance cannot override an unavailable berth, broken connection, seat, mass or Funding limit.

With residents on the Moon, choose **Compare resilience** in Expansion forecast. Each run starts at the displayed time. Ordinary operation includes flights in progress and minute-by-minute power allocation through Night, shifts, inputs, Batch completion and storage limits. Existing equipment wears and solar arrays collect Dust in Daylight before power is allocated. Future repairs, construction and random events are excluded. Compare the minimum accessible stocks and occupied vault backup, when they occur, the first residents short and the first new treatment or death. Backup use marks the start of a power shortfall.

The failure runs discard the next completed harvest or switch off the largest active water recycler or carbon dioxide processor for the whole period. Each extra delivery tests adding one matching pack to the manifest and sending the Lander immediately if home. Check the refusal if the order or departure is impossible. The comparison spends nothing and makes no edits. Recheck after changes.

From the repository root, run `npm.cmd run try -- purification`. Pause, open Launch manifest and choose Compare resilience. Expect a lower water minimum with the plant offline. Check Extra water for the delivery or refusal. Close and verify that the Lander is still home.

From the repository root, run `npm.cmd run try -- crew-launch`. At 20x add one 32 kg food pack and book Nia. Expect 40 days after landing. Book Esteban, Yuki and Ada too and expect 10 days. Remove the pack to see the first shortfall. Accept risk and remove Ada to see the warning require a new decision.

Each occupied vault draws 1 kW plus 0.25 kW per resident. Every Earth Day each resident uses 0.84 kg oxygen and 3.5 kg water, first from common stock above the Director's reserve, then from their own vault. Protect 14 days of resident demand from industry, counting local stores only towards the needs of their occupants.

The occupied vault pop-up shows food duration for all residents, remaining backup, names and the earliest active deadline for those affected. "Half rations" halves food use to 0.4 kg per person per Earth Day and reduces work output by 25%. Each day of half rations adds half a day of food deficit. The forecast names those first at risk of losing work or dying and counts down even with ample stock. Skip stops at new warnings, including seven, three and one day left. "Full rations" restores normal consumption. Each day of full supply clears one day of the corresponding deficit. The resident keeps their deficits and remaining emergency air across moves and reloads.

- Water deficit stops work at one day and kills at three. Food deficit stops work at five and kills at fifteen.
- After oxygen or [power](power.md) fails, personal emergency air lasts six hours. Restored breathing supplies can refill it at up to one minute per minute, using extra oxygen from shared stocks above the Director's reserve, then local stores.
- Each minute consumes supplies before delivery. Exactly enough to reach landing suffices. Skip stops at new dangers. Death releases the berth and the assignment. Launch manifest records the name, time and cause. Even after the last Crew death, recruitment remains possible. Only the Mission Director's death ends play.

To try it from the repository root, run `npm.cmd run try -- crew-emergency`. Open the Large-scale Crew Habitat. For four residents with 32 kg, switching to half rations raises food duration from ten days to twenty but stops work after ten days. Restore full rations and import more food before then.

### Community facilities

Unlock **Large-scale Crew Habitats** and open **Life Support** in the build menu. Each room takes two vault sections and one airlock. It draws 1 kW even while unstaffed. Dust costs 0.02 Condition points per hour. Below 70% the Robot schedules Maintenance with one spare Component per 20 points lost, rounded up.

In **Crew jobs**, assign a botanist to the dining hall, an engineer to the recreation room, another engineer to the communications room and a medic to the exercise room. Check **Community** for the number served by both dining and recreation, each service's staffed capacity and the next unmet need. Use workplace limits, priorities or reservations to keep staff available. Switch a room off in **Base** to release power and staff. Switch it on and let a minute pass to reconnect it.

Each intact, powered room with a worker on shift serves up to 48 permanent residents at base in roster order. Additional rooms of the same kind serve the next residents. Each distinct service adds 5 to the Wellbeing target while available. It offsets crowding without adding berths or replacing food. A break, power cut or breakdown removes that benefit until service resumes.

### Wellbeing

Open **Crew jobs → Wellbeing** for the share in good wellbeing and the most common unmet needs, ranked by number affected. Check each resident’s **Career** for their trend, target, time on half rations, recent full shifts and any return deadline.

Each posting begins at 80 out of 100. Each minute the score moves towards a target at five points per Earth Day. The target starts at 90. Subtract 60 for half rations, 15 when all 24 berths in the home vault are occupied and 10 after three consecutive Earth Days with full shifts. Restore Full rations, move one person to a vault with room or reduce staffing for a day. The workload penalty ends at the close of a day with fewer than eight hours worked.

70 or more counts as good. Below 40, multiply the work rate after experience and rations by 75%. After a continuous Lunation below 25, the resident asks to return to Earth. Reaching 25 clears the request and resets the clock. No seat is reserved and nobody leaves automatically. Use **Return** under Imports to arrange a flight.

From the repository root run `npm.cmd run try -- wellbeing`. Pause and check Nia’s Career. She has requested a return. Her work rate is 56.25%. Restore Full rations in the Large-scale Crew Habitat. Her rate rises to 75% immediately. After one Earth Day she reaches 25, her request clears and all four residents remain.

### Medical care

In **Crew jobs**, check **Medical care** before assigning engineers or technicians. Each completed hour of their productive work carries a 0.5% chance of injury. Partial hours carry over. Residents fall ill after using an hour of emergency air, a day of water deficit or five days of food deficit. Skip stops at the warning. Those affected leave work and keep their berth. Check their name, cause, recovery estimate and Career.

With Large-scale Crew Habitats unlocked, build an infirmary under Life Support with two vault sections, one airlock and a medical kit. Import extra kits at 10 kg and $5M each. Keep 1 kW connected, book a medic and set **Medics to assign** to 1. One medic on an infirmary shift covers two beds. A medic running an exercise room cannot cover beds at the same time. Give infirmaries higher priority or reserve their staff. Patients with a kit already in use go first, then others in roster order. One kit is spent at admission. Only beds with a kit count towards cover, including patients already supplied. Allow one per twelve permanent residents, rounded up. Visitors can use care but do not increase the Milestone target.

Restore full food, oxygen and water. Each supplied minute counts for one minute of recovery in the vault or six in a staffed bed. A full course takes 24 hours in the vault or four in the infirmary. Losing power or the medic returns patients to vault recovery without losing their progress or kit. The estimate assumes current staffing and full supplies. The estimate includes time to bring every deficit below its illness threshold. Treatment never lowers [Radiation Dose](radiation.md) or reverses medical removal.

### Return to Earth

While the Lander is landed, open Launch manifest and choose **Return** beside a resident or **Keep** to undo. A passenger uses one of four seats and 100 kg of Return Mass. One can go alone on the fuel from Earth. Four require 600 kg of propellant and leave no space for Exports. Anyone waiting aboard for a berth takes priority.

Before selecting another passenger, check which Exports would have to stay behind, lost proceeds, propellant burn and any Launch shortfall. The preview keeps Exports in catalogue order and reserves the propellant needed to lift the combined load. Choose your own reductions under Exports before selecting the passenger. Cargo a Robot has already collected must fly. If the next Launch now costs too much, remove imports or change the return plan.

Close and **Send the Lander** to lock the return. Jobs, occupied berths and local demand end at take-off, one game-minute later. Once the Lander reaches Earth you can book fit people again with their experience, health record and [Radiation Dose](radiation.md#crew-careers) intact.

"Projected residents" defaults to residents plus bookings minus planned returns and previews full rations of 0.8 kg per Crew member per Earth Day. Zero residents means no demand. The Mission Director needs no food. Compare food now with the stock and capacity if the manifest landed now. A warning shows how much would be lost and when another pack would overflow. For example, one pack lasts four residents ten Earth Days.

Once the Mission Director has moved into a Habitat, "Send the Lander" sends it on its round trip: it flies to Earth, turns around there and flies back to land on the same spot. You can change the manifest until the Lander leaves Earth; then it locks and its cost comes off the Funding. It can never cost more than the Lander can pay as it leaves (see [Exports](exports.md)). When the Lander lands, its Components join the base's stock and its oxygen and water the life support stocks, up to their [storage limits](plants.md), and a new, empty manifest starts. The base carries on while it is away. Running out of Funding never ends the Campaign by itself.

**Plume Ejecta.** Every take-off and landing at the landing site blasts the ground round it, wearing down the Condition of every Structure within reach.

**Landing pads** stop that. A landing pad can go anywhere clear of other Structures, but its pad panels and beacon must come by Launch. Once it is commissioned, the Lander lands and takes off there with no Plume Ejecta, and the danger zone disappears. On the pad, oxygen and water still arrive as the Lander lands, but the Components stay aboard until an unloading Work Order has a Robot carry them to the stockpile, and the Lander can't leave until it has. If the pad is dismantled or Broken, the Lander uses the landing site again.
