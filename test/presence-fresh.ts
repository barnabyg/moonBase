import assert from "node:assert/strict";
import { isMainThread, Worker, workerData } from "node:worker_threads";
import { load } from "./arrival-trials";
import { landingThroughPermanence, presenceTargetsMissed } from "./long-game";
import { industrialise } from "./long-game/industry";
import { prepare, playCrew, type Route } from "./fresh-crew";
interface Branch {
  seed: number;
  careful: boolean;
  route: Route;
  hundred: string;
  start: number;
}

function play(seed: number, careful: boolean) {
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
  const common = { seed, careful, hundred, start };
  if (seed === 6 && !careful) return branch(common);
  finish({ ...common, route: "observatory" });
}

// The outer trial timeout covers a single process, including its threads.
// Each ending reloads an independent copy of the same player save.
async function branch(common: Omit<Branch, "route">) {
  const workers: Worker[] = [];
  const routes: Route[] = ["observatory", "works", "garden"];
  const trials = routes.map(
    (route) =>
      new Promise<void>((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), {
          workerData: { ...common, route },
        });
        workers.push(worker);
        worker.once("error", reject);
        worker.once("exit", (code) => {
          if (code === 0) resolve();
          else reject(new Error(`${route} exited with ${code}`));
        });
      }),
  );
  try {
    if (!process.env.CI) await Promise.allSettled(trials);
    await Promise.all(trials);
  } finally {
    await Promise.all(workers.map((worker) => worker.terminate()));
  }
}

function finish({ seed, careful, route, hundred, start }: Branch) {
  const result = load(playCrew(hundred, careful, route).finish());
  const s = result.snapshot();
  console.log({
    seed,
    careful,
    route,
    seconds: Math.round((performance.now() - start) / 1000),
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

if (isMainThread)
  await play(Number(process.argv[2] ?? 6), process.argv[3] === "care");
else finish(workerData as Branch);
