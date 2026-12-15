import { candidate } from "../src/simulation/crew";
import { beforeAll, expect, it } from "vitest";
import { loadCampaign } from "../src/simulation";
import { vaults } from "./try-scenarios/vaults";
let save: string;
beforeAll(() => {
  save = vaults.save();
}, 60000);
function load(text = save) {
  const result = loadCampaign(text);
  if (!result.ok) throw Error(result.message);
  return result.campaign;
}
it("moves a healthy vault resident across networks immediately without moving supplies or resetting exposure", () => {
  const game = load();
  const before = game.snapshot();
  const nia = before.crew.residents[0];
  if (!nia) throw Error("Missing resident");
  const draw = (snap: typeof before, id: string) =>
    snap.power.networks.find((n) => n.structureIds.includes(id))
      ?.consumptionKilowatts ?? 0;
  expect(game.relocateCrew(nia.id, "east")).toEqual({ ok: true });
  const after = game.snapshot();
  expect(draw(after, nia.vaultId)).toBeCloseTo(
    draw(before, nia.vaultId) - 0.25,
  );
  expect(draw(after, "east")).toBeCloseTo(draw(before, "east") + 1.25);
  const resumed = load(game.save());
  const restored = resumed.snapshot();
  expect(restored.crew.residents[0]).toMatchObject({
    vaultId: "east",
    berth: 1,
    exposure: nia.exposure,
    arrivedAtMinute: nia.arrivedAtMinute,
  });
  expect(
    restored.structures
      .filter((s) => s.vault)
      .slice(0, 2)
      .map((s) => s.vault),
  ).toMatchObject([
    {
      ...before.structures.find((s) => s.id === nia.vaultId)?.vault,
      occupiedBerths: 1,
    },
    {
      occupiedBerths: 1,
      oxygenKilograms: 500,
      waterKilograms: 2100,
      backupMinutes: 360,
    },
  ]);
  expect(
    restored.crew.forecast?.current.networks.flatMap((n) => n.vaultIds),
  ).toEqual(expect.arrayContaining([nia.vaultId, "east", "broken"]));
  resumed.advance(1);
  expect(
    resumed
      .snapshot()
      .structures.filter((s) => s.powered && s.vault?.occupiedBerths)
      .map((s) => s.id),
  ).toEqual([nia.vaultId, "east"]);
});
it("credits the load released on the same network and keeps a booked berth free", () => {
  const game = load();
  const [nia, another] = game.snapshot().crew.residents;
  const candidate = game.snapshot().crew.candidates[0];
  if (!nia || !another || !candidate) throw Error("Missing Crew");
  expect(game.bookCrew(candidate.id, "east", true)).toEqual({ ok: true });
  expect(game.relocateCrew(nia.id, "east")).toEqual({ ok: true });
  expect(game.snapshot().crew.residents[0]?.berth).toBe(2);
  const doc = JSON.parse(game.save()) as {
    state: import("../src/simulation/campaign").CampaignState;
  };
  const { structures, cables } = doc.state;
  const battery = structures.find((s) => s.id === "aux");
  const east = structures.find((s) => s.id === "east");
  const cable = cables.find((c) => c.toStructureId === "east");
  if (!battery || !east?.vault || !cable) throw Error("Missing network");
  structures.push({
    ...east,
    id: "west",
    position: { x: 82, y: 36 },
    vault: { ...east.vault, occupiedBerths: 0, bookedBerths: 0 },
  });
  cables.push({ ...cable, toStructureId: "west" });
  // Two active vaults at 1.25 kW each plus battery upkeep, no room for a second occupant.
  battery.storedKilowattHours = 2.7 / 60;
  const limited = load(JSON.stringify(doc));
  expect(limited.relocateCrew(another.id, "west").ok).toBe(false);
  expect(limited.relocateCrew(nia.id, "west")).toEqual({ ok: true });
  expect(limited.snapshot().crew.bookings[0]).toMatchObject({
    vaultId: "east",
    berth: 1,
  });
});

it("refuses Broken, disconnected and full destinations without changing the save", () => {
  const doc = JSON.parse(save) as {
    state: import("../src/simulation/campaign").CampaignState;
  };
  const { structures, crew } = doc.state;
  const home = structures.find((s) => s.id === "east")?.vault;
  const person = crew?.residents[0];
  if (!crew || !home || !person) throw Error("Missing crew");
  for (let berth = 1; berth <= 24; berth++) {
    crew.residents.push({
      ...candidate("scientist", berth),
      vaultId: "east",
      berth,
      arrivedAtMinute: person.arrivedAtMinute,
    });
  }
  crew.generations[0] = 25;
  home.occupiedBerths = 24;
  const game = load(JSON.stringify(doc));
  const before = game.save();
  for (const [id, message] of [
    ["east", "full"],
    ["broken", "Repair"],
    ["isolated", "Connect"],
  ] as const) {
    const refused = game.relocateCrew(person.id, id);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.message).toContain(message);
  }
  expect(game.save()).toBe(before);
});
