import { loadCampaign, type Campaign } from "../src/simulation";
const day = 1440;
function requireSuccess(result: { ok: boolean; message?: string }) {
  if (!result.ok) throw Error(result.message ?? "Arrival setup failed");
}
export function load(text: string) {
  const r = loadCampaign(text);
  if (!r.ok) throw Error(r.message);
  return r.campaign;
}
export function site(game: Campaign, type: string) {
  const s = game.snapshot().structures.find((s) => s.structureTypeId === type);
  if (!s) throw Error(type + " missing");
  return s.id;
}
export function send(game: Campaign) {
  if (game.snapshot().crew.forecast?.risk)
    requireSuccess(game.acceptCrewRisk());
  requireSuccess(game.sendLander());
  game.advance(10 * day);
}
function sow(game: Campaign) {
  const house = site(game, "greenhouse");
  requireSuccess(game.fitCropKit(house));
  requireSuccess(game.chooseCrop(house, "staple", "confirm"));
  requireSuccess(game.setCrewJob("botanist", 1, 1));
}
function lab(game: Campaign, count: number) {
  requireSuccess(
    game.startProject("sample-analysis", site(game, "staffed-lab")),
  );
  requireSuccess(game.setCrewJob("scientist", count, 1));
}
export function dozenResidents(ready: string) {
  const game = load(ready);
  const home = site(game, "crew-habitat");

  for (let flight = 0; flight < 3; flight++) {
    requireSuccess(game.suggestCrew(home));
    requireSuccess(
      game.setLaunchManifest([
        { itemId: "food", count: 6 },
        ...(flight
          ? []
          : [
              { itemId: "crop-kit", count: 1 },
              { itemId: "nutrients", count: 3 },
            ]),
      ]),
    );
    send(game);

    if (flight === 1)
      requireSuccess(game.switchPlant(site(game, "greenhouse"), "off"));
    if (!flight) {
      sow(game);
      lab(game, 1);
      game.advance(day);
      requireSuccess(
        game.startProject("water-recovery", site(game, "staffed-lab")),
      );
      requireSuccess(game.setCrewJob("scientist", 3, 1));
    }
  }

  requireSuccess(game.unlockDesign("water-recovery"));
  requireSuccess(
    game.planConstruction({
      structureTypeId: "water-recovery-plant",
      position: { x: 25, y: 38 },
    }),
  );
  game.advance(4 * day);

  return { game, home };
}
export function cropTeams(ready: string) {
  const base = load(ready);
  const home = site(base, "crew-habitat");
  requireSuccess(
    base.setLaunchManifest([
      { itemId: "food", count: 2 },
      { itemId: "crop-kit", count: 1 },
      { itemId: "nutrients", count: 2 },
    ]),
  );
  requireSuccess(base.bookCrew("scientist-0", home));
  send(base);
  base.advance(day - (base.snapshot().clock.elapsedMinutes % day));

  return (count: number) => {
    const flight = load(base.save());
    for (const id of count === 2
      ? ["botanist-0"]
      : ["botanist-0", "scientist-1", "technician-0"])
      requireSuccess(flight.bookCrew(id, home));
    send(flight);
    const save = JSON.parse(flight.save()) as {
      state: { food: { kilograms: number } };
    };
    save.state.food.kilograms = 32;
    const team = load(JSON.stringify(save));
    sow(team);
    lab(team, count / 2);

    return team;
  };
}
