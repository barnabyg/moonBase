import { presencePanel } from "./presence";
import { undertakingPanel } from "./undertakings";
import { universityPanel } from "./university";
import { qualified as canWork } from "../simulation";
import { crewCount } from "./wellbeing";
import { communityPanel } from "./community";
import { facility } from "../catalogue/community";
import { fabricationStatus } from "./fabrication";
import { wellbeingPanel, wellbeingTrend } from "./wellbeing";
import { crewVaults } from "./crew-vaults";
import { supplyPanel } from "./sustainability";
import { medicalPanel } from "./medical-care";
import { createScreen } from "./screen";
import { careerCard } from "./careers";
import { laboratoryStatus } from "./staffed-projects";
import { isStaffedLab, catalogue } from "../catalogue";
import type { Campaign, Snapshot } from "../simulation";
import { formatMoment } from "./format";
import { setText } from "./dom";
import { resourceRefLabel, structureLabel } from "./labels";
import { formatPlant } from "./structure-state";

export function createCrewJobsScreen(
  container: HTMLElement,
  campaign: Pick<
    Campaign,
    | "installStage"
    | "setCrewJob"
    | "reserveCrew"
    | "startCourse"
    | "pauseCourse"
    | "relocateCrew"
  >,
) {
  const screen = createScreen(container, {
    className: "crew-jobs",
    title: "Crew jobs",
  });
  const hint = screen.lead;
  const departments = document.createElement("div");
  const roster = document.createElement("div");
  const supplies = supplyPanel();
  const medical = medicalPanel();
  const projects = undertakingPanel(campaign, (reason) => {
    screen.refuse(reason);
  });
  const community = communityPanel();
  const presence = presencePanel();
  const wellbeing = wellbeingPanel();
  const university = universityPanel(campaign, (message) => {
    screen.refuse(message);
  });
  const homes = crewVaults(campaign);
  screen.body.append(
    university.panel,
    homes.panel,
    supplies.panel,
    presence.panel,
    wellbeing.panel,
    community.panel,
    projects.panel,
    medical.element,
    departments,
    roster,
  );
  const targets = new Map<string, HTMLSelectElement>();
  let previous = "";
  let updates: ((snap: Snapshot) => void)[] = [];

  function select(
    label: string,
    options: readonly HTMLOptionElement[],
    change: () => ReturnType<Campaign["setCrewJob"]>,
  ) {
    const wrapper = document.createElement("label");
    const field = document.createElement("select");
    field.className = "panel-button";
    field.append(...options);
    field.setAttribute("aria-label", label);
    wrapper.append(field);
    field.addEventListener("change", () => {
      const result = change();
      screen.refuse(result.ok ? undefined : result.message);
    });
    return { wrapper, field };
  }
  function controls(
    id: string,
    name: string,
    capacity: number,
    group: boolean,
    section: HTMLElement,
    settings: HTMLElement,
  ) {
    const row = document.createElement("div");
    row.className = "crew-passenger";
    const text = document.createElement("span");
    const submit = (): ReturnType<Campaign["setCrewJob"]> =>
      campaign.setCrewJob(
        id,
        Number(target.field.value),
        Number(priority.field.value),
      );
    const target = select(
      name + (group ? "s to assign" : " limit"),
      Array.from(
        { length: capacity + 1 },
        (_, i) => new Option(String(i), String(i)),
      ),
      submit,
    );
    const priority = select(
      name + " priority",
      [1, 2, 3].map((i) => new Option(String(i), String(i))),
      submit,
    );
    row.append(text);
    priority.wrapper.prepend(group ? "Department priority " : "Priority ");
    target.wrapper.prepend(group ? name + "s to assign " : "Limit ");
    if (group) {
      targets.set(id, target.field);
      row.append(target.wrapper);
      settings.append(priority.wrapper);
    } else {
      const line = document.createElement("div");
      line.className = "crew-passenger";
      const site = document.createElement("span");
      site.textContent = name;
      line.append(site, target.wrapper, priority.wrapper);
      settings.append(line);
    }
    section.append(row);
    updates.push(({ crew }) => {
      const setting = (group ? crew.departments : crew.jobs).find(
        (j) => j.id === id,
      );
      if (!setting) return;
      target.field.value = String(setting.target);
      priority.field.value = String(setting.priority);
    });
    return text;
  }
  function rebuild(snapshot: Snapshot) {
    updates = [];
    targets.clear();
    departments.replaceChildren();
    roster.replaceChildren();
    const { crew } = snapshot;
    const place = (id: string) => {
      if (id === "field-geology") return "Analyse returned samples";
      if (id === "advanced-purification") return "Advanced purification";
      const project = snapshot.undertakings.find((p) => p.kind === id);
      if (project) return project.label;
      if (id === "maintenance") return "Maintenance";
      const s = snapshot.structures.find((s) => s.id === id);
      return s
        ? `${structureLabel(s.structureTypeId)} · ${s.position.x}, ${s.position.y} m`
        : id;
    };
    const missingWorkplace = {
      scientist: "Build a staffed laboratory under Science.",
      engineer: "Build a Plant that produces resources.",
      botanist: "Fit a cultivation kit to a Greenhouse or growing hall.",
      technician: "Waiting for a Robot Maintenance visit.",
      medic: "Build an infirmary under Life Support.",
      geologist:
        "In Expeditions, send a geologist to a Deposit found by Prospecting.",
    };
    function peopleList(label: string, n: number) {
      if (n <= 8) return document.createElement("div");
      const list = document.createElement("details");
      const heading = document.createElement("summary");
      heading.textContent = `${label} · ${n}`;
      list.append(heading);
      return list;
    }
    const rosters = new Map<string, HTMLElement>();
    for (const group of crew.departments) {
      const name = group.id.slice(0, 1).toUpperCase() + group.id.slice(1);
      const title = document.createElement("h3");
      const section = document.createElement("section");
      section.className = "screen__card";
      title.className = "screen__section-title";
      title.textContent = name + "s";
      const people = peopleList(
        name + " careers",
        crew.residents.filter((p) => p.specialism === group.id).length,
      );
      rosters.set(group.id, people);
      const settings = document.createElement("details");
      const summaryLabel = document.createElement("summary");
      summaryLabel.textContent = "Workplace limits and priorities";
      const explanation = document.createElement("p");
      explanation.textContent =
        "Each limit caps staffing at that workplace. Set it to 0 to exclude a site. Priority 3 goes first.";
      settings.append(summaryLabel, explanation);
      section.append(title);
      departments.append(section);
      const summary = controls(
        group.id,
        name,
        Math.max(group.target, group.capacity),
        true,
        section,
        settings,
      );
      section.append(people);
      const groupSites = crew.jobs.filter((j) => j.specialism === group.id);
      const workplaces = document.createElement("details");
      const list = document.createElement("summary");
      list.textContent = `Workplaces (${groupSites.length})`;
      workplaces.append(list);
      workplaces.open = groupSites.length <= 2;
      workplaces.className = "crew-jobs__workplaces";
      section.append(workplaces, settings);
      updates.push(({ crew }) => {
        const sites = crew.jobs.filter((j) => j.specialism === group.id);
        const target =
          crew.departments.find((g) => g.id === group.id)?.target ?? 0;
        const working = sites.flatMap((j) => j.workers).length;
        const open = sites
          .filter((j) => j.ready)
          .reduce((sum, j) => sum + j.target, 0);
        const qualified = crew.residents.filter((p) =>
          canWork(p, group.id),
        ).length;
        const reason = !qualified
          ? "Book a " + group.id + " on the Launch manifest."
          : sites.length && !sites.some((j) => j.target)
            ? "Raise a workplace limit below."
            : group.id === "technician" && open < target
              ? "Check Maintenance below."
              : open < target
                ? "Supply and enable more workplaces."
                : "Check health and reservations, wait for rest to end or book another " +
                  group.id +
                  ".";
        setText(
          summary,
          `${working} working · ${qualified} on base · ${open} ready slots` +
            (working < target
              ? ` · ${target - working} vacant. ${reason}`
              : ""),
        );
      });
      for (const job of groupSites) {
        const label = place(job.id);
        const detail = controls(
          job.id,
          label,
          job.capacity,
          false,
          workplaces,
          settings,
        );
        updates.push((snap) => {
          const current = snap.crew.jobs.find((j) => j.id === job.id);
          const s = snap.structures.find((s) => s.id === job.id);
          if (!current) return;
          const names = current.workers
            .map((id) => snap.crew.residents.find((p) => p.id === id)?.name)
            .join(", ");
          const project = snap.undertakings.find((p) => p.kind === job.id);
          if (project) {
            setText(
              detail,
              label +
                " / " +
                (names ||
                  project.problem ||
                  "Assign staff for the next shift."),
            );
            return;
          }
          if (current.id === "field-geology") {
            setText(
              detail,
              label +
                " · " +
                (names ||
                  "Pair a geologist with scientists during Field geology for extra progress."),
            );
            return;
          }
          if (current.id === "advanced-purification") {
            setText(
              detail,
              label +
                " · " +
                (names ||
                  "Pair one engineer with a scientist at a powered laboratory."),
            );
            return;
          }
          if (current.id === "maintenance") {
            const task = snap.crew.technician;
            const hint =
              "Keep a vault powered. The Robot must collect any required spares and travel to the site.";
            if (!task) {
              setText(
                detail,
                (!snap.structures.some((s) => s.vault && s.powered)
                  ? "Maintenance · Restore power to a vault to resume help."
                  : snap.maintenance.length
                    ? "Maintenance · Waiting for on-site work. Check Work for missing parts."
                    : "Maintenance · No visits due. Assign one technician for the next visit.") +
                  " " +
                  hint,
              );
              return;
            }
            const target = task.target;
            const site =
              target.kind === "structure"
                ? place(target.structureId)
                : target.kind === "machine"
                  ? target.machineId
                  : target.roverId;
            const action =
              names ||
              (!task.available
                ? "Book a fit technician or wait for rest to end."
                : "Assign one technician.");
            setText(
              detail,
              `${site} · ${names ? task.phase : `Robot alone · Next technician task is ${task.phase}`} · Estimate ${task.estimate} min. ${task.available ? `Alone → staffed ${task.solo} → ${task.staffed} min (save ${task.solo - task.staffed} min). ` : ""}${action} · ${hint}`,
            );
            return;
          }
          if (!s) return;
          if (s.structureTypeId === "array-works") {
            setText(detail, label + " · " + fabricationStatus(snap, s, names));
            return;
          }
          const status = current.ready
            ? names || "Unstaffed"
            : s.plant
              ? (formatPlant(s.plant, s.switchedOff) ??
                "Check power, inputs and storage")
              : "Waiting";
          if (facility(s.structureTypeId)) {
            setText(
              detail,
              label +
                " · " +
                (s.conditionPercent <= 0
                  ? "Prioritise repair in Base."
                  : s.switchedOff
                    ? "Switch on in Base."
                    : !s.powered
                      ? "Restore power."
                      : status),
            );
            return;
          }
          if (s.structureTypeId === "infirmary") {
            setText(
              detail,
              label +
                " · " +
                (current.ready
                  ? status
                  : "Restore power or repair the infirmary."),
            );
            return;
          }
          if (s.crop) {
            const h = s.harvest;
            setText(
              detail,
              label +
                " · " +
                (h
                  ? [
                      h.needs ?? (names || "Between shifts"),
                      `${h.kilograms} kg if supplied by ${formatMoment(h.atMinute)}`,
                    ].join(" · ")
                  : "Science. Choose food in the Greenhouse or growing hall."),
            );
            return;
          }
          if (isStaffedLab(s.structureTypeId)) {
            setText(
              detail,
              label +
                " · " +
                laboratoryStatus(snap, s.id) +
                (names ? " " + names : ""),
            );
            return;
          }
          const factor =
            snap.crew.residents.find((p) => current.workers.includes(p.id))
              ?.workFactor ??
            (snap.crew.halfRations ? catalogue.crew.halfRationWorkFactor : 1);
          const output = current.outputs
            .map((flow) => {
              const rate = flow.kilogramsPerHour * s.performance;
              const kg = (n: number) => Number(n.toFixed(4));
              return `${resourceRefLabel(flow.resource)} ${kg(rate)} → ${kg(rate * (1 + catalogue.crew.engineeringBonus * factor))} kg`;
            })
            .join(", ");
          setText(detail, `${label} · ${status}. ${output}`);
        });
      }
    }
    const archive = [
      ...crew.casualties,
      ...crew.returning,
      ...crew.stranded,
      ...crew.bookings,
      ...crew.candidates.filter((p) => p.history?.length),
    ];
    if (archive.length) {
      const past = document.createElement("details");
      const title = document.createElement("summary");
      title.textContent = "Other careers · " + String(archive.length);
      past.append(title);
      for (const p of archive) {
        const card = careerCard();
        card.update(
          p,
          "cause" in p
            ? "Deceased"
            : crew.returning.includes(p)
              ? "Returning"
              : crew.stranded.some((s) => s.id === p.id)
                ? "Stranded"
                : crew.bookings.some((b) => b.id === p.id)
                  ? "Booked"
                  : "Earth",
        );
        past.append(card.element);
      }
      roster.append(past);
    }
    if (!crew.residents.length) return;
    const heading = document.createElement("h3");
    heading.textContent = "Residents without a workplace";
    const others = crew.residents.filter((p) => !rosters.has(p.specialism));
    const otherList = peopleList("Other residents", others.length);
    if (others.length) roster.append(heading, otherList);
    for (const person of crew.residents) {
      const row = document.createElement("div");
      row.className = "crew-passenger";
      const text = document.createElement("span");
      row.append(text);
      const choices = crew.jobs
        .filter((j) => canWork(person, j.specialism))
        .map((j) => new Option(place(j.id), j.id));
      const reserve = select(
        "Reserve " + person.name,
        [new Option("Automatic", ""), ...choices],
        () => campaign.reserveCrew(person.id, reserve.field.value || undefined),
      );
      if (choices.length || person.reservation) row.append(reserve.wrapper);
      const card = careerCard();
      reserve.wrapper.prepend("Workplace ");
      (rosters.get(person.specialism) ?? otherList).append(row, card.element);
      updates.push((snap) => {
        const p = snap.crew.residents.find((p) => p.id === person.id);
        if (!p) return;
        card.update(
          p,
          p.availability,
          p,
          snap.crew.halfRations,
          snap.lander.legEndsAtMinute !== undefined && snap.crew.forecast
            ? snap.clock.elapsedMinutes + snap.crew.forecast.landing
            : undefined,
        );
        reserve.field.value = p.reservation ?? "";
        const site = snap.crew.jobs.find((j) => j.workers.includes(p.id));
        const task = site
          ? "Working at " + place(site.id)
          : p.availability !== "available"
            ? p.availability
            : p.reservation
              ? "Reserved at " + place(p.reservation) + " · waiting"
              : !choices.length
                ? missingWorkplace[p.specialism]
                : "Available";
        const vault =
          snap.structures
            .filter((s) => s.vault)
            .findIndex((s) => s.id === p.vaultId) + 1;
        setText(
          text,
          `${p.name} · ${p.visitor ? "visiting " : ""}${[p.specialism, ...(p.qualifications ?? [])].join(", ")} · Vault ${vault} · ${task} · ${p.minutesToday}/${catalogue.crew.shiftMinutes} min today · ${wellbeingTrend(p.wellbeing)}`,
        );
      });
    }
  }
  return {
    open(specialism?: string) {
      screen.open();
      if (
        specialism === "undertakings" ||
        specialism === "university" ||
        specialism === "supplies" ||
        specialism === "vaults" ||
        specialism === "presence" ||
        specialism === "community" ||
        specialism === "wellbeing"
      ) {
        const panel = {
          undertakings: projects.panel,
          university: university.panel,
          supplies: supplies.panel,
          vaults: homes.panel,
          presence: presence.panel,
          community: community.panel,
          wellbeing: wellbeing.panel,
        }[specialism];
        panel.open = true;
        panel.querySelector("summary")?.focus();
        panel.scrollIntoView({ block: "start" });
        return;
      }
      const field = specialism ? targets.get(specialism) : undefined;
      if (field) {
        field.focus();
        field.scrollIntoView({ block: "center" });
      } else screen.body.scrollTop = 0;
    },
    update(snapshot: Snapshot) {
      university.update(snapshot);
      homes.update(snapshot);
      supplies.update(snapshot);
      medical.update(snapshot);
      wellbeing.update(snapshot);
      community.update(snapshot);
      presence.update(snapshot);
      projects.update(snapshot);
      const { jobs, residents, departments } = snapshot.crew;
      const working = jobs.reduce((n, j) => n + j.workers.length, 0);
      setText(
        screen.figure,
        `${working} working · ${crewCount(snapshot.crew)}`,
      );
      setText(
        hint,
        !residents.length
          ? "Book Crew under Launch manifest → Imports and bring them to a powered vault."
          : !jobs.length
            ? "Build a staffed laboratory or a Plant that makes resources, such as an extraction plant."
            : "Set a count for automatic assignment or pick a workplace beside a name. A named assignment raises the count if needed. Each person works up to 8 hours per Earth Day.",
      );
      const key = JSON.stringify([
        departments.map((g) => [g.id, g.capacity]),
        jobs.map((j) => [j.id, j.specialism, j.capacity]),
        residents.map((p) => [p.id, p.qualifications]),
        snapshot.crew.casualties,
        snapshot.crew.returning,
        snapshot.crew.stranded.map((p) => p.id),
        snapshot.crew.bookings,
        snapshot.crew.candidates.map((p) => p.id),
      ]);
      if (previous !== key) {
        rebuild(snapshot);
        previous = key;
      }
      for (const update of updates) update(snapshot);
    },
  };
}
