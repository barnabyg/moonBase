import { catalogue } from "../catalogue";
import type { CampaignState } from "./campaign";
import type { Resident } from "./crew";
import { crewWorkFactor } from "./crew-supplies";
import { MINUTES_PER_EARTH_DAY } from "./clock";
import {
  currentStep,
  findWorn,
  finishMaintenance,
  isClaimedBy,
} from "./maintenance";
import { robotPerformance } from "./self-repair";

// After Robots work, only one visit can claim the technician's minute.
// Never assist loading, travel or a Robot interrupted by self-repair.
export function technicianTask(state: CampaignState) {
  for (const order of state.maintenance) {
    const visit = order.visit;
    if (!visit || visit.installScreen) continue;
    const step = currentStep(visit, order.workedMinutes);
    if (!step || step.step === "loading-spare-components") continue;
    const activity = step.step === "cleaning" ? "cleaning" : "maintaining";
    const robot = state.robots.find(
      (r) => r.activity.kind === activity && isClaimedBy(r, order.target),
    );
    if (!robot || robotPerformance(robot) <= 0) continue;
    const diagnosis =
      activity === "cleaning"
        ? 0
        : Math.max(0, catalogue.crew.diagnosisMinutes - (order.diagnosis ?? 0));
    return { order, visit, step, robot, diagnosis };
  }
}

export function technicianPreview(
  state: CampaignState,
  task: NonNullable<ReturnType<typeof technicianTask>>,
  person: Resident | undefined,
  used: number,
  active: boolean,
) {
  const { step, robot, order } = task;
  const speed = robotPerformance(robot);
  let remaining = step.minutes - step.doneMinutes;
  const solo = Math.ceil(remaining / speed);
  let diagnosis = task.diagnosis;
  let staffed = 0;
  let productive = 0;
  while (remaining > 0 && staffed < solo) {
    if ((state.elapsedMinutes + staffed) % MINUTES_PER_EARTH_DAY === 0)
      used = 0;
    remaining -= speed;
    if (person && used < catalogue.crew.shiftMinutes) {
      const rate = crewWorkFactor(state, person, productive++);
      if (diagnosis > 0) diagnosis -= rate;
      else remaining -= speed * rate;
      used++;
    }
    staffed++;
  }
  return {
    target: { ...order.target },
    phase:
      step.step === "cleaning"
        ? "Preventive cleaning"
        : task.diagnosis > 0
          ? "Diagnosis"
          : "Assisted repair",
    solo,
    staffed,
    estimate: active ? staffed : solo,
    available: !!person,
  };
}

export function assistMaintenance(state: CampaignState, rate: number) {
  const task = technicianTask(state);
  if (!task) return [];
  const { order, visit, step, robot, diagnosis } = task;
  if (diagnosis > 0) {
    order.diagnosis = (order.diagnosis ?? 0) + Math.min(rate, diagnosis);
    return [];
  }
  const worn = findWorn(state, order.target);
  if (!worn) return [];
  order.workedMinutes += Math.min(
    step.minutes - step.doneMinutes,
    robotPerformance(robot) * rate,
  );
  order.assisted = true;
  if (currentStep(visit, order.workedMinutes)) return [];
  robot.carrying = [];
  return finishMaintenance(state, order, worn);
}
