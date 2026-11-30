import { catalogue, type ExpeditionType } from "../catalogue";
import {
  designLabel,
  expeditionReward,
  type Campaign,
  type Snapshot,
} from "../simulation";
import { setText } from "./dom";
import { listInWords } from "./format";
import { createExpeditionTrack } from "./expedition-track";
import { holdHeight } from "./hold";
import {
  describeExpedition,
  describeExpeditionReward,
  describeRoverCost,
} from "./status-panel-expedition-text";
import type { MapFinder } from "./map-finder";
import {
  depositName,
  describeFoundDeposit,
  describeNextDeposit,
} from "./deposits-text";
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
  // it, so that starting it says why it can't. A Landmark's row, once it has
  // been surveyed, says so in place of the cost, and has no button.
  const types = catalogue.expeditions.types.map((type: ExpeditionType) => {
    const row = document.createElement("section");
    row.className = "expeditions__type";
    row.setAttribute("aria-label", type.label);
    const about = document.createElement("p");
    const brings = describeExpeditionReward(expeditionReward(type));
    about.textContent =
      type.kind === "landmark"
        ? `${type.label}, a Landmark: ${type.description} It comes back with ${brings}, and is surveyed only once.`
        : `${type.label}: ${type.description} It comes back with ${brings}.`;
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
    // What a Survey will find as well, once a telescope's Design is unlocked,
    // or Prospecting, until it has found its Deposit.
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
    return { type, row, start, finds, cost, brings };
  });
  // The Landmarks follow the types that can be sent again and again, under a
  // heading of their own while any is offered.
  const landmarksHeading = document.createElement("p");
  landmarksHeading.className = "screen__eyebrow";
  landmarksHeading.textContent = "Landmarks, each surveyed once";
  landmarksHeading.hidden = true;
  /** Shows something found on the map, closing the screen, or says why not. */
  const showOnMap = (subject: Parameters<MapFinder["find"]>[0]): void => {
    const shown = map.find(subject);
    if (shown.ok) screen.dialog.close();
    else screen.refuse(shown.message);
  };
  // The observing sites Surveys have found, and the Deposits Prospecting has,
  // each with a button that shows it on the map. Each list is hidden until one
  // has been found.
  const sites = createFoundList("Observing sites", "Observing sites found");
  const deposits = createFoundList("Deposits", "Deposits found");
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

  screen.body.append(
    card,
    ...types
      .filter(({ type }) => type.kind !== "landmark")
      .map(({ row }) => row),
    landmarksHeading,
    ...types
      .filter(({ type }) => type.kind === "landmark")
      .map(({ row }) => row),
    deposits.section,
    sites.section,
    actions,
  );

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
      const locked = (type: ExpeditionType): string[] =>
        [
          ...(type.designId === undefined ? [] : [type.designId]),
          ...(type.alsoNeedsDesignIds ?? []),
        ].filter((designId) => !snapshot.unlockedDesignIds.includes(designId));
      const offered = (type: ExpeditionType): boolean =>
        locked(type).length === 0;
      const nextSite = describeNextSite(
        snapshot.unlockedDesignIds,
        snapshot.observingSites,
      );
      for (const { type, row, start, finds, cost, brings } of types) {
        row.hidden = !offered(type);
        const surveyed =
          type.kind === "landmark" &&
          snapshot.surveyedLandmarkIds.includes(type.id);
        row.classList.toggle("expeditions__type--surveyed", surveyed);
        if (start.hidden !== surveyed) start.hidden = surveyed;
        start.classList.toggle("screen__button--primary", !underWay);
        setText(
          cost,
          surveyed
            ? `Surveyed: it brought back ${brings}.`
            : describeRoverCost(snapshot, type.id),
        );
        // Picked out while starting it would be refused for the Rover's wear.
        cost.classList.toggle(
          "expeditions__cost--refused",
          !surveyed &&
            snapshot.expeditionForecasts.some(
              ({ typeId, comesBack }) => typeId === type.id && !comesBack,
            ),
        );
        // A Survey may find an observing site, and Prospecting a Deposit; a
        // Landmark finds neither.
        const willFind =
          type.kind === "science"
            ? nextSite
            : type.kind === "bulk-resource"
              ? describeNextDeposit(type.id, snapshot.deposits)
              : undefined;
        finds.hidden = willFind === undefined;
        setText(finds, willFind ?? "");
      }
      const landmarksOffered = types.some(
        ({ type }) => type.kind === "landmark" && offered(type),
      );
      if (landmarksHeading.hidden === landmarksOffered) {
        landmarksHeading.hidden = !landmarksOffered;
      }
      sites.update(
        snapshot.observingSites.map((site) => ({
          about: describeFoundSite(site),
          name: siteName(site.kindId),
          show: () => {
            showOnMap({ kind: "observing-site", id: site.kindId });
          },
        })),
      );
      deposits.update(
        snapshot.deposits.map((deposit) => ({
          about: describeFoundDeposit(deposit),
          name: depositName(deposit.kindId),
          show: () => {
            showOnMap({ kind: "deposit", id: deposit.kindId });
          },
        })),
      );
      const designs = [...new Set(catalogue.expeditions.types.flatMap(locked))];
      setText(
        toCome,
        designs.length === 0
          ? ""
          : `More types come with ${listInWords(designs.map(designLabel))} on the Tech Tree.`,
      );
      note.hidden = snapshot.robots.length > 1;
    },
  };
}

/** One row of a list of what Expeditions have found. */
interface FoundRow {
  /** What it is, how far it is from the Lander, and what it is good for. */
  readonly about: string;
  /** Its name in a sentence, for its button. */
  readonly name: string;
  /** Shows it on the map. */
  readonly show: () => void;
}

/**
 * A list of what Expeditions have found, under a heading: a row each, with a
 * button that shows it on the map. Observing sites and Deposits are listed the
 * same way. Hidden until something has been found.
 */
function createFoundList(
  label: string,
  heading: string,
): { section: HTMLElement; update(rows: readonly FoundRow[]): void } {
  const section = document.createElement("section");
  section.className = "expeditions__sites";
  section.setAttribute("aria-label", label);
  section.hidden = true;
  const title = document.createElement("p");
  title.className = "screen__eyebrow";
  title.textContent = heading;
  section.append(title);
  let listed = "";
  return {
    section,
    update(rows) {
      // Drawn again only when what was found changes, as with a Campaign
      // loaded in place of the last.
      const now = rows.map(({ about }) => about).join("\n");
      if (now === listed) return;
      listed = now;
      section.replaceChildren(
        title,
        ...rows.map((found) => {
          const row = document.createElement("p");
          row.className = "expeditions__site";
          const about = document.createElement("span");
          about.textContent = `${found.about} `;
          const show = document.createElement("button");
          show.type = "button";
          show.className = "screen__button";
          show.textContent = `Show the ${found.name} on the map`;
          show.addEventListener("click", found.show);
          row.append(about, show);
          return row;
        }),
      );
      section.hidden = rows.length === 0;
    },
  };
}
