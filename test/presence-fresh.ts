import assert from "node:assert/strict";
import { load } from "./arrival-trials";
import { landingThroughPermanence, presenceTargetsMissed } from "./long-game";
import { industrialise } from "./long-game/industry";
import { prepare, playCrew, type Route } from "./fresh-crew";
const seed = Number(process.argv[2] ?? 6),
  careful = process.argv[3] === "care";
const start = performance.now(),
  seconds = () => Math.round((performance.now() - start) / 1000);
const base = load(
  landingThroughPermanence(seed, (day) => {
    console.log(day, seconds());
  }),
);
industrialise(base);
console.log(
  "Ready for expansion",
  seconds(),
  base.snapshot().clock.elapsedMinutes / 1440,
);
const hundred = playCrew(prepare(base), careful).firstHundred();
const routes: Route[] =
  seed === 6 && !careful ? ["observatory", "works", "garden"] : ["observatory"];
for (const route of routes) {
  const result = load(playCrew(hundred, careful, route).finish());
  const s = result.snapshot();
  console.log({
    seed,
    careful,
    seconds: seconds(),
    day: s.clock.elapsedMinutes / 1440,
    structures: s.structures.length,
    funding: s.fundingMillionDollars,
    dose: s.radiationDoseMillisieverts,
    balances: s.crew.presence.balances,
  });
  assert.deepEqual(presenceTargetsMissed(s), []);
  result.advance(1);
  assert.equal(
    result.snapshot().clock.elapsedMinutes,
    s.clock.elapsedMinutes + 1,
  );
}
