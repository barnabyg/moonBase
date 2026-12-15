import { spawn } from "node:child_process";
import { build } from "vite";
import { availableParallelism } from "node:os";

const through = process.argv[2] === "through";
const act = process.argv[2] === "community" ? "community" : "living";
const outDir =
  "node_modules/.cache/" + (through ? "community-route" : act + "-trials");
await build({
  configFile: false,
  logLevel: "warn",
  build: {
    ssr: `test/${act}-expansion.ts`,
    outDir,
    emptyOutDir: true,
    minify: false,
    target: "esnext",
    rollupOptions: { output: { entryFileNames: "trial.mjs" } },
  },
});
const trials = through
  ? [["6", "fast", "through"]]
  : ["6", "17"].flatMap((seed) =>
      ["fast", "cautious"].map((plan) => [seed, plan]),
    );
async function run() {
  while (trials.length) {
    const args = trials.shift();
    const child = spawn(process.execPath, [outDir + "/trial.mjs", ...args], {
      stdio: "inherit",
      timeout: through ? 7200000 : 1800000,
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
