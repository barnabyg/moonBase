import "./ui/styles.css";
import { createCampaignSlot } from "./game/campaign-slot";
import { createGameLoop } from "./game/loop";
import { createSaveFiles } from "./game/save-files";
import { createRenderer, type Renderer } from "./render/renderer";
import { createCampaign, MAX_SEED, type Snapshot } from "./simulation";
import { createBasePanel } from "./ui/base-panel";
import { createTabs } from "./ui/screen";
import { createBuildMenu } from "./ui/build-menu";
import { createCelebrationScreen } from "./ui/celebration";
import { createWorkPanel } from "./ui/work-panel";
import { createExpeditionsScreen } from "./ui/expeditions";
import { exitFor } from "./ui/exit";
import { fullScreenFor } from "./ui/full-screen";
import { createGameOverScreen } from "./ui/game-over";
import { createGuideScreen } from "./ui/guide";
import { createMissionDirectorReportScreen } from "./ui/mission-director-report";
import { createHolds } from "./ui/hold";
import { createLaunchManifestScreen } from "./ui/launch-manifest";
import { createMapFinder, type MapFinder } from "./ui/map-finder";
import { createPlaceTooltip } from "./ui/place-tooltip";
import { createNotificationList } from "./ui/notifications";
import { createRefusal, type ChoiceResult } from "./ui/refusal";
import { createResearchTasksScreen } from "./ui/research-tasks";
import { createSaveButtons } from "./ui/save-buttons";
import { saveFileStoreFor } from "./ui/save-file-store";
import { createStatusPanel } from "./ui/status-panel";
import { createStructurePopUp } from "./ui/structure-pop-up";
import { createTechTreeScreen } from "./ui/tech-tree";
import { createCrewJobsScreen } from "./ui/crew-jobs";
import { createTopBar } from "./ui/top-bar";
import { answerUnsavedProgressFor } from "./ui/unsaved-progress";

/**
 * A valid `?seed=` in the address replays a Campaign exactly; otherwise, or if
 * the seed is out of range, each Campaign gets a new seed.
 */
function chooseSeed(): number {
  const requested = new URLSearchParams(window.location.search).get("seed");
  if (
    requested !== null &&
    /^\d+$/.test(requested) &&
    Number(requested) <= MAX_SEED
  ) {
    return Number(requested);
  }
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
}

const container = document.querySelector<HTMLElement>("#app");
if (container === null) throw new Error("The page has no #app element.");

/**
 * Starts the 3D view. If the browser can't give it a WebGL2 context, the
 * Campaign and status panel keep running and the player is told why the base
 * map is missing.
 */
function startRenderer(
  container: HTMLElement,
  snapshot: Snapshot,
): Renderer | undefined {
  try {
    return createRenderer(container, snapshot);
  } catch (error) {
    console.error(error);
    const message = document.createElement("p");
    message.className = "renderer-unavailable";
    message.setAttribute("role", "alert");
    message.textContent =
      "Moon Base couldn't start the 3D view, because the browser couldn't create a WebGL2 context. " +
      "Check that hardware acceleration is turned on in the browser's settings, then reload the page.";
    container.append(message);
    return undefined;
  }
}

// A Campaign loaded from a save file takes the place of the one in the slot.
const campaign = createCampaignSlot(createCampaign({ seed: chooseSeed() }));
const saveFiles = createSaveFiles(campaign, () => {
  loop.startAfresh();
  holds.startAfresh();
  notifications.startAfresh();
  statusPanel.startAfresh();
  workPanel.startAfresh();
  basePanel.startAfresh();
  structurePopUp.startAfresh();
  renderer?.startAfresh();
});
// Save and Load, in the top bar and on the game-over screen, keep save files
// with the desktop app's dialogs, or the browser's download and file picker.
const saveFileStore = saveFileStoreFor(window);
// The desktop app asks for the Campaign's unsaved progress as its window is
// about to close, to ask the player whether to save it first.
answerUnsavedProgressFor(window, saveFiles);
const saveButtons = (showResult: (result: ChoiceResult) => void) =>
  createSaveButtons(saveFiles, saveFileStore, showResult);
// Status and Build share the left column. Work, Base and notifications sit on the right.
const topBarSlot = document.createElement("div");
topBarSlot.className = "top-bar-slot";
const leftColumn = document.createElement("div");
leftColumn.className = "left-column";
const rightColumn = document.createElement("div");
rightColumn.className = "right-column";
container.append(topBarSlot, leftColumn, rightColumn);
// Keep the columns and refusal below the controls when the top bar wraps.
new ResizeObserver(([entry]) => {
  if (entry)
    container.style.setProperty(
      "--top-bar-height",
      `${entry.contentRect.height}px`,
    );
}).observe(topBarSlot);
// Keeps the panels' lines from jumping as what they show changes. Lines
// laid out at another width need other heights.
const holds = createHolds(container);
window.addEventListener("resize", () => {
  holds.startAfresh();
});
const showRefusal = createRefusal(container);
function showResult(result: ChoiceResult): void {
  showRefusal(result);
  if (result.ok && result.event) notifications.add([result.event]);
}
// Finds on the map what a panel lists. The panels are made before the map
// and the pop-up it needs, so it asks for them only once it is used.
const findOnMap: MapFinder = {
  find: (subject) => mapFinder.find(subject),
  pointOut: (subject) => {
    mapFinder.pointOut(subject);
  },
};
const expeditions = createExpeditionsScreen(container, campaign, findOnMap);
const crewJobs = createCrewJobsScreen(container, campaign);
const researchTasks = createResearchTasksScreen(container, campaign, () => {
  crewJobs.open("scientist");
});
const guide = createGuideScreen(container);
const report = createMissionDirectorReportScreen(container);
const workPanel = createWorkPanel(rightColumn, campaign, (id) => {
  launchManifest.open({ kind: "construction", id });
});
const basePanel = createBasePanel(rightColumn, campaign, showResult, findOnMap);
const notifications = createNotificationList(rightColumn, campaign);
// Immediate commands send their notifications without waiting for advance().
const launchManifest = createLaunchManifestScreen(
  container,
  campaign,
  (event) => {
    notifications.add([event]);
  },
);
const techTree = createTechTreeScreen(container, campaign, (event) => {
  notifications.add([event]);
});
const loop = createGameLoop(campaign, {
  onEvents: (events) => {
    notifications.add(events);
    workPanel.hear(events);
    celebration.hear(events);
  },
});
const celebration = createCelebrationScreen(container, loop, campaign, () => {
  const vault = campaign.snapshot().structures.find((t) => t.vault);
  if (vault) {
    showResult(findOnMap.find({ kind: "structure", id: vault.id }));
    structurePopUp.focus();
  }
});
const topBar = createTopBar(
  topBarSlot,
  loop,
  saveButtons,
  showResult,
  () => {
    launchManifest.open();
  },
  () => {
    crewJobs.open();
  },
  () => {
    researchTasks.open();
  },
  () => {
    techTree.open();
  },
  () => {
    guide.open();
  },
  () => {
    report.open();
  },
  // The desktop app's window fills the screen with F11 or this button; a
  // browser has no button.
  fullScreenFor(window),
  // The desktop app closes with this button, as with the window's X, which
  // fullscreen hides; a browser has no button.
  exitFor(window),
);
const renderer = startRenderer(container, campaign.snapshot());
const [statusTab, buildTab] = renderer
  ? createTabs(
      leftColumn,
      leftColumn,
      "sidebar",
      "Base controls",
      [
        { id: "status", label: "Status" },
        { id: "build", label: "Build" },
      ],
      (id) => {
        if (id === "status") buildMenu?.cancelPlacement();
      },
    )
  : [];
const statusPanel = createStatusPanel(
  statusTab?.panel ?? leftColumn,
  campaign,
  showResult,
  () => {
    expeditions.open();
  },
  findOnMap,
  (target) => {
    switch (target.kind) {
      case "build":
        if (buildMenu && buildTab) {
          buildTab.tab.click();
          buildMenu.focus(target.id);
        } else
          showResult({
            ok: false,
            message:
              "Building needs the 3D map. Enable hardware acceleration and reload.",
          });
        break;
      case "structure":
        showResult(findOnMap.find({ kind: "structure", id: target.id }));
        structurePopUp.focus();
        break;
      case "design":
        techTree.open(target.id);
        break;
      case "research":
        researchTasks.open(true);
        break;
      case "project":
        researchTasks.open(target.id);
        break;
      case "jobs":
        crewJobs.open(target.id);
        break;
      case "crew":
      case "import":
      case "export":
        launchManifest.open(target);
        break;
      case "contracts":
        researchTasks.open("contracts");
        break;
      case "fieldwork":
        expeditions.open("fieldwork");
        break;
      case "expeditions":
        expeditions.open("water-ice");
        break;
      case "speed":
        topBar.focusSpeed();
        break;
    }
  },
  () => statusTab?.tab.click(),
);
// A new Campaign starts the page afresh, keeping any ?seed= in the address.
const gameOver = createGameOverScreen(
  container,
  () => {
    window.location.reload();
  },
  saveButtons,
);

// Placing a Structure needs the 3D view to point at the map.
const buildMenu =
  renderer === undefined || !buildTab
    ? undefined
    : createBuildMenu(buildTab.panel, campaign, renderer);
// Clicking a Structure on the map, or its name in the Base panel, shows
// what it is doing beside it.
const structurePopUp = createStructurePopUp(
  container,
  campaign,
  showResult,
  renderer,
  () => buildMenu?.isPlacing() ?? false,
);
const mapFinder = createMapFinder(renderer, structurePopUp);
const placeTooltip = renderer && createPlaceTooltip(container, renderer);

// `npm run try` starts the development server with a save to begin from (see
// docs/trying-things.md). The production build leaves this out.
if (import.meta.env.DEV) {
  // Only automated browsers need to advance paused test scenarios.
  if (navigator.webdriver) {
    window.addEventListener("moonbase:advance-to-event", () => {
      loop.skipToNextEvent();
    });
  }

  const tried = new URLSearchParams(window.location.search).get("try");
  if (tried !== null) {
    void fetch(`/.try/${tried}.moonbase`)
      .then((response) => response.text())
      .then((text) => saveFiles.load(new File([text], `${tried}.moonbase`)))
      .then(showResult);
  }
}

let lastFrameTime: number | undefined;
function frame(time: number): void {
  if (lastFrameTime !== undefined) loop.update(time - lastFrameTime);
  lastFrameTime = time;
  const snapshot = campaign.snapshot();
  topBar.update(snapshot);
  const forecasts = campaign.forecasts();
  statusPanel.update(snapshot, forecasts, loop.frameMs);
  basePanel.update(snapshot);
  workPanel.update(snapshot, loop.frameMs);
  launchManifest.update(snapshot);
  expeditions.update(snapshot);
  crewJobs.update(snapshot);
  researchTasks.update(snapshot);
  techTree.update(snapshot);
  guide.update(snapshot);
  report.update(snapshot, forecasts);

  buildMenu?.update(snapshot);
  gameOver.update(snapshot);
  renderer?.render({
    current: snapshot,
    previous: loop.previous,
    tickProgress: loop.tickProgress,
  });
  // Beside where the Structure has just been drawn.
  structurePopUp.update(snapshot);
  placeTooltip?.update(snapshot);
  // Once every panel and the pop-up have updated, so that it finds every
  // held line they show; their heights come once the page is laid out.
  holds.refresh();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
