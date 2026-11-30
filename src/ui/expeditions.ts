import { catalogue, type ExpeditionType } from "../catalogue";
import { designLabel, type Campaign, type Snapshot } from "../simulation";
import { setText } from "./dom";
import { createExpeditionTrack } from "./expedition-track";
import { holdHeight } from "./hold";
import {
  describeExpedition,
  describeExpeditionReward,
  describeRoverCost,
} from "./status-panel-expedition-text";
import type { MapFinder } from "./map-finder";
import {
  describeFoundSite,
  describeNextSite,
  siteName,
} from "./observing-sites-text";
import { createScreen } from "./screen";

export interface ExpeditionsScreen {
  open(): void;
  update(snapshot: Snapshot): void;
}

/**
 * The Expeditions screen, where the player sends a Robot off the map in the
 * Rover, and sees how the Expedition under way is going and when it will
 * be back. It only sends the choice to start one to the Campaign, which
 * decides whether it is allowed and says why not. The game runs on while
 * it is open.
 */
export function createExpeditionsScreen(
  container: HTMLElement,
  campaign: Pick<Campaign, "startExpedition">,
  map: Pick<MapFinder, "find">,
): ExpeditionsScreen {
  const screen = createScreen(container, {
    className: "expeditions",
    title: "Expeditions",
  });
  screen.lead.textContent =
    "Choose what to go for. A Robot finishes the Work Order it holds, then drives the Rover off the map, and one Expedition can be under way at a time.";

  // The one under way, or that none is.
  const card = document.createElement("section");
  card.className = "screen__card";
  const heading = document.createElement("p");
  heading.className = "screen__eyebrow";
  const status = document.createElement("p");
  status.className = "expeditions__status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-label", "Expedition under way");
  // Its legs, and how far along them it is, while one is under way.
  const track = createExpeditionTrack();
  track.element.hidden = true;
  card.append(heading, status, track.element);

  // Each type, with what it brings back and what it costs the Rover. Its
  // button stays while another is under way, or the Rover is too worn for
  // it, so that starting it says why it can't.
  const types = catalogue.expeditions.types.map((type: ExpeditionType) => {
    const row = document.createElement("section");
    row.className = "expeditions__type";
    row.setAttribute("aria-label", type.label);
    const about = document.createElement("p");
    about.textContent = `${type.label}: ${type.description} It comes back with ${describeExpeditionReward(type)}.`;
    // The Rover's Condition now, how long it would be away at that Condition
    // and the Condition it would come back at. It keeps the tallest height it
    // has taken, so that the row holds still as its figures change.
    const cost = document.createElement("p");
    cost.className = "expeditions__cost";
    cost.setAttribute("role", "status");
    cost.setAttribute("aria-label", `${type.label}: what it costs the Rover`);
    cost.setAttribute("aria-live", "off");
    cost.dataset["row"] = `${type.label} cost`;
    holdHeight(cost);
    // What a Survey will find as well, once a telescope's Design is unlocked.
    const finds = document.createElement("p");
    finds.className = "expeditions__note";
    finds.hidden = true;
    const start = document.createElement("button");
    start.type = "button";
    start.className = "screen__button";
    start.textContent = `Start: ${type.label}`;
    start.addEventListener("click", () => {
      const result = campaign.startExpedition(type.id);
      screen.refuse(result.ok ? undefined : result.message);
    });
    row.append(about, cost, finds, start);
    return { type, row, start, finds, cost };
  });
  // The observing sites Surveys have found, each with a button that shows it on
  // the map. Hidden until one has been found.
  const sites = document.createElement("section");
  sites.className = "expeditions__sites";
  sites.setAttribute("aria-label", "Observing sites");
  sites.hidden = true;
  const sitesHeading = document.createElement("p");
  sitesHeading.className = "screen__eyebrow";
  sitesHeading.textContent = "Observing sites found";
  sites.append(sitesHeading);
  const siteRows = new Map<string, HTMLElement>();
  // What the Tech Tree could add, so that the player knows there is more.
  const toCome = document.createElement("p");
  toCome.className = "expeditions__note";
  const note = document.createElement("p");
  note.className = "expeditions__note";
  note.textContent =
    "With only one Robot, every Work Order waits while it is away.";
  const actions = document.createElement("div");
  actions.className = "expeditions__actions";
  actions.append(note, toCome);

  screen.body.append(card, ...types.map(({ row }) => row), sites, actions);

  return {
    open() {
      screen.open();
    },
    update(snapshot) {
      const underWay = snapshot.expedition !== undefined;
      setText(
        heading,
        snapshot.expedition === undefined
          ? "None under way"
          : `Under way: ${snapshot.expedition.label}`,
      );
      const described =
        snapshot.expedition === undefined
          ? "A Robot and the Rover are ready to go."
          : describeExpedition(
              snapshot.expedition,
              snapshot.clock.elapsedMinutes,
            );
      setText(status, described.charAt(0).toUpperCase() + described.slice(1));
      if (track.element.hidden === underWay) track.element.hidden = !underWay;
      if (snapshot.expedition !== undefined) {
        track.update(snapshot.expedition, snapshot);
      }
      card.classList.toggle("screen__card--idle", !underWay);
      const offered = (type: ExpeditionType): boolean =>
        type.designId === undefined ||
        snapshot.unlockedDesignIds.includes(type.designId);
      const nextSite = describeNextSite(
        snapshot.unlockedDesignIds,
        snapshot.observingSites,
      );
      for (const { type, row, start, finds, cost } of types) {
        row.hidden = !offered(type);
        start.classList.toggle("screen__button--primary", !underWay);
        setText(cost, describeRoverCost(snapshot, type.id));
        // Picked out while starting it would be refused for the Rover's wear.
        cost.classList.toggle(
          "expeditions__cost--refused",
          snapshot.expeditionForecasts.some(
            ({ typeId, comesBack }) => typeId === type.id && !comesBack,
          ),
        );
        const willFind = type.kind === "science" ? nextSite : undefined;
        finds.hidden = willFind === undefined;
        setText(finds, willFind ?? "");
      }
      for (const site of snapshot.observingSites) {
        if (siteRows.has(site.kindId)) continue;
        const row = document.createElement("p");
        row.className = "expeditions__site";
        const about = document.createElement("span");
        about.textContent = `${describeFoundSite(site)} `;
        const show = document.createElement("button");
        show.type = "button";
        show.className = "screen__button";
        show.textContent = `Show the ${siteName(site.kindId)} on the map`;
        show.addEventListener("click", () => {
          const shown = map.find({ kind: "observing-site", id: site.kindId });
          if (shown.ok) screen.dialog.close();
          else screen.refuse(shown.message);
        });
        row.append(about, show);
        sites.append(row);
        siteRows.set(site.kindId, row);
      }
      sites.hidden = siteRows.size === 0;
      const designs = [
        ...new Set(
          catalogue.expeditions.types.flatMap((type) =>
            type.designId === undefined || offered(type) ? [] : [type.designId],
          ),
        ),
      ];
      setText(
        toCome,
        designs.length === 0
          ? ""
          : `More types come with ${designs.map(designLabel).join(" and ")} on the Tech Tree.`,
      );
      note.hidden = snapshot.robots.length > 1;
    },
  };
}
