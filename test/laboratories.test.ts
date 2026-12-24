import { expect, it } from "vitest";
import { laboratoryAvailability } from "../src/ui/laboratories";
import { load } from "./arrival-trials";
import { staffedLabSave } from "./try-scenarios/campaign";

it("offers a laboratory again after research or teaching releases it", () => {
  const game = load(staffedLabSave());
  const availability = () => laboratoryAvailability(game.snapshot().crew);
  const [lab] = availability().idle;
  if (!lab) throw Error("Expected an idle laboratory");
  expect(game.startProject("sample-analysis", lab.id).ok).toBe(true);
  expect(availability()).toEqual({
    idle: [],
    projectHint: "Finish a project or build another staffed laboratory.",
    contractHint: "Finish a project or build a staffed laboratory.",
  });
  game.setCrewJob("scientist", 1, 1);
  game.advance(1440);
  expect(availability().idle.map((l) => l.id)).toEqual([lab.id]);
  expect(game.startCourse("scientist", "scientist-0", "engineer-0").ok).toBe(
    true,
  );
  expect(availability()).toEqual({
    idle: [],
    projectHint:
      "Pause teaching in Crew jobs to free the university laboratory.",
    contractHint: "Finish a project or build a staffed laboratory.",
  });
  game.pauseCourse();
  expect(availability().idle.map((l) => l.id)).toEqual([lab.id]);
});
