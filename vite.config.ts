import { defineConfig } from "vite";

export default defineConfig({
  build: {
    target: "es2023",
    // Both chunks are needed at startup and loaded from disk. Keep the
    // existing ceiling to catch large accidental imports such as WebGPU.
    // Review if either passes 1,350 kB or a screen can load on demand.
    chunkSizeWarningLimit: 1500,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: "three", test: /node_modules[\\/]three[\\/]/ }],
        },
      },
      // Treat every bundler warning as an error. Vite 8 reports a chunk over
      // the limit only once the build has finished, and swallows an error
      // thrown from here at that point, which hid the warning and passed the
      // build. So print the warning and set the exit code as well as throwing:
      // the throw stops a build that is still running, the exit code fails one
      // that has finished.
      onwarn(warning) {
        const message = `Build warning: ${warning.message}`;
        console.error(message);
        process.exitCode = 1;
        throw new Error(message);
      },
    },
  },
});
