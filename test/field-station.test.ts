import { expect, it } from "vitest";
import { loadCampaign } from "../src/simulation";
import {
  fieldworkSave,
  stationSave,
  stationFailureSave,
} from "./try-scenarios/campaign";

function load(save = fieldworkSave()) {
  const result = loadCampaign(save);
  if (!result.ok) throw Error(result.message);
  return result.campaign;
}

const station = {
  structureTypeId: "field-station",
  position: { x: 130, y: 0 },
};
it("requires a surveyed site within reach, with room for an extraction plant", () => {
  const game = load();
  expect(
    game.checkPlacement({ ...station, position: { x: 80, y: 0 } }),
  ).toMatchObject({ ok: false, reason: "outside-station-reach" });
  expect(game.checkPlacement(station)).toMatchObject({ ok: true });
  const preview = game.checkPlacement(station);
  if (!preview.ok) throw Error(preview.message);
  expect(preview.stationPreview).toContain("m cable minimum");
  expect(preview.stationPreview).toContain("1 spare Component");
  expect(game.planConstruction(station)).toMatchObject({ ok: true });
});

const route = "prospecting-metals";
const passenger = "geologist-0";
it("packs an extra day, shelters the geologist and unloads two records on an extended visit", () => {
  const ready = stationSave();
  const game = load(ready);
  const empty = JSON.parse(ready) as {
    state: import("../src/simulation/campaign").CampaignState;
  };
  const stock = empty.state.stockpile.components.find(
    (c) => c.componentId === "spare-component",
  );
  if (!stock) throw Error("Missing spares");
  stock.count = 0;
  const short = load(JSON.stringify(empty));
  const prior = short.save();
  expect(short.startFieldwork(route, passenger, true).ok).toBe(false);
  expect(short.save()).toBe(prior);
  expect(game.startFieldwork("prospecting-silicon", passenger, true).ok).toBe(
    false,
  );
  const food = game.snapshot().food.kilograms;
  expect(game.startFieldwork(route, passenger, true)).toEqual({ ok: true });
  expect(food - game.snapshot().food.kilograms).toBeCloseTo(7.2);
  game.advance(1440 * 3 + 720);
  expect(game.snapshot().expedition?.awayMinutes).toBe(1440 * 7);
  const again = load(game.save());
  const dose = () =>
    again.snapshot().crew.residents.find((p) => p.id === passenger)
      ?.doseMillisieverts ?? 0;
  const before = dose();
  again.advance(720);
  expect(dose() - before).toBeCloseTo(0.0075, 4);
  again.advance(1440 * 4);
  expect(again.snapshot().crew.fieldEvidence).toBe(2);
});

it("automatically recalls on breakdown and updates the return and dose forecast across saves", () => {
  const game = load(stationFailureSave());
  const trip = game.snapshot().expedition;
  if (!trip?.returnsAtMinute) throw Error("Not away");
  const deadline = game
    .snapshot()
    .crew.residents.find((p) => p.id === passenger)
    ?.radiation.lastSafeReturnAtMinute;
  if (!deadline) throw Error("Missing deadline");
  const now = game.snapshot().clock.elapsedMinutes;
  expect(
    game
      .advance(1)
      .some(
        (e) =>
          e.kind === "crew-warning" &&
          e.message.includes("Field station failed"),
      ),
  ).toBe(true);
  const again = load(game.save());
  expect(again.snapshot().expedition).toMatchObject({
    recalled: true,
    returnsAtMinute: now + 1 + 3600,
  });
  expect(
    again.snapshot().crew.residents.find((p) => p.id === passenger)?.radiation
      .shielding,
  ).toBe("Rover");
  expect(
    again.snapshot().crew.residents.find((p) => p.id === passenger)?.radiation
      .lastSafeReturnAtMinute,
  ).toBeLessThan(deadline);
  again.advance(4700);
  expect(again.snapshot().expedition).toBeUndefined();
  expect(again.snapshot().crew.fieldEvidence).toBe(0);
});

it("requires the actual nearby station until the geologist leaves it", () => {
  const game = load(stationSave());
  expect(game.startFieldwork(route, passenger, true).ok).toBe(true);
  game.advance(1440);
  const doc = JSON.parse(game.save()) as {
    state: import("../src/simulation/campaign").CampaignState;
  };
  const trip = doc.state.expeditions[0];
  if (!trip) throw Error();
  const station = doc.state.structures.find((s) => s.id === trip.stationId);
  const lab = doc.state.structures.find(
    (s) => s.structureTypeId === "staffed-lab",
  );
  const deposit = doc.state.deposits[0];
  if (!station || !lab || !deposit) throw Error();
  trip.stationId = lab.id;
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
  trip.stationId = station.id;
  deposit.position = { x: 250, y: 0 };
  expect(loadCampaign(JSON.stringify(doc)).ok).toBe(false);
  game.advance(1440 * 4);
  const home = JSON.parse(game.save()) as typeof doc;
  const inbound = home.state.expeditions[0];
  if (!inbound) throw Error();
  inbound.stationId = "dismantled";
  expect(loadCampaign(JSON.stringify(home)).ok).toBe(true);
});
