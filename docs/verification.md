# Verification

`npm run verify` is the single verification command. Run it from the repository's root folder. It changes nothing apart from the ignored `dist/`, `dist-electron/`, `test-results/` and `playwright-report/` folders, and it stops at the first failing check. CI runs the same command split across parallel jobs: `npm run verify -- --skip-e2e` (`.github/workflows/verify.yml`) runs every check except the end-to-end tests, and `npm run verify -- --e2e-only --project=chromium` (`.github/workflows/end-to-end.yml`) runs just those in Chromium, on four runners that each take a share of them (see below), and `--project=electron` runs the desktop app's on a Windows runner (see [The desktop app's end-to-end tests](#the-desktop-apps-end-to-end-tests)), so a failure in one job can be re-run on its own. A change only to `docs/` or Markdown files skips the end-to-end tests, as it can't change what the game does; it still gets every other check.

Before the first run on a machine, install Playwright's Chromium once:

```powershell
npx.cmd playwright install chromium
```

It runs these checks, in this order:

| #   | Check                                                        | Script                             | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --- | ------------------------------------------------------------ | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Formatting (Prettier)                                        | `npm run format:check`             | `npm run format` fixes it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 2   | Lint and static bug analysis (typescript-eslint)             | `npm run lint`                     | Type-aware `strictTypeChecked` rules, `--max-warnings 0`. These rules are the static bug analysis gate; no separate analyzer is added.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 3   | Type check (`tsc --noEmit`, strict)                          | `npm run typecheck`                | Checks the whole project, then the simulation and data catalogue again with no DOM or Node types, so they stay headless (ADR-0003), then the desktop app's Electron code (`electron/`) with Node types and no DOM.                                                                                                                                                                                                                                                                                                                                                                          |
| 4   | Unit and scenario tests (Vitest)                             | `npm test`                         |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 5   | End-to-end tests (Playwright, Chromium and Electron)         | `npm run test:e2e`                 | Runs every test in `e2e/` in Chromium against the dev server (see [Chromium against the dev server](#chromium-against-the-dev-server)), and those in `e2e/desktop/` against the desktop app's production build, which it builds first (see [The desktop app's end-to-end tests](#the-desktop-apps-end-to-end-tests)). Starts the Vite dev server at 127.0.0.1 on port 4173, or on `E2E_PORT` if set, so that two checkouts can run them at once. Chromium runs headless; set `PLAYWRIGHT_HEADED=1` to show its windows. Headed runs use one worker, headless runs at most four (see below). |
| 6   | Dependency audit and secret scan                             | `npm run audit`, `npm run secrets` | The audit fails on known vulnerabilities outside the temporary development-only exception below and needs network access. The secret scan uses secretlint's recommended rules.                                                                                                                                                                                                                                                                                                                                                                                                              |
| 7   | Production build (Vite, and the desktop app's Electron code) | `npm run build:desktop`            | Builds the game into `dist/` (`npm run build`, the page the desktop app opens), then empties `dist-electron/` and compiles `electron/` into it, so a renamed file's old output never lingers there. Any bundler warning fails the build, including a chunk over the size limit (see Exceptions).                                                                                                                                                                                                                                                                                            |

Every check applies; none is skipped. Tool versions are pinned exactly in `package.json` (`.npmrc` sets `save-exact`), and the Node version for CI is in `.nvmrc`.

## The desktop app

The desktop app ([ADR-0010](adr/0010-electron-desktop-app-for-windows.md)) runs the same game in an Electron window. Its main process and preload script are in `electron/`, checked by the same formatting, lint and type checks as the rest. To play it during development, with the page reloading when the game changes:

```powershell
npm.cmd run desktop
```

To play the production build, from the built files with no dev server:

```powershell
npm.cmd run build:desktop
npm.cmd run desktop:start
```

The production build is served to the window from `app://moonbase/`, an origin of its own, rather than from `file://` URLs, so the Content Security Policy's `'self'` means the game's own files and Vite's asset paths need no change. `test/desktop-security.test.ts` checks the window's security settings (no Node integration, context isolation and the sandbox on), the Content Security Policy, the navigation rules and that `app://` serves nothing outside `dist/`. End-to-end tests launch the production build itself (below).

### The desktop app's end-to-end tests

The tests in `e2e/desktop/` run in the Playwright project `electron`. It launches the desktop app from its production build (`dist/` and `dist-electron/`), with Playwright's Electron support, rather than opening the dev server in a browser. One command builds the app and runs them all:

```powershell
npm.cmd run test:desktop
```

It is `playwright test --project=electron`. The project depends on a setup project, `desktop-build` (`e2e/desktop/build.setup.ts`), which runs `npm run build:desktop` first, in about 2 seconds, so the tests never launch a stale build; add `--no-deps` to skip it when the build is known to be current. The `chromium` project ignores `e2e/desktop/`, and the `electron` project runs nothing else.

They cover what only the desktop app does, a spec file for each subject; the test names say what each checks:

- `smoke.spec.ts`: the app opens, draws and runs the game, keeps `localStorage` between runs, and quits cleanly, or ends on an uncaught exception in the main process.
- `save-and-load.spec.ts`: saving and loading through the native dialogs, which it stubs to answer with files in the test's output folder.
- `full-screen.spec.ts`: entering and leaving fullscreen, and what Escape does there.
- `window-state.spec.ts`: the window's size, place and state kept from one launch to the next.
- `close-prompt.spec.ts`: the question before closing with unsaved progress.
- `window-behaviour.spec.ts`: no menu bar or developer tools, a second start restoring the running window, and links to outside pages going to the system browser.

F11 is pressed with Electron's `webContents.sendInputEvent`, as Playwright's key presses go straight to the page, past the main process that catches F11. Each fullscreen test leaves fullscreen as it ends, pass or fail, so no window is left covering the screen. Later desktop-only behaviour adds its tests here. Behaviour the browser and the desktop app share stays in `e2e/`, tested in Chromium against the dev server ([ADR-0010](adr/0010-electron-desktop-app-for-windows.md)).

`e2e/desktop/fixtures.ts` has the fixtures they use:

- `userDataDir`: a new, empty user-data folder for each test, removed after it, so every worker, and every test, has its own, and the tests run side by side (every project is `fullyParallel`). The main process uses it when `MOONBASE_USER_DATA_DIR` is set; an installed app ignores the variable.
- `launchApp(options?)`: launches the app with that folder, with `options.env` added to its environment. Called again once the first has closed, it launches the app again with the same folder, to test what is kept from one run to the next. Whatever it launched is closed when the test ends, or killed if it won't close within 10 seconds.
- `electronApp` and `window`: the app each test starts with, and its game window once loaded. `consoleErrors` collects every error the main process or a window logs.
- `closeWindow(app)` closes the window as its close button does, so the window's `close` event runs; `exitCode(app)` waits for the app to exit and returns its code.
- `stubDialog(app, method, result, { delayMs }?)` has the main process's `dialog.showSaveDialog`, `showOpenDialog` or `showMessageBox` answer `result` at once, or after `delayMs`, as a test can't click the operating system's dialogs, and `dialogCalls(app, method)` returns the options each call was given, even once the app has exited, from what the stubs log to the main process's console.
- `hasUnsavedProgress(app)` asks the page whether it has unsaved progress, over the bridge, as the main process does before closing. A save from the Save button counts only once the page hears it was written, a moment after the file appears, so a test that closes just after saving waits for this first.
- No real dialog ever opens: each launch starts with every dialog stubbed by `stubDialogsToClose(app)`, under which the question before closing answers Don't save and the save and open dialogs are cancelled, so a test that closes or quits the app with unsaved progress still closes it. As each test ends, the fixture stubs them so again before closing whatever is still running, whatever the test stubbed.
- `startAgain(timeoutMs)` starts the app as a plain process, without Playwright's connection, with the test's user-data folder, and returns its exit code, killing it if it hasn't exited in time; the second-launch test uses it, as an instance that quits at once never makes the connection.

The fixtures also set `MOONBASE_E2E=1`, under which the main process logs an uncaught exception and exits with code 1, rather than showing Electron's modal error dialog, which would wait on the desktop with no one to close it. They check that the build exists before launching, as Electron answers a missing app with a dialog too.

The windows are real and show on the desktop while the tests run, as Electron has no headless mode. Under `MOONBASE_E2E=1` they are shown without focus (`showInactive`), so they don't take the keyboard from whatever the developer is typing in; a test that maximises a window, or brings it to the front as a second start does, still takes it. Several open at once and overlap, and Chromium stops drawing a window that is covered or in the background, which would stop the game's clock, so the tests launch Electron with switches that turn that off.

On the maintainer's PC (four workers, on the GPU) the thirty-one tests take about 40 seconds. Some briefly fill the screen. CI runs them in the `desktop` job of `.github/workflows/end-to-end.yml`, on Windows, as the desktop app is Windows only. The runner has no GPU, so there `E2E_GL=warp` has Electron draw WebGL in software with WARP, Windows' own software renderer, through Direct3D 11, and the tests run one at a time (see [Software rendering in CI](#software-rendering-in-ci)). Locally the windows always have the GPU. The runner's screen starts at 1024 × 768, below the supported 1366 × 768, so the job sets it to 1920 × 1080 before the tests. The job keeps Electron's download in GitHub's cache, keyed on its pinned version. In CI the job takes up to about 9 minutes, setup included (see [Timeouts](#timeouts)).

### The installer

`npm.cmd run package:win` builds the desktop app's Windows installer into the ignored `release/` folder. `npm run verify` doesn't build it, as it takes longer than the rest of the build and downloads electron-builder's tools; the `Installer` workflow (`.github/workflows/installer.yml`) builds it in CI instead, on pushes to `main` and on pull requests that change what it is built from, and runs the packaged app's smoke test, the Playwright project `packaged`. That test is skipped when `release/win-unpacked/` hasn't been built, so it passes in `npm run verify` without it. Pushing a version tag publishes the installer to GitHub Releases with the `Release` workflow (`.github/workflows/release.yml`), which runs the same smoke test first. [`docs/desktop-release.md`](desktop-release.md) has how to build and test the installer and an update by hand, and how to release.

## Running one test

While working on a change, run just the tests it touches, then `npm run verify` before handing it over. Give a file, and optionally part of a test's name:

```powershell
npm.cmd test -- test/digging.test.ts -t "start with no Regolith"
npm.cmd run test:e2e -- e2e/habitat.spec.ts --grep "moves from the Lander"
```

The first runs one Vitest test, the second one Playwright test in Chromium. A test in `e2e/desktop/` runs with `--project=electron`, after the build; add `--no-deps` to skip the build. Leave out `-t` or `--grep` to run the whole file.

### Before handing over a change that doesn't touch the desktop app

The desktop app's end-to-end tests open real windows on the developer's screen (see [The desktop app's end-to-end tests](#the-desktop-apps-end-to-end-tests)). A change that doesn't touch the desktop app is handed over after this instead, which runs every check but runs the end-to-end tests in Chromium alone:

```powershell
npm.cmd run verify -- --project=chromium
```

CI's `desktop` job still runs the desktop app's tests on every pull request. A change touches the desktop app if it changes `electron/`, `e2e/desktop/`, `e2e/packaged/`, the desktop bridge's page side (`src/ui/desktop-bridge-lookup.ts` and the files that use it: `exit.ts`, `full-screen.ts`, `save-file-store.ts` and `unsaved-progress.ts` in `src/ui/`), the Electron or Playwright version, or `playwright.config.ts`. Then run `npm run verify` in full, or at least `npm run test:desktop`.

## Chromium against the dev server

The tests in `e2e/` run in the Playwright project `chromium`, against the Vite dev server, as a quick stand-in for the desktop app's window, which draws with the same engine ([ADR-0010](adr/0010-electron-desktop-app-for-windows.md)). They load and save through the browser's file picker and download, which the game uses when it isn't in the desktop app (`src/ui/browser-save-file-store.ts`); that path serves the tests and development only, not players. The browser version, and its Firefox tests, were dropped; [their setup](verification-history.md#firefox-end-to-end-runs-dropped-with-the-browser-version) is in the verification history. To run all the tests in Chromium:

```powershell
npm.cmd run test:e2e -- --project=chromium
```

On the maintainer's PC (20 cores, four workers, on the GPU) they take about 2 minutes (2.2 in November 2026).

- In CI Chromium runs headed, one window at a time, in a virtual X display, drawing WebGL2 in software with Mesa's llvmpipe (`E2E_GL=mesa`; see [Software rendering in CI](#software-rendering-in-ci)). In CI a share's job takes up to 6.6 minutes, setup included; the job limit is 30 minutes (see [Timeouts](#timeouts)).
- Headless Chromium draws in software on a developer's PC too, unless told to use the GPU, and that made the first tests up to five times slower. `playwright.config.ts` therefore starts it with `--enable-gpu` outside CI. To draw in software, with SwiftShader, set `$env:CI = "1"` first; that also stops at the first failure, which `--max-failures=0` undoes.
- The game turns off anisotropic filtering and multisampling when WebGL is drawn in software: the first slowed every frame several times over, the second by over half again. Chromium hides the renderer's name behind "WebKit WebGL", so `src/render/renderer.ts` reads it from the `WEBGL_debug_renderer_info` extension.
- To reproduce a CI-only failure, draw in software as above. The runner's fonts are also wider than Windows', which can wrap text that fits locally: setting `font-family: Verdana` for a run in `src/ui/styles/layout.css`, where the page sets its font, reproduces that.

## Software rendering in CI

CI's runners have no GPU, so the game is drawn in software, and how fast matters: below 4 frames a second the game's clock falls behind real time (`src/game/loop.ts` counts at most 250 ms a frame), and Playwright waits for frames before each click. The first CI run of the Chromium and Electron tests drew with SwiftShader, Chromium's own software renderer, and failed with clicks and clocks that ran out of time. A probe on the runners in November 2026 (4 CPUs each; the game at 1280 × 720) measured, in frames a second:

| Runner       | Renderer                                       | One window | Two at once |
| ------------ | ---------------------------------------------- | ---------- | ----------- |
| Ubuntu 24.04 | SwiftShader, headless                          | 1.9        | 1.1         |
| Ubuntu 24.04 | Mesa llvmpipe, through ANGLE's OpenGL, in Xvfb | 6.9        | 4.0         |
| Windows 2025 | SwiftShader                                    | 2.5        | 1.3         |
| Windows 2025 | WARP, through ANGLE's Direct3D 11              | 10.0       | 5.3         |

So CI sets `E2E_GL`: `mesa` for Chromium on Linux, which starts it with `--use-gl=angle --use-angle=gl --ignore-gpu-blocklist` and runs it headed in a virtual display, and `warp` for Electron on Windows, which starts it with `--use-angle=d3d11 --ignore-gpu-blocklist` (Chromium otherwise refuses a software Direct3D device and falls back to SwiftShader). Both run one test at a time, as two windows at once each got about half the frames. Halving the page's resolution raised each by a half to nearly double, but would make a machine without a GPU draw a coarser picture than the one the tests check, so it isn't used.

## The long game

`npm run verify` doesn't play the long game, as it takes about 10 minutes of a full core. CI plays it in a workflow of its own (`.github/workflows/long-game.yml`), on a pull request that changes what the play imports and on `main`, so a change can be handed over without playing it by hand. [`docs/reference-campaign.md`](reference-campaign.md#ci-plays-it) says when it plays and how it reports.

The manually triggered **Continuous Campaign** workflow runs the [full guide through Act 8](reference-campaign.md#continuing-through-permanent-presence) on seeds 6 and 21, at both passenger flight cadences. Each combination has a separate runner and build directory. The child process has a 330-minute hard limit. The job allows 345 minutes including setup and reporting. This extended check is outside `verify` and ordinary pull request runs.

The Long game workflow also runs `npm.cmd run community-route` separately. It checks the 12-person checkpoint through two full payrolls at 100, with a two-hour child process limit and a 135-minute CI job limit for setup and diagnostics. The route and the two shorter expansion suites build into separate directories.

## Stopping at the first failure in CI

In CI (`CI` set), both test runners stop at the first failure: `vitest.config.ts` with `bail`, and `playwright.config.ts` with `maxFailures`. Their details only print once the run ends: one end-to-end run's failure came 80 seconds in and was reported over 14 minutes later. A run therefore reports only the first failure it meets, so fixing it can reveal another. Vitest runs several files at once, so the files already started when one fails still finish, and their failures are reported too. Local runs don't stop early, and report every failure.

## One worker for headed end-to-end runs

When the end-to-end tests run headed (`PLAYWRIGHT_HEADED=1`), `playwright.config.ts` runs them one at a time: windows on one display can hold back each other's animation frames, and the game updates what it shows only once a frame, so a starved test can time out. Headless runs on a developer machine use half the CPU cores, but no more than four (see below).

CI gets its parallelism from separate runners: four jobs each run one share of the tests, chosen by `E2E_SHARD` (`1/4` to `4/4`). Playwright shares them out a test at a time, not a whole file (`fullyParallel` in `playwright.config.ts`), so a file with many slow tests is spread over the shares, and locally over the workers, rather than run one test after another on one. To run one share locally, set `$env:E2E_SHARD = "1/4"` first.

## Four workers at most for headless end-to-end runs

On a developer's PC, `playwright.config.ts` runs headless end-to-end tests on half the CPU cores, but no more than four workers. Each worker's browser makes a WebGL context as the game starts, and when many started at once on the PC's GPU, some pages stalled for minutes before they loaded: with 10 workers, the old default on a 20-core PC, the first tests of a run failed in some runs and not others (#228). That was measured in Firefox, before the browser version was dropped; [what showed it](verification-history.md#four-workers-at-most-what-showed-it-228) is in the verification history. Two checkouts running their end-to-end tests at once (see `E2E_PORT`) add their workers together.

The dev server listens on 127.0.0.1, and the browser goes there, rather than to `localhost`, which Vite binds to `::1` alone on Windows.

## Timeouts

A timeout is there to stop a test that hangs, not to check how fast it runs. Each limit is set well above the slowest run seen in CI, so ordinary variation in machine speed can't fail a test. If a test needs to check speed, it should measure it explicitly. Set limits for the whole suite, not for single tests, with one exception: the reference Campaign's test plays some 170 Earth Days a game-minute at a time, far longer than any other, so it sets its own limit rather than raising the suite's for every test.

The figures are the slowest seen in CI: the Vitest tests' from one full run in early November 2026, the end-to-end tests' from the slowest of the green runs on `main` from 11 to 15 November 2026, after Chromium replaced Firefox, and the jobs' from the slowest of their recent green runs on `main`. [Which runs they came from](verification-history.md#the-ci-runs-behind-the-timeout-table) is in the verification history.

| Limit                                 | Where                              | Value  | Slowest seen in CI                                                                                                                                                                                                    | Margin                                          |
| ------------------------------------- | ---------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Vitest test and hook timeout          | `vitest.config.ts`                 | 120 s  | 25.8 s (`buried-habitat.test.ts`, "rises by about 0.02 mSv an Earth Day over a couple of Lunations, Solar Particle Events and all")                                                                                   | about 4.5×                                      |
| Vitest timeout, reference Campaign    | `test/reference-campaign.test.ts`  | 300 s  | 67.5 s (`reference-campaign.test.ts`, the whole file: playing the Campaign in `beforeAll`, then its tests)                                                                                                            | about 4.5×                                      |
| Playwright test timeout               | `playwright.config.ts`, `timeout`  | 300 s  | 3.0 min (`e2e/desktop/save-and-load.spec.ts`, loading every sample save in one test, desktop job), since split into four tests of a share each (about 7 s each locally); otherwise 28.3 s (`act-2.spec.ts`, Chromium) | about 1.7× before the split; over 10× otherwise |
| Playwright `expect` and `expect.poll` | `playwright.config.ts`, `expect`   | 60 s   | about 8 s (a refusal that hides after a fixed 8 s)                                                                                                                                                                    | 7.5×                                            |
| Playwright web server start           | Playwright's default               | 60 s   | under 2 s (the end-to-end tests start within 2 s of the check; Vite is ready in about 0.2 s locally)                                                                                                                  | over 30×                                        |
| CI checks job                         | `.github/workflows/verify.yml`     | 30 min | 9.1 min                                                                                                                                                                                                               | about 3×                                        |
| CI end-to-end job, each of four       | `.github/workflows/end-to-end.yml` | 30 min | 6.6 min (one share of Chromium's)                                                                                                                                                                                     | about 4.5×                                      |
| CI desktop end-to-end job             | `.github/workflows/end-to-end.yml` | 30 min | 9.2 min                                                                                                                                                                                                               | about 3×                                        |
| Long game, hard limit                 | `scripts/long-game.mjs`            | 60 min | 9.9 min (the play, in the job below)                                                                                                                                                                                  | about 6×                                        |
| CI long game job                      | `.github/workflows/long-game.yml`  | 75 min | 10.2 min; 15 min above the hard limit, so that the script reports being stopped                                                                                                                                       | about 7×                                        |

The long game's plays in CI took from 4.6 to 9.9 minutes, as the runners' speed varies; a developer's PC takes about 10.

The runners' speed varies a lot from one run to the next, so the job limits are set against the slowest run, not a typical one. In the run of pull request #323's merge the four Chromium shares took 19.6 minutes between them, setup included, so the end-to-end limit would still cover every test landing on one runner; a share of a quarter of them has far more margin than that.

The cost of a generous limit is that a test that really hangs takes longer to report. That is cheaper than a red run that has to be investigated and re-run.

## Exceptions

- **Development-only plist 3.1.0 ([GHSA-rwwr-mcmf-whxp](https://github.com/advisories/GHSA-rwwr-mcmf-whxp)).** The advisory concerns recursive references in the binary property list parser. The locked version used by Electron packaging only parses XML through DOMParser in `lib/parse.js`. It has no binary parser. The audit accepts only this advisory for the root development installation at this version and development-only dependants whose findings trace to it. Remove the exception when the advisory range is corrected or the dependency changes. It expires on 22 January 2027 at 00:00 UTC.

- **Vite chunk size limit raised to 1,500 kB** (`vite.config.ts`, `build.chunkSizeWarningLimit`). The single-page game needs all of its code before it can draw, so code-splitting would not make anything load sooner, and the desktop app loads it from disk. In November 2026 the bundle was 1,135 kB minified: Three.js about 605 kB and the game about 530 kB. The limit had been 700 kB since the game was much smaller, but Vite 8 checks chunk sizes only after the build has finished and swallowed the error `onwarn` threw then, so nothing reported the bundle passing it; `onwarn` now also sets the exit code, so a chunk over the limit fails the build. The limit is there to catch an unexpected jump, such as importing Three.js's WebGPU build (about 1.6 MB more). Review if the bundle passes 1,350 kB, or the game gains screens that could load on demand.
- **`@typescript-eslint/restrict-template-expressions` allows numbers** (`eslint.config.js`, option `allowNumber: true`; every other operand type stays forbidden). Numbers always print sensibly in template strings, and the game builds many labels and messages from them (clock times, ids, refusal reasons), so wrapping each one in `String()` would add noise without catching any bug. Review if the rule's defaults change or a number-formatting bug turns up in a template string.
- **`no-empty-pattern` suppressed on two Playwright fixtures** (`e2e/desktop/fixtures.ts`, `userDataDir` and `consoleErrors`, each by its own `eslint-disable-next-line` with its reason). Playwright finds a fixture's dependencies by parsing its first parameter, and throws unless that parameter is an object destructuring pattern, so a fixture that depends on nothing has to be written `async ({}, use) =>`. Review if Playwright accepts another form for a fixture without dependencies, or either fixture comes to depend on another.
