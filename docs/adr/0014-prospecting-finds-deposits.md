# Prospecting finds Deposits, where extraction plants make more

Prospecting was a timer with a fixed load: six Earth Days for 30 kg of metals or 20 kg of silicon, held below what one extraction plant makes. Once the Plants ran it was a small top-up, and nothing it did changed the base or the map. The Glossary had Deposits as planned since before observing sites, and ADR-0012 left them planned (#351).

A Deposit follows the pattern of an observing site (ADR-0012), so that Prospecting gets a part in the middle of the Campaign as Surveys got one in Act 4: richer ground further out, against the cable, the power and the Robots' walking that it costs.

- **What it is.** A **Deposit** is a circle on the map, 25 m in radius, of one kind: a metals Deposit or a silicon Deposit. Its centre is 120 m to 250 m from the Lander. A Campaign finds at most one of each kind.
- **How it is found.** The first Prospecting Expedition back for a resource finds that resource's Deposit, as well as bringing its load. Where it lies comes from a copy of the Campaign's random generator, so the same save finds it in the same place, and finding it leaves the hazards to come as they were.
- **What it does.** An extraction plant or a large extraction plant whose whole footprint stands within the Deposit makes 50% more of that resource while it runs for metals and silicon. It takes the same Regolith and power, and makes as much of everything else. Its oxygen recipe doesn't change. A plant anywhere else works as it always did.
- **How it shows.** As an observing site does: a disc on the map in a colour of its own, the Expedition's notification, a row on the Expeditions screen with how far it is from the Lander and a button that shows it on the map, and a Site line in the plant's pop-up and the build menu's hint. Each says the 50%.

A Deposit found where an extraction plant already stands makes that plant richer from its next batch to finish. As ADR-0012 settled for a telescope, this isn't an upgrade changing what exists: the Expedition only finds what the ground was already like.

## Decisions

1. **A faster extraction plant, not a new Plant.** Plants draw Regolith from the one stock, dug beside the stockpile, so nothing explains where a plant on a Deposit gets richer feed. A new Plant that only stands on a Deposit and digs its own feed would read better, but is a new Structure, Design, Components and model. It can follow if Deposits earn it.
2. **The surplus is the reward.** Plants that feed one another fit in whole numbers (`docs/rules/plants.md`), and a plant on a Deposit leaves metals or silicon over. At 50%, two plants on a Deposit make what three make elsewhere, so the numbers still fit that way: two extraction plants on a silicon Deposit feed three vacuum fabrication plants, and one large extraction plant there feeds three integrated fabrication plants in place of two.
3. **120 m to 250 m from the Lander.** A Robot walks 12 m an hour and lays 6 m of cable an hour, so an observing site's 250 m to 420 m is 42 to 70 hours of cable and as long again for each visit there and back, too much for the base that first sends Prospecting. At 120 m to 250 m it is 20 to 42 hours of each: a real cost, within a young base's reach. A Deposit and an observing site are found far enough apart that a plant on the one is outside the keep-clear radius of a telescope on the other, whichever is found second: their centres are at least the two radii and the telescope's keep-clear radius apart, 145 m for a dark site and 185 m for a radio-quiet one. The two Deposits are found clear of each other. All of this holds as far as the 20 tries for a place allow; after them the last place tried is kept.
4. **One grade, in the data catalogue: 50% more, for both kinds, in every Campaign.** It matches an observing site's 50%, keeps the whole numbers of decision 2, and is one number a test can hold. It was checked against what the extra metals sell for, and stays at 50%: see below.
5. **A Deposit doesn't run out.** A finite tonnage would keep Prospecting useful through the whole Campaign, but needs a forecast and warnings, as everything else that runs out has. It isn't built.
6. **The reference Campaign and the long game stay as they are.** Neither sends Prospecting, and the pacing gameBench reads shouldn't move for this. Deposits are held by a simulation test that prospects, finds a Deposit, builds on it and compares what the plant makes on and off it (`test/deposits.test.ts`), and by one end-to-end spec through the Expeditions screen and the plant's pop-up (`e2e/deposits.spec.ts`).
7. **Deposits sit beside observing sites.** They have a module (`src/simulation/deposits.ts`), a catalogue entry (`expeditions.deposits`) and a list in the save (`deposits`, format version 53) of their own, as ADR-0012 gave found sites. Only code that is the same for both is shared: drawing a place between two distances from the Lander, "stands wholly within", the disc on the map and the Expeditions screen's list. A Deposit's draws are seeded apart from a site's, so the two don't lie in the same direction from the Lander. With no Deposit found, the same seed finds the same observing sites in the same places as before.

The radius, the distances and the 50% are starting numbers, kept in the data catalogue.

## What the extra metals sell for

Decision 4 asked whether the surplus of one plant would pay a Launch fee where it couldn't before. It doesn't, so the 50% stands.

- An extraction plant running for metals and silicon makes 0.6 kg of metals an hour, 288 kg in a Daylight of 20 Earth Days. On a metals Deposit it makes 0.9 kg an hour, 432 kg: 144 kg more a Lunation, which would sell for $144M at $1M a kilogram, against a Launch fee of $150M.
- Metals sell against the Return Mass, not the Plant's rate (`docs/rules/exports.md`). The Lander lifts 100 kg a trip and makes a round trip in 10 Earth Days, so about 295 kg a Lunation. One plant off a Deposit already makes 288 kg, nearly all of that. On a Deposit the Lander is full every trip, and only about 7 kg more a Lunation can fly: $7M. A trip of metals alone still sells for at most $100M, under the fee.
- Raising the Return Mass costs 2 kg of propellant, worth $2.40M sold, for each kilogram of metals carried above 100 kg, worth $1M. That loses money on a Deposit as off it. It is the one case where a Deposit takes a trip across the fee: a round trip of 10 Earth Days in Daylight brings 216 kg of the plant's metals on a Deposit, $216M, against 144 kg off it, $6M short. But lifting 216 kg burns 232 kg of propellant, and a base with that much could already pay the fee off a Deposit with propellant alone: burning 88 kg of it lifts the other 144 kg to sell, $172.80M. So with a Deposit metals pay a fee only where propellant paid it already. A base with more propellant than it can sell fills the 400 kg Return Mass with propellant, at $1.20M a kilogram, before metals at $1M, so a Deposit opens nothing there either.
- A large extraction plant makes 768 kg in a Daylight off a Deposit, far past what the Return Mass carries, so its extra 384 kg changes nothing that can be sold.

So what a Deposit gives is used at the base: metals for Workshops and array works, and silicon for a third chain of fabrication plants from two extraction plants, which saves the $75M and the tonne of Payload Mass of a third.

## Considered options

- **A new Plant that only stands on a Deposit.** See decision 1.
- **Deposits that run out.** See decision 5.
- **Several grades, or a grade drawn for each Campaign.** A drawn grade would make the whole-number ratios hold in some Campaigns and not others, and a test could hold none of them.
- **Deposits as far out as observing sites.** See decision 3.
- **Making observing sites a kind of Deposit.** ADR-0012 kept them apart, and they differ in what finds them, what stands on them and what they change, so only the code that is the same is shared.
