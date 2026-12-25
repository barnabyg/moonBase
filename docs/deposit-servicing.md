# Is the walk to a Deposit worth it?

Keep the 120–250 m range and the 50% bonus. Show both the extra output and the Robot's time away while placing a plant. A distant plant keeps producing during routine Maintenance. The real risk for a base with one Robot is that the **next** repair may wait nearly two Earth Days for spares to leave the stockpile.

## What one visit costs

I timed the [Deposit test base](../test/deposits-base.ts) one game-minute at a time. In copies of its running save, I moved the standard extraction plant to (0, 24), (0, 120) or (0, 250) metres from the Lander, moving its cable and solar array with it. The array stood 12 m to the right. The compact plant was off a Deposit. At each remote site I centred a metals or silicon Deposit under the whole plant in separate runs.

One free Robot started at (9, −6) beside the stockpile at (9, −10), at 100% Condition with spares available and no technician. I set the plant to 69% or Broken (0%), then made the array due for repair one minute later. Both resources gave the same timings.

| Site           | Walk from loading to plant | Plant repaired | Next repair starts loading |
| -------------- | -------------------------: | -------------: | -------------------------: |
| Compact, 24 m  |                 2 h 25 min |     4 h 49 min |                 7 h 14 min |
| Deposit, 120 m |                10 h 20 min |    12 h 43 min |                23 h 03 min |
| Deposit, 250 m |                21 h 09 min |    23 h 32 min |                44 h 41 min |

The last two columns count from dispatch. Allow 8–9 minutes to reach the loading spot, 15 minutes to load, the outward walk at 12 m/h and two hours on site. The next order gets the Robot when the first repair finishes. To load its own spares it must also wait for the walk back. That adds **15 h 49 min** or **37 h 27 min** to the time until loading compared with the compact site. A second free Robot could take that order immediately.

At 69% the plant lost **zero minutes** of production. Dust alone takes about 600 operating hours to bring a new plant to the 70% Maintenance threshold at 0.05 points per hour. It still has about 400 operating hours before it slows below 50%. If already Broken, allow the full time to repair in the table as downtime. An earlier job, worn Robot, shortage of spares or detour can extend these times.

## What the base gets

Compare 480 powered hours of Metals and silicon with Regolith available and room for both products. Each plant takes 4 kg of Regolith and 4 kWh per operating hour. The following are rate calculations. The last column assumes one breakdown at the start, rounding the measured repair time up to whole hours and counting only full hours of production.

| Site           | Metals / silicon per hour | Routine visit, kg of metals / silicon | One breakdown, kg of metals / silicon |
| -------------- | ------------------------: | ------------------------------------: | ------------------------------------: |
| Compact        |              0.6 / 0.4 kg |                             288 / 192 |                             285 / 190 |
| Metals, 120 m  |              0.9 / 0.4 kg |                             432 / 192 |                         420.3 / 186.8 |
| Metals, 250 m  |              0.9 / 0.4 kg |                             432 / 192 |                         410.4 / 182.4 |
| Silicon, 120 m |              0.6 / 0.6 kg |                             288 / 288 |                         280.2 / 280.2 |
| Silicon, 250 m |              0.6 / 0.6 kg |                             288 / 288 |                         273.6 / 273.6 |

Even with that breakdown at 250 m, the metals site gains 125.4 kg for Workshops at the cost of 7.6 kg of silicon. The silicon site gains 83.6 kg for fabrication at the cost of 11.4 kg of metals. Choose compact production if the other output is already tight, the extra would sit unused, or another critical repair cannot wait. This comparison starts after commissioning. Budget separately for construction, a cable or local generation, and servicing the array. The oxygen recipe earns no bonus.

## Placement proposal

For the two sites above, try these hints beside the recipe before committing:

- **Metals Deposit, 120 m** — Metals and silicon gives 0.9 kg metals/h (+0.3). Robot walk from stockpile about 10 h each way. Routine repairs keep production running.
- **Silicon Deposit, 250 m** — Metals and silicon gives 0.6 kg silicon/h (+0.2). Robot walk from stockpile about 21 h each way. Allow about 45 h before the same Robot can load for another repair.

Use the actual footprint, recipe rates and walking route at full speed. Label the times as estimates and omit the gain for partial overlap. Check whether players can identify which product improves and when they would keep their only Robot near home.

Moving the far limit to 120 m would save nearly 22 hours until the next load in this example, at the cost of losing the longest-distance choice. Preventive work during an array visit could save a round trip only if the Robot brought extra spares. Today it loads for each visit separately. Early service also spends spares more often. Try the estimates first, then revisit combined trips if players still avoid remote sites even with spare Robot capacity.

See [Deposit design](adr/0014-prospecting-finds-deposits.md), [Maintenance](rules/condition-and-maintenance.md) and [Plants](rules/plants.md).
