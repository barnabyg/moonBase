export const requiredStages = 3;
export function commissioned(p: { stages: readonly unknown[] }) {
  return p.stages.length >= requiredStages;
}
