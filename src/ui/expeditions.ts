import { catalogue, type ExpeditionType } from "../catalogue";
import {
  designLabel,
  canProcessLoad,
  expeditionReward,
  type Campaign,
  type ExpeditionSnapshot,
  type Snapshot,
} from "../simulation";
import { createFieldwork } from "./fieldwork";
import { createOutpost } from "./outposts";
import { setText } from "./dom";
import { listInWords, formatMoment } from "./format";
import {
  createExpeditionTrack,
  type ExpeditionTrack,
} from "./expedition-track";
import { holdHeight } from "./hold";
import { roverLabel } from "./labels";
import {
  allRoversAway,
  describeExpedition,
  describeExpeditionReward,
  describeFleet,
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
  open(id?: string): void;
  update(snapshot: Snapshot): void;
}

/**
 * The Expeditions screen, where the player sends a Robot off the map in a
 * Rover, and sees how each Expedition under way is going and when it will be
 * back, on a card of its own. It only sends the choice to start one to the
 * Campaign, which decides whether it is allowed and says why not. The game
 * runs on while it is open.
 */
export function createExpeditionsScreen(
  container: HTMLElement,
  campaign: Pick<
    Campaign,
    "startExpedition" | "startFieldwork" | "recallFieldwork"
  >,
  map: Pick<MapFinder, "find">,
): ExpeditionsScreen {
  const screen = createScreen(container, {
    className: "expeditions",
    title: "Expeditions",
  });
  screen.lead.textContent =
    "Choose what to go for. A Robot finishes the Work Order it holds, then drives a Rover off the map. Each Rover can be on an Expedition of its own, with a Robot of its own.";

  // How many Rovers and Robots are free, and how many Robots sending one
  // would leave at the base. It keeps the tallest height it has taken.
  const fleet = document.createElement("p");
  fleet.className = "expeditions__fleet";
  fleet.setAttribute("role", "status");
  fleet.setAttribute("aria-label", "Rovers and Robots free");
  fleet.setAttribute("aria-live", "off");
  holdHeight(fleet);
  // A card for each Expedition under way, in the order they were started,
  // or one saying that none is.
  const cards = document.createElement("div");
  cards.className = "expeditions__cards";
  const idle = document.createElement("section");
  idle.className = "screen__card screen__card--idle";
  const idleHeading = document.createElement("p");
  idleHeading.className = "screen__eyebrow";
  idleHeading.textContent = "None under way";
  const idleStatus = document.createElement("p");
  idleStatus.className = "expeditions__status";
  idleStatus.setAttribute("role", "status");
  idleStatus.setAttribute("aria-label", "Expedition under way");
  idle.append(idleHeading, idleStatus);
  cards.append(idle);
  const underWayCards = new Map<string, ExpeditionCard>();

  // Each type, with what it brings back and what it costs the Rover. Its
  // button is disabled while every Rover is away. A Landmark's row, once it has
  // been surveyed, says so in place of the cost, and has no button.
  function dispatch(id: string) {
    const result = campaign.startExpedition(id);
    screen.refuse(result.ok ? undefined : result.message);
  }
  const types = catalogue.expeditions.types
    .filter((type) => type.kind !== "outpost")
    .map((type: ExpeditionType) => {
      const row = document.createElement("section");
      row.className = "expeditions__type";
      row.setAttribute("aria-label", type.label);
      const about = document.createElement("p");
      const brings = describeExpeditionReward(expeditionReward(type));
      const original =
        type.kind === "landmark"
          ? `${type.label}, a Landmark: ${type.description} It comes back with ${brings}, and is surveyed only once.`
          : `${type.label}: ${type.description} It comes back with ${brings}.`;
      const repeat =
        type.kind === "bulk-resource" && type.revisit
          ? `${type.label}: At the known Deposit the Robot processes part of the load. It comes back with ${describeExpeditionReward(expeditionReward(type, true))}.`
          : undefined;
      about.textContent = original;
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
        dispatch(type.id);
      });
      const facility = catalogue.expeditions.types.find(
        (t) => t.kind === "outpost" && t.landmarkId === type.id,
      );
      const outpost =
        facility?.kind === "outpost"
          ? createOutpost(facility, () => {
              dispatch(facility.id);
            })
          : undefined;
      row.append(about, cost, finds, start);
      return {
        type,
        row,
        start,
        finds,
        cost,
        brings,
        about,
        original,
        repeat,
        outpost,
      };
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

  const fieldwork = createFieldwork(campaign, screen);
  screen.body.append(
    fleet,
    cards,
    fieldwork.element,
    ...types
      .filter(({ type }) => type.kind !== "landmark")
      .map(({ row }) => row),
    landmarksHeading,
    ...types
      .filter(({ type }) => type.kind === "landmark")
      .flatMap(({ row, outpost }) => (outpost ? [row, outpost.row] : [row])),
    deposits.section,
    sites.section,
    actions,
  );

  return {
    open(id) {
      screen.open();
      if (id === "fieldwork") fieldwork.focus();
      else if (id) types.find((t) => t.type.id === id)?.start.focus();
    },
    update(snapshot) {
      const { expeditions } = snapshot;
      const away = allRoversAway(snapshot);
      fieldwork.update(snapshot, away);
      setText(fleet, describeFleet(snapshot));
      if (idle.hidden !== expeditions.length > 0) {
        idle.hidden = expeditions.length > 0;
      }
      setText(
        idleStatus,
        snapshot.rovers.length > 1
          ? "A Robot and a Rover are ready to go."
          : "A Robot and the Rover are ready to go.",
      );
      const seen = new Set<string>();
      for (const expedition of expeditions) {
        const key = expedition.robotId;
        seen.add(key);
        let card = underWayCards.get(key);
        if (card === undefined) {
          card = createExpeditionCard((id) => {
            const result = campaign.recallFieldwork(id);
            screen.refuse(result.ok ? undefined : result.message);
          });
          underWayCards.set(key, card);
          cards.append(card.element);
        }
        card.update(expedition, snapshot);
      }
      for (const [key, card] of underWayCards) {
        if (seen.has(key)) continue;
        card.element.remove();
        underWayCards.delete(key);
      }
      // Picked out while a Rover and a Robot are free to go.
      const canSend =
        snapshot.expeditionForecasts.length > 0 &&
        snapshot.robots.some(
          ({ id }) => !expeditions.some(({ robotId }) => robotId === id),
        );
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
      for (const {
        type,
        row,
        start,
        finds,
        cost,
        brings,
        about,
        original,
        repeat,
        outpost,
      } of types) {
        if (repeat)
          setText(
            about,
            canProcessLoad(type, snapshot.deposits) ? repeat : original,
          );
        row.hidden = !offered(type);
        outpost?.update(snapshot, !row.hidden, canSend);
        const surveyed =
          type.kind === "landmark" &&
          snapshot.surveyedLandmarkIds.includes(type.id);
        row.classList.toggle("expeditions__type--surveyed", surveyed);
        if (start.hidden !== surveyed) start.hidden = surveyed;
        start.disabled = away;
        start.classList.toggle("screen__button--primary", canSend);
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

/** The card of one Expedition under way. */
interface ExpeditionCard {
  readonly element: HTMLElement;
  update(expedition: ExpeditionSnapshot, snapshot: Snapshot): void;
}

/**
 * The card of one Expedition under way: what it went for, with the Rover's
 * name once the base has more than one, how it is going in a sentence, and
 * its progress track.
 */
function createExpeditionCard(onRecall: (id: string) => void): ExpeditionCard {
  const element = document.createElement("section");
  element.className = "screen__card";
  const heading = document.createElement("p");
  heading.className = "screen__eyebrow";
  const status = document.createElement("p");
  status.className = "expeditions__status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-label", "Expedition under way");
  // Its legs, and how far along them it is.
  const track: ExpeditionTrack = createExpeditionTrack();
  const person = document.createElement("p");
  const recall = document.createElement("button");
  recall.type = "button";
  recall.className = "screen__button";
  recall.textContent = "Recall geologist";
  element.append(heading, status, track.element, person, recall);
  return {
    element,
    update(expedition, snapshot) {
      setText(
        heading,
        snapshot.rovers.length > 1
          ? `Under way: ${expedition.label}, ${roverLabel(expedition.roverId, snapshot.rovers)}`
          : `Under way: ${expedition.label}`,
      );
      const described = describeExpedition(
        expedition,
        snapshot.clock.elapsedMinutes,
      );
      setText(status, described.charAt(0).toUpperCase() + described.slice(1));
      const p = snapshot.crew.residents.find(
        (r) => r.fieldRoverId === expedition.roverId,
      );
      person.hidden = !p;
      recall.hidden =
        !p ||
        !!expedition.recalled ||
        expedition.stage === "driving-back" ||
        expedition.stage === "unloading";
      if (p) {
        recall.onclick = () => {
          onRecall(expedition.roverId);
        };
        setText(
          person,
          p.name +
            " · " +
            (p.doseMillisieverts ?? 0).toFixed(2) +
            " mSv. " +
            (expedition.stationId
              ? (expedition.stationFailed
                  ? "Station failed. Restore power or repair it. "
                  : expedition.recalled
                    ? ""
                    : p.radiation.shielding === "Field station"
                      ? "Under cover. "
                      : "Field station booked. ") +
                (expedition.stage === "away" && expedition.returnsAtMinute
                  ? (expedition.recalled
                      ? "Revised map return "
                      : "Map return ") +
                    formatMoment(expedition.returnsAtMinute) +
                    ". "
                  : "") +
                "Last safe return at current exposure with planned cover " +
                formatMoment(p.radiation.lastSafeReturnAtMinute) +
                ". "
              : "") +
            (expedition.recalled
              ? "Recalled. Returning empty."
              : recall.hidden
                ? "Returning with field evidence."
                : (expedition.recallMapMinute === undefined
                    ? ""
                    : "Recall now for map return " +
                      formatMoment(expedition.recallMapMinute) +
                      ". ") +
                  "Recall retraces travel and forfeits cargo and evidence. Packed supplies are spent."),
        );
      }
      track.update(expedition, snapshot);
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
