import { catalogue } from "../catalogue";
import type { Specialism } from "../catalogue/crew";
import type { Campaign, Snapshot } from "../simulation";
import { qualified } from "../simulation";
import { setText } from "./dom";
import { structureLabel } from "./labels";

const routes: Record<Specialism, string> = {
  scientist: "Repeat Thermal study under Research Tasks.",
  engineer: "Staff a recreation room or running extraction plant.",
  botanist: "Staff a dining hall or tend crops.",
  medic: "Staff an infirmary or exercise room.",
  technician: "Assist a Robot during Maintenance.",
  geologist:
    "Return field evidence from Expeditions and analyse it alongside a scientist in Field geology.",
};
function select(label: string, parent: HTMLElement) {
  const field = document.createElement("select");
  field.className = "panel-button";
  field.setAttribute("aria-label", label);
  const wrapper = document.createElement("label");
  wrapper.append(label + " ", field);
  parent.append(wrapper);
  return field;
}
function options(field: HTMLSelectElement, items: [string, string][]) {
  const key = JSON.stringify(items);
  if (field.dataset["choices"] === key) return;
  field.dataset["choices"] = key;
  const value = field.value;
  field.replaceChildren(...items.map(([id, label]) => new Option(label, id)));
  if (items.some(([id]) => id === value)) field.value = value;
}
export function universityPanel(
  campaign: Pick<Campaign, "startCourse" | "pauseCourse" | "reserveCrew">,
  refuse: (message: string | undefined) => void,
) {
  const panel = document.createElement("details");
  panel.className = "screen__card";
  const summary = document.createElement("summary");
  const info = document.createElement("p");
  const form = document.createElement("div");
  form.className = "crew-passenger";
  const role = select("Course specialism", form);
  options(
    role,
    catalogue.crew.specialisms.map((r) => [r, r]),
  );
  const mentor = select("Course mentor", form);
  const learner = select("Course learner", form);
  const hint = document.createElement("p");
  const action = document.createElement("button");
  action.className = "panel-button";
  const results = document.createElement("p");
  const assignments = document.createElement("div");
  panel.append(summary, info, form, hint, action, results, assignments);
  function report(result: ReturnType<Campaign["reserveCrew"]>) {
    refuse(result.ok ? undefined : result.message);
  }
  action.onclick = () => {
    report(
      form.hidden
        ? campaign.pauseCourse()
        : campaign.startCourse(
            role.value as Specialism,
            mentor.value,
            learner.value,
          ),
    );
  };
  let previous = "";
  function update(s: Snapshot) {
    const { residents, jobs, university: u } = s.crew;
    const c = u.course;
    setText(
      summary,
      "Lunar university · " +
        (c
          ? c.role +
            " " +
            String(c.minutes) +
            "/" +
            String(catalogue.crew.courseMinutes) +
            " min"
          : String(u.active.length) + "/3 locally trained specialisms working"),
    );
    if (!panel.open) return;
    const site = (id: string) => {
      const t = s.structures.find((v) => v.id === id);
      return t
        ? structureLabel(t.structureTypeId) +
            " (" +
            String(t.position.x) +
            ", " +
            String(t.position.y) +
            ")"
        : id;
    };
    const person = (id: string) =>
      residents.find((p) => p.id === id)?.name ?? id;
    const cost = `Teaching occupies one staffed laboratory (1 kW, insulated 0.5 kW). Research must wait there. Both people leave other jobs for ${catalogue.crew.courseMinutes} minutes each. Pause to release them and the lab without losing progress.`;
    setText(
      info,
      (u.labId
        ? site(u.labId) + " · "
        : "Build, power or free a staffed laboratory. ") + cost,
    );
    form.hidden = !!c;
    setText(action, c ? "Pause course" : "Start course");
    if (c) {
      setText(
        hint,
        person(c.mentorId) +
          " teaching " +
          person(c.learnerId) +
          " · " +
          (c.problem ?? "Course running"),
      );
      action.disabled = false;
    } else {
      const chosen = role.value as Specialism;
      const candidates = residents.filter(
        (p) =>
          !p.visitor &&
          !p.reservation &&
          ["working", "available"].includes(p.availability),
      );
      const mentors = candidates.filter(
        (p) => qualified(p, chosen) && p.experienceDays >= 1,
      );
      const learners = candidates.filter((p) => !qualified(p, chosen));
      const label = (p: (typeof residents)[number]) => {
        const job = jobs.find((j) => j.workers.includes(p.id));
        return (
          p.name +
          " · " +
          p.specialism +
          " · " +
          (job ? site(job.id) : "available")
        );
      };
      options(
        mentor,
        mentors.map((p) => [
          p.id,
          label(p) + " · " + String(p.experienceDays) + " shifts",
        ]),
      );
      options(
        learner,
        learners.map((p) => [
          p.id,
          label(p) +
            " · " +
            String(p.studies?.find((v) => v.role === chosen)?.minutes ?? 0) +
            " min saved",
        ]),
      );
      action.disabled = !u.labId || !mentors.length || !learners.length;
      setText(
        hint,
        String(mentors.length) +
          " mentors · " +
          String(learners.length) +
          " learners available. A qualified mentor needs one completed shift. " +
          routes[chosen] +
          " Release reservations or wait for rest to end. Learners must lack this qualification.",
      );
    }
    const missing = catalogue.crew.specialisms.filter(
      (r) => !residents.some((p) => p.qualifications?.includes(r)),
    );
    setText(
      results,
      String(u.active.length) +
        "/3 locally trained specialisms working · " +
        (u.active.join(", ") || "none") +
        ". Courses without resident graduates · " +
        (missing.join(", ") || "none") +
        ".",
    );
    const graduates = residents.flatMap(
      (p) =>
        p.qualifications?.map((r) => ({
          p,
          r,
          sites: jobs.filter((j) => j.specialism === r),
        })) ?? [],
    );
    const key = JSON.stringify(
      graduates.map(({ p, r, sites }) => [
        p.id,
        r,
        p.reservation,
        p.availability,
        sites.map((j) => [j.id, j.ready, j.workers.includes(p.id)]),
      ]),
    );
    if (previous === key) return;
    previous = key;
    assignments.replaceChildren();
    for (const { p, r, sites } of graduates) {
      const row = document.createElement("div");
      row.className = "crew-passenger";
      row.append(
        p.name +
          " · " +
          r +
          " · " +
          (sites.some((j) => j.workers.includes(p.id))
            ? "working"
            : (p.availability === "working"
                ? "working elsewhere"
                : p.availability) +
              ". " +
              routes[r]),
      );
      const field = select("Assign graduate " + r + " " + p.name, row);
      options(field, [
        ["", "Automatic"],
        ...sites.map((j): [string, string] => [
          j.id,
          site(j.id) + (j.ready ? "" : " · waiting"),
        ]),
      ]);
      if (p.reservation && !sites.some((j) => j.id === p.reservation))
        field.append(
          new Option("Reserved at " + site(p.reservation), p.reservation),
        );
      field.value = p.reservation ?? "";
      field.onchange = () => {
        const result = campaign.reserveCrew(p.id, field.value || undefined);
        if (!result.ok) field.value = p.reservation ?? "";
        report(result);
      };
      assignments.append(row);
    }
  }
  return { panel, update };
}
