import { catalogue } from "../catalogue";
import type { Snapshot } from "../simulation";

export function formatScientistDays(workedMinutes: number): string {
  return String(
    Number((workedMinutes / catalogue.crew.shiftMinutes).toFixed(3)),
  );
}

export type LaboratoryAvailability = ReturnType<typeof laboratoryAvailability>;

/** Both panels offer the same labs. Projects distinguish a lab in use for teaching
 * from one assigned to a project when explaining why none are free. */
export function laboratoryAvailability(crew: Snapshot["crew"]) {
  const unassigned = crew.labs.filter(
    (lab) => !crew.projects.some((project) => project.labId === lab.id),
  );
  const course = crew.university.course;
  const idle = course
    ? unassigned.filter((lab) => lab.id !== course.labId)
    : unassigned;
  const staffing = crew.residents.length
    ? undefined
    : "Bring a scientist on the next Launch.";
  const choice = course
    ? "Pause teaching in Crew jobs to free the university laboratory."
    : "Choose an idle laboratory.";
  const projectHint = !crew.labs.length
    ? "Build a staffed laboratory."
    : (staffing ??
      (unassigned.length
        ? choice
        : "Finish a project or build another staffed laboratory."));
  const contractHint =
    staffing ??
    (idle.length ? choice : "Finish a project or build a staffed laboratory.");
  return { idle, projectHint, contractHint };
}
