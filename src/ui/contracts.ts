import { catalogue, projectComplete } from "../catalogue";
import type { Campaign, Snapshot } from "../simulation";
import { setText } from "./dom";
import { formatMoment, formatDuration, plural } from "./format";

const { projects, shiftMinutes, laboratoryCapacity } = catalogue.crew;
const briefs = projects.filter((spec) => "sponsor" in spec);
type Lab = Snapshot["crew"]["labs"][number];

function estimate(lab: Lab, now: number, deadline: number) {
  if (lab.finishInMinutes === undefined)
    return lab.problem ?? "Assign scientists in Crew jobs.";
  const finish = now + lab.finishInMinutes;
  return `${plural(lab.workers, "scientist")} working now. Estimated finish ${formatMoment(finish)}. ${finish <= deadline ? "On time." : "Late. Assign more scientists or raise the lab priority."}`;
}

function displaced(snapshot: Snapshot, labs: readonly Lab[]) {
  const losses: string[] = [];
  for (const lab of labs) {
    const before = snapshot.crew.labs.find((l) => l.id === lab.id);
    if (!before || before.workers <= lab.workers) continue;
    const project = snapshot.crew.projects.find((p) => p.labId === lab.id);
    const spec = projects.find((p) => p.id === project?.id);
    if (spec)
      losses.push(
        `${spec.label} loses ${plural(before.workers - lab.workers, "scientist")}.`,
      );
  }
  return losses.join(" ");
}

export function createContracts(
  campaign: Pick<Campaign, "previewContract" | "startProject">,
  refuse: (message: string | undefined) => void,
) {
  const section = document.createElement("section");
  section.setAttribute("aria-label", "Research contracts");
  const cards = briefs.map((spec) => {
    const card = document.createElement("article");
    card.className = "screen__card";
    card.setAttribute("aria-label", spec.label);
    const heading = document.createElement("h3");
    heading.className = "task-card__name";
    heading.textContent = `${spec.label} · $${spec.grantMillionDollars}M`;
    const detail = document.createElement("div");
    const terms = document.createElement("p");
    terms.className = "research-tasks__now-detail";
    terms.textContent = `${spec.sponsor} · ${spec.question} Deliver ${spec.result.toLowerCase()} in ${formatDuration(spec.deadlineMinutes)}. ${spec.regolithKilograms} kg Regolith on acceptance · ${plural(spec.personDays, "scientist-day")} · 1–${laboratoryCapacity} scientists in a powered lab.`;
    const status = document.createElement("p");
    const actions = document.createElement("div");
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "screen__button";
    toggle.textContent = "Decline " + spec.label;
    toggle.addEventListener("click", () => {
      refuse(undefined);
      detail.hidden = !detail.hidden;
      toggle.textContent =
        (detail.hidden ? "Review " : "Decline ") + spec.label;
    });
    detail.append(terms, status, actions);
    card.append(heading, detail, toggle);
    section.append(card);
    const choices = new Map<string, HTMLElement>();
    return (snapshot: Snapshot) => {
      const {
        crew,
        clock: { elapsedMinutes: now },
      } = snapshot;
      const project = crew.projects.find((p) => p.id === spec.id);
      const active = project?.deadlineMinute !== undefined;
      toggle.hidden = active;
      if (active) detail.hidden = false;
      const due = project?.deadlineMinute ?? now + spec.deadlineMinutes;
      const lab = crew.labs.find((l) => l.id === project?.labId);
      const idle = crew.labs.filter(
        (l) =>
          crew.university.course?.labId !== l.id &&
          !crew.projects.some((p) => p.labId === l.id),
      );
      const stock = Math.floor(
        snapshot.bulkResources.find((b) => b.resourceId === "regolith")
          ?.kilograms ?? 0,
      );
      const hint = !crew.residents.length
        ? "Bring a scientist on the next Launch."
        : !idle.length
          ? "Finish a project or build a staffed laboratory."
          : crew.university.course
            ? "Pause teaching in Crew jobs to free the university laboratory."
            : "Choose an idle laboratory.";
      const last = !project
        ? ""
        : projectComplete(spec, project)
          ? `Paid $${spec.grantMillionDollars}M. `
          : "Expired without payment. ";
      setText(
        status,
        active
          ? `Due ${formatMoment(due)} · ${Number((project.workedMinutes / shiftMinutes).toFixed(3))} / ${spec.personDays} scientist-days. ${lab ? estimate(lab, now, due) : hint}`
          : `${last}${stock} kg in stock. ${stock < spec.regolithKilograms ? "Dig more Regolith with the excavator." : hint}`,
      );
      for (const [id, row] of choices) {
        if (!idle.some((l) => l.id === id)) {
          row.remove();
          choices.delete(id);
        }
      }
      for (const choice of idle) {
        const site = snapshot.structures.find((s) => s.id === choice.id);
        if (!site) continue;
        let row = choices.get(choice.id);
        if (!row) {
          row = document.createElement("div");
          const button = document.createElement("button");
          button.type = "button";
          button.className = "screen__button";
          button.addEventListener("click", () => {
            const result = campaign.startProject(spec.id, choice.id);
            refuse(result.ok ? undefined : result.message);
          });
          row.append(button, document.createElement("span"));
          actions.append(row);
          choices.set(choice.id, row);
        }
        const labs = campaign.previewContract(spec.id, choice.id);
        const preview = labs.find((l) => l.id === choice.id);
        const button = row.querySelector("button");
        const note = row.querySelector("span");
        if (button)
          setText(
            button,
            `${active ? "Move" : "Accept"} ${spec.label} · ${site.position.x}, ${site.position.y} m`,
          );
        if (note)
          setText(
            note,
            preview
              ? " " +
                  estimate(preview, now, due) +
                  " " +
                  displaced(snapshot, labs)
              : "",
          );
      }
    };
  });
  return {
    section,
    update(snapshot: Snapshot) {
      for (const update of cards) update(snapshot);
    },
  };
}
