# Exports

Wafers, circuit boards, metals, propellant, precision optics, samples and spacecraft assemblies are Exports. A Plant's rate is what limits circuit boards, but metals are cheap to make and sell for little by the kilogram, so they run into the Return Mass instead: they are for filling what the circuit boards leave of it, and a full Return Mass of them doesn't pay the Launch fee. The Launch manifest screen's Exports tab sets how many kilograms of each to load, against the Lander's Return Mass and the base's stock, with what they will sell for. Its Aboard column shows the kilograms of each already on the Lander, until they are sold. They can't be changed while the Lander is away.

The Return Mass gauge includes 100 kg per [return passenger](launches.md#return-to-earth). Only Exports earn Funding.

Propellant raises the Return Mass. The Lander carries 100 kg on what it brings from Earth, and a kilogram more for every 2 kg of propellant in stock, up to 400 kg. It burns only what it needs, as it takes off. Propellant loaded to be sold doesn't count, as it can't be burned as well. So the Return Mass reaches its 400 kg with 600 kg of propellant to burn, and one trip can use at most 1,000 kg, burning 600 kg to lift 400 kg of propellant to sell. 2 kg of propellant would sell for $2.40M, so while it is short it is worth burning to carry circuit boards, samples or precision optics, not metals. A base with more than it can sell can burn it for anything. How much the base can hold has a limit (see [Storage limits](plants.md)).

- **At the landing site**, Exports stay in the base's stock until take-off, then go aboard (as much as is left).
- **On a landing pad**, setting them raises a loading Work Order, and a Robot carries them aboard. Until it picks them up, changing the amounts changes what it carries and clearing them cancels the loading; once it has them, changes and sending the Lander are refused until they are aboard. You can then set more for another round of loading.

## Mass driver

Select the [commissioned mass driver](construction.md) in Base. Use “Confirm section 1”, “Confirm section 2” and “Confirm section 3” as free metals become available. Each spends 1,500 kg immediately. At 4,500 kg installed, “Order shipment” sends another 500 kg of metals to an orbital fabricator. Check the shortage or what will remain before committing. Metals set aside for loading stay available to the Lander.

The driver needs 20 kW for 48 productive hours. “Switch off” pauses it without losing progress. “Switch on” lets it resume when power is available. A Broken or underpowered driver also waits without drawing power. Skip to next event can stop at completion. Check Notifications for the $200M payment. The base may have only one shipment outstanding across all drivers. Even if the selected driver is off or Broken, ordering commits the metals immediately. Wait ten Earth Days from payment before ordering again on any driver. Nothing repeats automatically. The Lander can be away throughout. Neither the shipment nor its payment counts towards Earth sales, spacecraft assemblies or Milestones.

## Orbital refuelling

Unlock Propellant production and open Launch manifest → **Orbital refuelling**. A visiting tanker offers $300M for 1,000 kg of propellant including ascent fuel. The first offer opens at unlock, or on loading an older eligible Campaign. It closes exactly five Earth Days later. New windows open every 20 Earth Days from the first opening. The tab stays available between offers and shows when the next one opens. You can ignore them without penalty.

Check the opening, closing and next opening times. The free stock excludes propellant set to sell and fuel needed for passengers, Exports aboard and pending loading. The panel shows how much would remain free or how much more stock and tank capacity you need. With 600 kg reserved for lift you need 1,600 kg in stock. Choose **Confirm refuelling** for immediate payment once per window. The panel reads Fulfilled and Notifications records the receipt. This works while the Lander is away and leaves the manifest unchanged. Only deliveries to Earth count towards Export Milestones.

## Spacecraft works

In Crew jobs, choose a commissioned Array works. Run Solar panels at 4 kW with metals and silicon. Assign an engineer to the Spacecraft works. The foundation takes an array mast and a spare Component, installation takes a solar panel and a spare Component, and commissioning takes two spare Components. A repeatable extension takes a solar panel and a spare Component. A locally made panel supplies 60 of the extension's 80 kg, exactly 75%.

Each four hours of engineer work converts one unreserved local solar panel into one **60 kg spacecraft assembly**. Keep the panel line running. Under Launch manifest → Exports, enter multiples of 60 kg. One leaves 40 kg for other Exports on the standard flight. Two need 40 kg of propellant with no other load. Each earns $120M and one result when the Lander reaches Earth, even if the works has stopped. To earn results in separate intervals send separate flights.

## Samples

**Samples** are what a sample return Expedition brings back (the Sample return Design, 40 Science past Survey Expeditions): 40 kg in 8 Earth Days. No Plant makes or uses them, and they can't be studied for Science, so they are only for selling, against the Return Mass like any other Export. They always earn more per kilogram than circuit boards ($3M) and less than precision optics ($6M). The first samples are worth the most to those who study them.

| Samples sold so far | Price a kilogram | 40 kg at that rate |
| ------------------- | ---------------- | ------------------ |
| Under 40 kg         | $4.25M           | $170M              |
| 40 kg to under 80   | $4M              | $160M              |
| 80 kg to under 120  | $3.75M           | $150M              |
| 120 kg and over     | $3.5M            | $140M              |

Samples that cross a step as they are sold sell part at each price: with 20 kg sold, 40 kg more sell for 20 kg at $4.25M and 20 kg at $4M, $165M. The save keeps the kilograms sold so far, and every value the game gives samples counts from it: those aboard sell after those sold, and those to load after those aboard. The Exports tab's Value says what the samples set to load will sell for, as it does for every Export, and the samples' Price says what the next kilogram would sell for, after those sold, aboard and to load, such as "$4M a kg next"; hovering over it gives the whole table. The Guide's Launches and Funding topic gives it too.

The Exports are sold when the Lander reaches Earth, before the manifest is paid for as it leaves, so the manifest's cost may be up to the Funding balance plus what the Exports aboard and to load will sell for, samples at the prices they will fetch, and the Launch manifest screen counts their value alongside the Funding. The Exports to load count for as much of each as the base still has in stock, as the Lander takes no more. They can still be lowered, and the stock can run short of them as Plants use it, so the Lander can't be sent while the manifest costs more than they and the Funding come to; it says so, and the Imports tab warns of it. Once it is sent, they go aboard before anything else can use them.
