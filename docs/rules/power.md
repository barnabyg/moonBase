# Power

## Crew vaults

Select a commissioned Large-scale Crew Habitat in Base. Its 24 berths are dormant at 0 kW. “Connect power” requests a Robot to lay cable to a working network. Choose 1 to 24 berths and inspect the Night reserve or shortfall before “Test load”. The preview uses this network’s charge, remaining Daylight, current generation and demand through dawn, with discretionary Plants and Night loads off. A projected shortfall on the Mission Director’s network warns of danger.

An active vault draws 1 kW plus 0.25 kW per berth. Four berths draw 2 kW, or 456 kWh over a full Night. Testing uses real power until “Stop test”. A full minute supplied to a working vault passes the berth check. A Broken vault needs repair. Stopping leaves the result intact.

An occupied vault has 24 hours of backup power. An outage costs one minute of backup per minute. A Broken vault bypasses backup. Once other loads and battery banks have taken their share, surplus generation on this network charges the backup at up to one minute per minute, at the 24-berth draw. Moving people never resets it. Choose "Switch off" on individual Plants to save power. A batch in progress still finishes. With resident Crew, confirm "Switch off and lose this round" before interrupting growing or observations. Prioritise repairs to Broken vaults and power sources in their pop-ups.

Assembly moves 600 kg of oxygen and 2,500 kg of water into protected local stores. “Refill stores” takes only what is missing and available above the reserve. Dismantling loses these stores and is refused for booked or occupied vaults.

## Network supply

Solar arrays generate only in Daylight. Battery banks store any surplus and cover any shortfall. The status panel adds up the base's generation, use and stored energy across its networks, leading with the power to spare, or the shortfall, as at Night (for example "+101.1 kW" before "137.6 made, 36.5 used"), and says when the first network's stored power will run out. That forecast follows the Daylight and Night ahead, so stored power that doesn't run out says "lasts the Night", in Daylight too. The Habitat can draw only on its own network, so while the Mission Director lives in a Habitat and another network has a solar array or battery bank, a Habitat line below says what the Habitat's network has stored and when it will run out, and the folded Power section adds how full its battery banks are, for example "Habitat 56%".

When a network can't cover everything, power goes in this order:

1. The Mission Director’s Habitat, then occupied Crew vaults in commissioning order, then the other Habitats. Each needs its full draw.
2. Other Structures, which lose power in the order they were commissioned. A storage tank is one of these, at Night only (see [Plants](plants.md), under storage limits), a Greenhouse or an automated experiments lab, in Daylight only, and a radio telescope array, by day and at Night (see [Research and the Tech Tree](research.md)).
3. Crew vault trials in commissioning order, each needing its full draw.
4. Heaters of Machines and Rovers plugged in to the network, at Night.
5. Lights, telescopes, Greenhouses' lamps, automated experiments labs and infrared telescopes, at Night, in the order they were commissioned (see below, and [Research and the Tech Tree](research.md)). Like lights, telescopes and Greenhouses keep the battery banks' reserve.
6. Plants other than a Greenhouse, an automated experiments lab or an infrared telescope, which run only on power that nothing else needs: in Daylight while the battery banks would still be full 24 hours before Night falls, if what is generated and drawn stays as it is, so that with surplus enough they run as the banks charge, and otherwise wait until the banks are far enough ahead (within those 24 hours, only once the banks are full); and at Night while the battery banks hold more than everything else needs through the rest of the Night and the same reserve the lights keep, counting the heater of every Machine and Rover that isn't yet plugged in, as it may be parked before morning. A heater not plugged in draws nothing, so as the Night goes on that frees a little: once the Plants have used all there is to spare, the one that draws least runs for a game-minute each time that much has built up, and the Base panel says it is running on and off, with little stored power to spare. Any other stays idle. Battery banks beyond what the Night needs keep the Plants running into it.
7. The [mass driver](exports.md#mass-driver) works only with 20 kW left to spare after Plants, keeping the same reserve. With less it draws nothing and keeps its progress.

Light Masts switch on by themselves at Night, light the ground round them, and draw power only while on. They only help you see: work carries on in the dark without them. At Night a light stays on only while its network's battery banks hold more than everything else on the network needs through the rest of the Night and a reserve after it; otherwise it switches itself off to save power, the last-commissioned first, so lights never leave the Habitat, or anything else, without power. The Base panel shows a light off to save power, the power figures and forecasts leave it out, and a notification says when the lights on a network start switching off.

One battery bank can't carry the Habitat through a Night; the starting stock holds enough for one Night once they are charged. The Lander can't bring more in time if it leaves in the first Daylight, so build them all before moving in, or wait aboard until the next Daylight.
