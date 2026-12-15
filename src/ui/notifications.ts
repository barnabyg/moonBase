import type { Campaign, GameEvent } from "../simulation";
import { formatMoment } from "./format";
import { formatEvent } from "./notifications-text";
import { holdHeight } from "./hold";

/** How many of the latest notifications stay on screen. */
const MAX_NOTIFICATIONS = 6;

export interface NotificationList {
  /** Adds the events to the end of the list, dropping the oldest beyond the latest few. */
  add(events: readonly GameEvent[]): void;
  /** Clears the list, for a Campaign loaded in place of the last. */
  startAfresh(): void;
}

/**
 * The notification list: what has happened lately, newest last. It only ever
 * shows events, and never pauses the game or waits for the player. It reads
 * the base's Robots and Rovers from the Campaign as the events come, to say
 * which each is about when there are several.
 */
export function createNotificationList(
  container: HTMLElement,
  campaign: Pick<Campaign, "snapshot">,
): NotificationList {
  const list = document.createElement("div");
  list.className = "notifications";
  list.setAttribute("role", "log");
  list.setAttribute("aria-label", "Notifications");
  list.hidden = true;
  container.append(list);
  // As the oldest goes for the newest, the list may need fewer lines; it
  // keeps its height a while, so that it doesn't jump at high game speed.
  holdHeight(list);

  return {
    add(events) {
      const { robots, rovers } = campaign.snapshot();
      for (const event of events) {
        const item = document.createElement("p");
        item.className = "notifications__item";
        if (
          event.kind === "crew-danger" ||
          event.kind === "crew-warning" ||
          event.kind === "life-support-warning" ||
          event.kind === "greenhouse-round-lost" ||
          event.kind === "infrared-round-lost" ||
          event.kind === "radio-round-lost" ||
          event.kind === "lost-on-landing" ||
          event.kind === "storage-tank-lost" ||
          event.kind === "storage-tank-without-power" ||
          event.kind === "habitat-power-warning" ||
          event.kind === "radiation-dose-warning" ||
          event.kind === "solar-particle-event-warning" ||
          event.kind === "solar-particle-event-started" ||
          event.kind === "plume-ejecta-damage" ||
          event.kind === "structure-broken" ||
          event.kind === "machine-broken" ||
          event.kind === "robot-self-repair-started" ||
          event.kind === "micrometeorite-strike" ||
          event.kind === "spare-components-warning" ||
          event.kind === "maintenance-needed" ||
          event.kind === "mission-director-died"
        ) {
          item.classList.add("notifications__item--warning");
        }
        const time = document.createElement("span");
        time.className = "notifications__time";
        time.textContent = formatMoment(event.atMinute);
        item.append(time, ` ${formatEvent(event, robots, rovers)}`);
        list.append(item);
      }
      while (list.childElementCount > MAX_NOTIFICATIONS) {
        list.firstElementChild?.remove();
      }
      list.hidden = list.childElementCount === 0;
    },
    startAfresh() {
      list.replaceChildren();
      list.hidden = true;
    },
  };
}
