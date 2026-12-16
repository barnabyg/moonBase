import { catalogue, isStaffedLab } from "../catalogue";
import type { Specialism } from "../catalogue/crew";
import type { CampaignState } from "./campaign";
import type { Candidate, CrewState } from "./crew";
import { availability, readJobs } from "./crew-jobs";
import { labProblem } from "./projects";
import { recordEvent } from "./careers";

export interface Course {
  role: Specialism;
  mentorId: string;
  learnerId: string;
  labId: string;
}
export interface University {
  started: boolean;
  graduated: boolean;
  course?: Course | undefined;
}

export function qualified(
  p: Pick<Candidate, "specialism" | "qualifications">,
  role: Specialism,
) {
  return p.specialism === role || !!p.qualifications?.includes(role);
}
export function attending(course: Course | undefined, id: string) {
  return course?.mentorId === id || course?.learnerId === id;
}
export function releaseCourse(crew: CrewState, id: string) {
  if (crew.university && attending(crew.university.course, id))
    delete crew.university.course;
}

function classroom(state: CampaignState, id?: string) {
  return state.structures.find(
    (s) =>
      (!id || s.id === id) &&
      isStaffedLab(s.structureTypeId) &&
      !state.crew?.projects?.some((p) => p.labId === s.id) &&
      !labProblem(state, s),
  );
}
function pair(state: CampaignState, c: Course) {
  const residents = state.crew?.residents;
  const mentor = residents?.find((p) => p.id === c.mentorId);
  const learner = residents?.find((p) => p.id === c.learnerId);
  if (
    !mentor ||
    !learner ||
    mentor.visitor ||
    learner.visitor ||
    mentor.reservation ||
    learner.reservation ||
    mentor.fieldRoverId ||
    learner.fieldRoverId ||
    !qualified(mentor, c.role) ||
    mentor.experienceDays < 1 ||
    qualified(learner, c.role)
  )
    return;
  return { mentor, learner };
}
export function validUniversity(state: CampaignState) {
  const u = state.crew?.university,
    c = u?.course;
  return (
    !u ||
    (u.started &&
      (!c ||
        (!!pair(state, c) &&
          state.structures.some(
            (s) => s.id === c.labId && isStaffedLab(s.structureTypeId),
          ) &&
          !state.crew?.projects?.some((p) => p.labId === c.labId))))
  );
}
function interruption(state: CampaignState, c: Course, minute: number) {
  const people = pair(state, c);
  if (!people)
    return "Choose two residents without reservations. The mentor needs the specialism and one completed shift. The learner must lack that qualification.";
  for (const p of [people.mentor, people.learner]) {
    const status = availability(p, minute);
    if (status !== "available")
      return p.name + " is " + status + ". Wait for both to be available.";
  }
  if (!classroom(state, c.labId))
    return "Build, power or free a staffed laboratory. Finish its project first.";
  return;
}
export function startCourse(
  state: CampaignState,
  role: Specialism,
  mentorId: string,
  learnerId: string,
) {
  const crew = state.crew;
  if (!crew || state.ended || crew.university?.course)
    return {
      ok: false as const,
      message: "Choose a running base with Crew and pause any current course.",
    };
  const course = {
    role,
    mentorId,
    learnerId,
    labId: classroom(state)?.id ?? "",
  };
  const message = interruption(state, course, state.elapsedMinutes);
  if (message) return { ok: false as const, message };
  crew.university = {
    started: true,
    graduated: crew.university?.graduated ?? false,
    course,
  };
  return { ok: true as const };
}
export function pauseCourse(state: CampaignState) {
  const u = state.crew?.university;
  if (state.ended || !u?.course)
    return { ok: false as const, message: "Choose a course in progress." };
  delete u.course;
  return { ok: true as const };
}
export function teach(state: CampaignState) {
  const u = state.crew?.university,
    c = u?.course;
  if (!u || !c || interruption(state, c, state.elapsedMinutes - 1)) return [];
  const people = pair(state, c);
  if (!people) return [];
  const { mentor, learner } = people;
  const studies = (learner.studies ??= []);
  let study = studies.find((s) => s.role === c.role);
  if (!study) {
    study = { role: c.role, minutes: 0 };
    studies.push(study);
  }
  if (++study.minutes >= catalogue.crew.courseMinutes) {
    learner.studies = studies.filter((s) => s !== study);
    (learner.qualifications ??= []).push(c.role);
    recordEvent(
      learner,
      state.elapsedMinutes,
      "Qualified locally as " + c.role + " with " + mentor.name,
    );
    u.graduated = true;
    delete u.course;
  }
  return [mentor, learner];
}
export function activeGraduateRoles(
  state: CampaignState,
  jobs = readJobs(state),
) {
  const people = state.crew?.residents;
  return [
    ...new Set(
      jobs
        .filter((j) =>
          j.workers.some((id) =>
            people?.some(
              (p) => p.id === id && p.qualifications?.includes(j.specialism),
            ),
          ),
        )
        .map((j) => j.specialism),
    ),
  ];
}
export function readUniversity(
  state: CampaignState,
  jobs: ReturnType<typeof readJobs>,
) {
  const u = state.crew?.university,
    c = u?.course;
  const learner = state.crew?.residents.find((p) => p.id === c?.learnerId);
  return {
    started: !!u?.started,
    graduated: !!u?.graduated,
    active: activeGraduateRoles(state, jobs),
    labId: c?.labId ?? classroom(state)?.id,
    course: c
      ? {
          ...c,
          minutes:
            learner?.studies?.find((s) => s.role === c.role)?.minutes ?? 0,
          problem: interruption(state, c, state.elapsedMinutes),
        }
      : undefined,
  };
}
