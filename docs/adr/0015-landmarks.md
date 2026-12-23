# Landmarks: named places a Robot surveys once

There was one Survey: "Studies a lava tube far from the base", 25 Science in 10 Earth Days, as often as the player liked. It was a slow tap of Science, 2.5 an Earth Day, and once it had found the two observing sites there was never anything new to find. Nothing about it said where the Robot went (#352).

A **Landmark** is a named place beyond the map, with its own length and its own reward, that a Robot surveys once. The Expeditions screen lists the Landmarks beside the types it already offered and shows those surveyed as done. The Robot goes off the map as on any Expedition: what changes is that an Expedition has somewhere to go, and that the list runs out.

| Landmark             | Comes with                  | Away for      | Brings back         |
| -------------------- | --------------------------- | ------------- | ------------------- |
| An old landing site  | Survey Expeditions          | 8 Earth Days  | 15 spare Components |
| A lava tube skylight | The Buried Habitat's Design | 12 Earth Days | 150 Science         |
| A far crater rim     | Cold-trap mining            | 20 Earth Days | 400 Science         |

All three need Survey Expeditions as well. These are starting numbers, kept in the data catalogue.

## Decisions

1. **Today's Survey stays as it is**, and still repeats: 25 Science in 10 Earth Days. It alone finds observing sites (ADR-0012); a Landmark finds none, and no Deposit (ADR-0014). Its description no longer names a lava tube, as the skylight is now a Landmark: it "Studies the ground far from the base."
2. **The skylight pays Science only.** A place on the map where a Buried Habitat needs less Site Preparation would be a third kind of place, after observing sites and Deposits. It can follow once Deposits have settled what code the kinds of place share.
3. **One comes with each stretch of the Campaign**: the old landing site as soon as Surveys can be sent, the skylight with the Buried Habitat's Design, and the crater rim with Cold-trap mining, which is when the base stops sending for water ice and the Rover would otherwise stand idle.
4. **The numbers.** Each pays well above what the same Earth Days of Research Tasks would (about 6 Science an Earth Day, late on), because it pays once and takes a Robot and the Rover: the skylight 12.5 Science an Earth Day, the rim 20. All three together are 550 Science, under 3% of what the Tech Tree costs. The 15 spare Components would cost $15M and 300 kg on a Launch. `docs/balancing.md` says so.
5. **The salvage is spare Components**, which the base already stocks, unloaded beside the stockpile like any load and added to the base's stock. This is a new kind of reward, beside a bulk resource and Science.
6. **The word is Landmark.** `GLOSSARY.md` has it: a named place beyond the map that a Robot can survey once. It is not an observing site or a Deposit, which are on the map. _Avoid_: destination, point of interest, site.
7. **No new Design and no new Research Task.** Each Landmark is offered by Designs the game already has.
8. **A Landmark is a type of Expedition.** Each is an entry in the data catalogue's `expeditions.types`, after the types that can be sent again and again, of a kind of its own, `landmark`, whose `reward` is Science or Components. Its `designId` is the Design it comes with, and `alsoNeedsDesignIds` holds Survey Expeditions, as a Launch item's does. So starting one, the worn Rover's forecast and refusal, the time away, the progress track, the tracks on the map and "Skip to next event" work for it as for any type, with no code of their own. What is its own: it pays its reward and is recorded as surveyed on its return, with an event of its own (`landmark-surveyed`) whose notification says what it brought; it is refused once surveyed; and, being of its own kind, it is neither the Survey that finds observing sites nor a Prospecting Expedition that finds a Deposit.
9. **Saves keep the Landmarks surveyed** as `surveyedLandmarkIds` (format version 54), and an Expedition under way to one as any other Expedition, by its `typeId`. Older saves load with none surveyed, and a Survey under way in one comes back as it would have.
10. **The reference Campaign and the long game send none**, so their pacing doesn't move. Landmarks are held by a simulation test of each reward and the refusals (`test/landmarks.test.ts`) and by one end-to-end spec that sends a Robot to the old landing site from the Expeditions screen and sees it marked as surveyed (`e2e/landmarks.spec.ts`).

## Follow-up work (#431)

An Outpost has its own Expedition type referencing a Landmark. The surveyed mark unlocks construction without reopening the survey, including when loaded from an older Campaign. A completed delivery advances only that facility. It cannot grant another discovery, field evidence or the Landmark reward.

## Considered options

- **Landmarks in a list of their own**, beside `expeditions.types`. Every place that reads the types, from starting one to the forecast, the save and the screen, would have had to read both lists, for what is otherwise an Expedition like any other.
- **A flag on a Survey**, marking it surveyed once. A Survey finds observing sites, so every place that pays or describes one would have had to tell the two apart; a kind of its own lets the type check find each such place.
- **A skylight that makes a Buried Habitat cheaper.** See decision 2.
- **Spare Components as a bulk resource.** They are a Component the base already stocks, used by Maintenance; a reward of their own kind keeps them so.
