# Condition and Maintenance

## Technician assistance

During Maintenance, open **Crew jobs**. Set **Technicians to assign** to 1 and leave **Maintenance limit** at 1. A powered vault supports one technician helping the first eligible visit in Work Order order. Awaiting spares, loading, travel and Robot self-repair still take their usual time. They use no technician minutes.

- **Diagnosis** takes 10 minutes of technician effort while the Robot restores Condition at its own rate.
- **Assisted repair** adds the Robot's rate multiplied by the technician's work factor, including rations and experience. At full rates a two-hour repair takes 65 minutes on site.
- **Preventive cleaning** applies that help immediately when a Robot cleans a solar array. It costs no spares.

Compare the current step's remaining minutes alone and staffed, assuming unchanged Robot speed and supplies and allowing for the technician's shift. Set the staff count to 0 to withdraw help. The Robot carries on alone. Diagnosis and completed work stay with this visit through breaks and saves.

## Wear and automatic Maintenance

Every commissioned Structure, Machine, Rover and Robot has a Condition, from 100% down. The Base panel shows it, rounded to the whole percent. Things that wear it down:

- **Dust:** a rate for each hour something operates, set by type. A Structure to do with power operates only while powered; one without, such as a landing pad, always does. Machines and Rovers wear while working or driven, Robots while not idle.
- **Plume Ejecta** (see above).
- **Micrometeorites:** strikes at random, without warning, each hitting one Structure, Machine, Rover or Robot and taking a random share of its Condition.
- **The cold of Night:** Machines and Rovers left unpowered (see [Machines and the Rover](machines-and-the-rover.md)).
- **Dust coating:** solar arrays also gather Dust coating in Daylight, which cuts their output on top of any wear.

Below a threshold, things work less well in step with their Condition: solar arrays generate less, battery banks store less (losing any energy above what they can now hold), Light Masts light a smaller circle, Plants run slower, telescopes observe more slowly, and Machines and Robots work and move more slowly. A Rover drives more slowly, on the map and beyond it, so an Expedition keeps it away longer, and wears it the more for that (see [Bulk resources, digging and Expeditions](bulk-resources.md)). The power figures and forecasts follow. The Habitat, shielding, landing pads and storage tanks work fully until Broken.

At 0% a Structure or Machine is **Broken**: it stays where it is but stops working. A Broken battery bank loses its stored energy, a Broken storage tank loses its share of the stock it holds, and a Broken Habitat loses its power and shielding, which kills the Mission Director if they live in it. A Broken Machine gives up the Construction stage it was on until another is free or it is repaired. A Broken Rover can't be driven, and one too worn to come back from an Expedition isn't sent on it: the Expeditions screen says what each type would cost it, and the status panel warns once it is too worn to go for water ice. Robots are never Broken.

**Maintenance.** Once something's Condition falls below the Maintenance threshold, or it is Broken, a Maintenance Work Order is raised for it. The Robot loads spare Components at the stockpile, carries them over and restores it to 100%, using spare Components in proportion to the Condition restored. If the base's stock has too few, the Work Order waits, the Work panel says how many more it needs and to put spare Components on the Launch manifest or make them in a Workshop (see [Plants](plants.md)), and the Robot does other work meanwhile. With resident Crew, open a Structure awaiting Maintenance and choose "Prioritise repair" to give it first call on spare parts and the next free Robot. Existing visits continue. "First in Maintenance" marks the front of the queue. The player never repairs anything: hovering over a Condition in the Base panel says repairs are automatic, the Guide explains them, and the notifications that something needs Maintenance or is Broken say the Robot will repair it. A solar array whose Dust coating passes a threshold is cleaned the same way, without spares, on the same visit as any Maintenance it is due. Nothing that is to be dismantled is maintained, and a Machine busy with a Construction stage is maintained once it is idle again, unless it is Broken.

**Spare Components forecast.** The status panel shows how long the spares will last at the current rate of wear (including the average Micrometeorite damage), after the spares already claimed. While a Workshop is making more than is used it says how fast they are rising instead. It reads what the Workshop makes the way the oxygen and water forecasts read their Plants: a batch late, as a batch's spare comes only as it finishes, and counting on none through a Night. So in Daylight it follows the rate to nightfall, then the wear through the Night, and so on through the Lunations ahead; at Night it looks as far as the next Daylight, and says "enough until Daylight" if they last. A Workshop switched off, Broken or waiting for metals counts as making nothing, and the line names one that is switched off. Each warning is given once, until more spares arrive, by Launch or from a Workshop, or the forecast recovers well clear of the warning levels.

## Fitting a dust screen

After researching Electrodynamic dust screens, open any commissioned unscreened solar array and choose "Fit dust screen · 1 spare Component + Robot". "Dust screen ordered" means a Robot will fit it on a separate Maintenance visit after any repair or cleaning due. The order waits for a spare if necessary. With resident Crew, "Prioritise dust screen" moves the visit to the front of the queue. The Robot collects one spare Component and takes the usual repair time to fit the screen. Dismantling before completion cancels the visit and returns any spare taken.

At "Dust screen installed", Dust starts settling at a quarter of the ordinary rate, just as on new screened panels. Existing Dust, Condition, the mast and the panels stay as they were.
