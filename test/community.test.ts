import { candidate } from "../src/simulation/crew";
import type { CampaignState } from "../src/simulation/campaign";
import { beforeAll, expect, it } from "vitest";
import { load, site } from "./arrival-trials";
import { communitySave } from "./try-scenarios/community";
import { loadSample } from "./sample-saves";

let ready: string;
beforeAll(() => {
  ready = communitySave();
});
it("serves 48 residents only when both rooms have power and staff, including after reload", () => {
  expect(
    loadSample("version-58.moonbase").snapshot().crew.community.together,
  ).toBe(0);
  const game = load(ready);
  expect(game.snapshot().crew.community.together).toBe(0);
  expect(game.setCrewJob("botanist", 1, 1).ok).toBe(true);
  expect(game.setCrewJob("engineer", 1, 1).ok).toBe(true);
  game.advance(1);
  expect(game.snapshot().crew.community.together).toBe(48);
  expect(game.snapshot().crew.residents[47]?.wellbeing.target).toBe(85);
  const room = site(game, "recreation-room");
  expect(game.switchPlant(room, "off").ok).toBe(true);
  game.advance(1);
  const replay = load(game.save());
  expect(replay.snapshot().crew.community.together).toBe(0);
  expect(replay.snapshot().crew.residents[47]?.wellbeing.target).toBe(80);
  expect(replay.switchPlant(room, "on").ok).toBe(true);
  replay.advance(1);
  expect(replay.snapshot().crew.community.together).toBe(48);
  const doc = JSON.parse(replay.save()) as { state: CampaignState };
  doc.state.cables = doc.state.cables.filter(
    (c) => c.toStructureId !== room && c.fromStructureId !== room,
  );
  const disconnected = load(JSON.stringify(doc));
  disconnected.advance(1);
  expect(disconnected.snapshot().crew.community.together).toBe(0);
});

it("counts 48 seats once per service, leaving further residents unserved", () => {
  const { state: s } = JSON.parse(ready) as { state: CampaignState };
  const crew = s.crew,
    home = s.structures.find((v) => v.vault),
    dining = s.structures.find((r) => r.structureTypeId === "dining-hall");
  if (!crew || !home?.vault || !dining) throw Error("Missing facility");
  s.structures.push({
    ...home,
    id: "third",
    vault: { ...home.vault, occupiedBerths: 2 },
  });
  for (const [i, role] of (["engineer", "medic"] as const).entries()) {
    crew.residents.push({
      ...candidate(role, 1),
      vaultId: "third",
      berth: i + 1,
      arrivedAtMinute: 0,
    });
  }
  crew.generations[1] = 2;
  crew.generations[5] = 2;
  s.structures.push(
    { ...dining, id: "comms", structureTypeId: "communications-room" },
    { ...dining, id: "gym", structureTypeId: "exercise-room" },
  );
  const game = load(
    JSON.stringify({ ...(JSON.parse(ready) as object), state: s }),
  );
  for (const [role, n] of [
    ["engineer", 2],
    ["botanist", 1],
    ["medic", 1],
  ] as const)
    expect(game.setCrewJob(role, n, 1).ok).toBe(true);
  const snapshot = game.snapshot().crew;
  expect(snapshot.community.services.map((r) => r.served)).toEqual([
    48, 48, 48, 48,
  ]);
  expect(snapshot.residents[47]?.wellbeing.target).toBe(95);
  expect(snapshot.residents[48]?.wellbeing.target).toBe(90);
});
