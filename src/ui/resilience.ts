import { catalogue } from "../catalogue";
import type { Campaign } from "../simulation";
import { formatMoment } from "./format";

type Row = Exclude<
  ReturnType<ReturnType<Campaign["resilience"]>["next"]>["value"],
  void
>;

function describe(row: Row, start: number, previous?: Row) {
  const { scenario, extra, unit, shortage, harm, lows, harvest } = row;
  const at = (minutes: number) => formatMoment(start + Math.ceil(minutes));
  const label =
    scenario === "ordinary"
      ? "Ordinary operation"
      : scenario === "harvest"
        ? "Next harvest lost"
        : "Largest " + scenario + " recovery offline";
  const title = label + (unit ? " · " + unit : "");
  const item = catalogue.launch.items.find((i) => i.id === extra)?.brings;
  const delivery =
    extra && item && "kilograms" in item
      ? "Extra " +
        extra +
        " · " +
        String(item.kilograms) +
        " kg ordered for " +
        at(row.landing) +
        ". "
      : "";
  const low = (key: keyof typeof lows, units = "kg") => {
    const margin = lows[key];
    return Number.isFinite(margin.value)
      ? String(Number(margin.value.toFixed(2))) +
          " " +
          units +
          " at " +
          at(margin.minutes)
      : "no residents";
  };
  const heading = document.createElement("h4");
  heading.textContent = title + (extra ? " + delivery" : "");
  const risk = document.createElement("p");
  risk.textContent =
    delivery +
    (shortage
      ? shortage.name +
        " · " +
        shortage.kind +
        " shortfall at " +
        at(shortage.minutes) +
        ". "
      : "No shortage. ") +
    (harm
      ? harm.name + " · " + harm.cause + " at " + at(harm.minutes) + ". "
      : "No new harm through " + at(row.minutes) + ". ");
  const details = document.createElement("p");
  details.className = "launch-manifest__intro";
  details.textContent =
    "Food low " +
    low("food") +
    ", water " +
    low("water") +
    ", oxygen " +
    low("oxygen") +
    ". Backup low " +
    low("backup", "min") +
    "." +
    (harvest
      ? " First harvest at " +
        at(harvest.minutes) +
        " · " +
        harvest.kg.toFixed(2) +
        " kg stored."
      : "");
  const action = document.createElement("p");
  const baseline = previous?.harm;
  const effect =
    extra && baseline
      ? harm && harm.minutes <= baseline.minutes
        ? "This delivery cannot prevent the first harm. "
        : harm
          ? "This delivery delays the first harm. "
          : "This delivery prevents harm through the forecast. "
      : "";
  action.textContent =
    effect +
    (shortage ? row.relief.action : "") +
    (row.refusal
      ? " Extra " +
        (scenario === "harvest" ? "food" : scenario) +
        " unavailable. " +
        row.refusal
      : "");
  return [heading, risk, details, action];
}

export function createResilience(campaign: Pick<Campaign, "resilience">) {
  const element = document.createElement("div");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "screen__button";
  button.textContent = "Compare resilience";
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  const results = document.createElement("div");
  element.append(button, status, results);
  let now = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function clear() {
    clearTimeout(timer);
    timer = undefined;
    results.replaceChildren();
    status.textContent = "";
    button.textContent = "Compare resilience";
  }
  button.addEventListener("click", () => {
    if (timer !== undefined) {
      clear();
      return;
    }
    const start = now;
    const rows = campaign.resilience();
    const scenarios = new Set<string>();
    let previous: Row | undefined;
    button.textContent = "Cancel comparison";
    status.textContent = "Simulating from " + formatMoment(start) + "…";
    const intro = document.createElement("p");
    intro.textContent =
      "Read-only from " +
      formatMoment(start) +
      ". Recheck after edits. Current equipment and Condition through Night and dawn, with shifts and batches. No repairs, new hazards or new flights except the extra supply test. To try that delivery, add one pack in Supplies and send the Lander now if home. Check passenger risk first.";
    results.replaceChildren(intro);
    function step() {
      const until = performance.now() + 8;
      do {
        const next = rows.next();
        if (next.done) {
          timer = undefined;
          button.textContent = "Compare resilience";
          status.textContent =
            "Comparison complete. " +
            (!scenarios.has("harvest")
              ? "No harvest expected. Check nutrients, power, water and botanist shifts. "
              : "") +
            ["water", "oxygen"]
              .filter((id) => !scenarios.has(id))
              .map(
                (id) =>
                  "No active " + id + " recovery. Check power and inputs.",
              )
              .join(" ");
          return;
        }
        if (next.value) {
          scenarios.add(next.value.scenario);
          results.append(...describe(next.value, start, previous));
          previous = next.value;
        }
      } while (performance.now() < until);
      timer = setTimeout(step, 0);
    }
    timer = setTimeout(step, 0);
  });
  return {
    element,
    clear,
    update(minutes: number, residents: number) {
      now = minutes;
      element.hidden = !residents;
    },
  };
}
