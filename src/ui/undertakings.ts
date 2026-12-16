import type { Campaign, Snapshot } from "../simulation";
import { componentLabel, structureLabel } from "./labels";
import { setText } from "./dom";
type Plan = Snapshot["undertakings"][number];
function provenance(stage: { localKilograms: number; kilograms: number }) {
  const { localKilograms: local, kilograms: total } = stage;
  return `${local} of ${total} kg local (${Math.floor((100 * local) / total)}%) / ${total - local} kg imported or unknown`;
}
export function undertakingPanel(
  campaign: Pick<Campaign, "installStage">,
  refuse: (reason: string | undefined) => void,
) {
  const panel = document.createElement("details");
  panel.className = "screen__card";
  const title = document.createElement("summary");
  title.textContent = "Major undertakings";
  const instructions = document.createElement("p");
  instructions.textContent =
    "Choose one permanent site per undertaking. Each stage installs immediately from free stock, local parts first. Make panels or masts at the Array works. Repeat Extension to reach 75% local mass in a single stage.";
  const cards = document.createElement("div");
  panel.append(title, instructions, cards);
  function card(plan: Plan) {
    const element = document.createElement("article");
    element.setAttribute("aria-label", plan.label);
    const name = document.createElement("h3");
    name.className = "screen__section-title";
    const position = plan.position;
    name.textContent =
      plan.label + (position ? ` / ${position.x}, ${position.y} m` : "");
    const description = document.createElement("p");
    description.textContent =
      structureLabel(plan.host) +
      " / " +
      String(plan.kilowatts) +
      " kW / 1 " +
      plan.specialism +
      ". " +
      plan.details;
    const bills = document.createElement("ol");
    const items = plan.bills.map(() =>
      bills.appendChild(document.createElement("li")),
    );
    const next = document.createElement("button");
    next.className = "panel-button";
    next.addEventListener("click", () => {
      if (!plan.siteId) return;
      const result = campaign.installStage(plan.siteId);
      refuse(result.ok ? undefined : result.message);
    });
    const advice = document.createElement("p");
    const status = document.createElement("p");
    const history = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Installed extensions";
    const log = document.createElement("ol");
    history.append(summary, log);
    element.append(name, description, bills, history, next, advice, status);
    cards.append(element);
    return (current: Plan, jobs: Snapshot["crew"]["jobs"]) => {
      const {
        commissioned,
        extensions,
        bills,
        refusal,
        results,
        minutes,
        problem,
      } = current;
      bills.forEach((bill, i) => {
        const row = items[i];
        if (!row) return;
        const installed = bill.installed;
        const billText = bill.components
          .map(
            (c) =>
              String(c.count) +
              " x " +
              componentLabel(c.componentId) +
              (installed ? "" : ` (${c.free} free)`),
          )
          .join(", ");
        setText(
          row,
          bill.label +
            " / " +
            billText +
            " / " +
            (installed ? "Installed " : "") +
            provenance(installed ?? bill),
        );
      });
      history.hidden = !extensions.length;
      if (log.childElementCount !== extensions.length)
        log.replaceChildren(
          ...extensions.map((stage) => {
            const li = document.createElement("li");
            li.textContent = provenance(stage);
            return li;
          }),
        );
      setText(next, current.next?.label ?? "");
      next.disabled = !!refusal;
      setText(
        advice,
        refusal ??
          (!commissioned
            ? "Ready to install."
            : "Optional extension available."),
      );
      const staffed = jobs.find(
        (j) => j.id === (plan.kind === "garden" ? plan.siteId : plan.kind),
      )?.workers.length;
      const action =
        problem ??
        (staffed
          ? "Working."
          : "Assign a " +
            plan.specialism +
            " below. Check rest and workplace limits.");
      setText(
        status,
        !commissioned
          ? ""
          : `Results ${results} / ${Math.floor(minutes)} minutes ${plan.kind === "garden" ? "grown" : "worked"} this round. ${action}`,
      );
    };
  }
  let previous = "";
  let rows: ReturnType<typeof card>[] = [];
  return {
    panel,
    update(snapshot: Snapshot) {
      const plans = snapshot.undertakings;
      const key = JSON.stringify(
        plans.map((p) => [p.kind, p.siteId, p.position, p.stages]),
      );
      if (key !== previous) {
        cards.replaceChildren();
        rows = plans.map(card);
        previous = key;
      }
      plans.forEach((plan, i) => rows[i]?.(plan, snapshot.crew.jobs));
    },
  };
}
