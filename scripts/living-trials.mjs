import { spawn } from "node:child_process";
import { build } from "vite";
import { availableParallelism } from "node:os";

const fresh = process.argv[2] === "fresh";
const pace = process.argv[4] ?? "fast";
if (fresh && !["fast", "care"].includes(pace))
  throw Error("Choose fast or care");
const presence = process.argv[2] === "presence";
const through = process.argv[2] === "through";
if (fresh && !/^\d+$/.test(process.argv[3] ?? "6"))
  throw Error("Expected a numeric seed");
if (
  presence &&
  !/^(garden|works|observatory)-(fast|care|direct)-(6|21)$/.test(
    process.argv[3] ?? "garden-fast-6",
  )
)
  throw Error("Expected a route, pace and seed, e.g. garden-fast-6");
const act = process.argv[2] === "community" ? "community" : "living";
const outDir = fresh
  ? "node_modules/.cache/presence-fresh-" +
    (process.argv[3] ?? "6") +
    "-" +
    pace
  : presence
    ? "node_modules/.cache/presence-" + process.argv[3]
    : "node_modules/.cache/" + (through ? "community-route" : act + "-trials");
await build({
  configFile: false,
  logLevel: "warn",
  build: {
    ssr: fresh
      ? "test/presence-fresh.ts"
      : presence
        ? "test/presence-route.ts"
        : `test/${act}-expansion.ts`,
    outDir,
    emptyOutDir: true,
    minify: false,
    target: "esnext",
    rollupOptions: { output: { entryFileNames: "trial.mjs" } },
  },
});
const trials = fresh
  ? [[process.argv[3] ?? "6", pace]]
  : presence
    ? [[process.argv[3] ?? "garden-fast-6"]]
    : through
      ? [["6", "fast", "through"]]
      : ["6", "17"].flatMap((seed) =>
          ["fast", "cautious"].map((plan) => [seed, plan]),
        );
async function run() {
  while (trials.length) {
    const args = trials.shift();
    const child = spawn(process.execPath, [outDir + "/trial.mjs", ...args], {
      stdio: "inherit",
      timeout: fresh ? 19800000 : through || presence ? 7200000 : 1800000,
    });
    const status = await new Promise((resolve) => child.on("close", resolve));
    if (status !== 0) {
      process.exitCode = 1;
      if (process.env.CI) trials.length = 0;
    }
  }
}
await Promise.all(
  Array.from({ length: Math.min(trials.length, availableParallelism()) }, run),
);
