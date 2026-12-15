import { spawn } from "node:child_process";
import { build } from "vite";
import { availableParallelism } from "node:os";

const outDir = "node_modules/.cache/living-trials";
await build({
  configFile: false,
  logLevel: "warn",
  build: {
    ssr: "test/living-expansion.ts",
    outDir,
    emptyOutDir: true,
    minify: false,
    target: "esnext",
    rollupOptions: { output: { entryFileNames: "trial.mjs" } },
  },
});
const trials = ["6", "17"].flatMap((seed) =>
  ["fast", "cautious"].map((plan) => [seed, plan]),
);
async function run() {
  while (trials.length) {
    const args = trials.shift();
    const child = spawn(process.execPath, [outDir + "/trial.mjs", ...args], {
      stdio: "inherit",
      timeout: 1800000,
    });
    const status = await new Promise((resolve) => child.on("close", resolve));
    if (status !== 0) process.exitCode = 1;
  }
}
await Promise.all(
  Array.from({ length: Math.min(trials.length, availableParallelism()) }, run),
);
