import { wearRobot } from "./self-repair";
import { goOnExpedition } from "./robot-expedition";
import { checkFieldStations } from "./fieldwork";
import { wearStructures } from "./condition";
import { coatSolarArrays } from "./dust-coating";
import { catalogue } from "../catalogue";
import type { CampaignState } from "./campaign";
import {
  flight,
  largestRecovery,
  reliefPlan,
  type Threat,
} from "./crew-forecast";
import { setLaunchManifest } from "./launch-manifest";
import { useCrewSupplies, settleCrew, survival } from "./crew-supplies";
import { workCrew } from "./crew-jobs";
import { runGreenhouses } from "./greenhouses";
import { watchHabitatPower } from "./habitat-power";
import { flyLander, sendLander } from "./lander";
import { useLifeSupport } from "./life-support";
import { reserveKilograms } from "./life-support-reserve";
import { readLunation } from "./lunation";
import { runPlants, switchPlant } from "./plants";
import { supplyPower } from "./power";
import { readSaveDocument, writeSaveDocument } from "./save";

type Scenario = "ordinary" | "harvest" | "water" | "oxygen";
function low() {
  return { value: Infinity, minutes: 0 };
}
function margins(state: CampaignState) {
  const lows = { water: low(), oxygen: low(), food: low(), backup: low() };
  const homes = state.structures.flatMap((s) => (s.vault ? [s.vault] : []));
  return {
    lows,
    sample: (minutes: number) => {
      if (!state.crew?.residents.length) return;
      function record(key: keyof typeof lows, value: number) {
        if (value < lows[key].value) lows[key] = { value, minutes };
      }
      record("food", state.food?.kilograms ?? 0);
      for (const home of homes)
        if (home.occupiedBerths)
          record("backup", home.backupMinutes ?? survival.backup);
      for (const { stockId: id, kilograms } of state.lifeSupport) {
        if (id !== "water" && id !== "oxygen") continue;
        let available = Math.max(0, kilograms - reserveKilograms(id));
        for (const home of homes)
          if (home.occupiedBerths)
            available +=
              id === "water" ? home.waterKilograms : home.oxygenKilograms;
        record(id, available);
      }
    },
  };
}

function copyCampaign(source: CampaignState) {
  const copy = readSaveDocument(writeSaveDocument(source));
  if (!copy.ok) throw Error(copy.message);
  return copy.state;
}

// Replay the resource part of advanceOneTick on a private copy. Allow wear and Dust
// but no future construction, repairs, random hazards or discretionary commands.
function* project(
  source: CampaignState,
  scenario: Scenario,
  unit?: string,
  extra?: "water" | "food" | "oxygen",
) {
  const state = copyCampaign(source);
  const { horizon, landing } = flight(state);
  const { lows, sample } = margins(state);
  let shortage: Threat | undefined;
  let harm: { name: string; minutes: number; cause: string } | undefined;
  let harvest: { id: string; minutes: number; kg: number } | undefined;
  if (unit && scenario !== "harvest") switchPlant(state, unit, "off");
  const treated = new Set(
    state.crew?.residents.filter((p) => p.treatment).map((p) => p.id),
  );
  const deaths = state.crew?.casualties?.length ?? 0;
  sample(0);
  let minutes = 0;
  while (minutes < horizon && !state.ended) {
    if (minutes % 120 === 0) yield undefined;
    const daylight =
      readLunation(state.elapsedMinutes, catalogue.lunation).part ===
      "daylight";
    state.elapsedMinutes++;
    minutes++;
    wearStructures(state);
    coatSolarArrays(state, daylight);
    const supplies = useCrewSupplies(state);
    sample(minutes);
    flyLander(state);
    for (const trip of state.expeditions) {
      if (!state.crew?.residents.some((p) => p.fieldRoverId === trip.roverId))
        continue;
      const robot = state.robots.find((r) => r.id === trip.robotId);
      if (robot) {
        wearRobot(robot);
        goOnExpedition(state, robot, trip);
      }
    }
    supplyPower(state, daylight);
    if (state.expeditions.length) checkFieldStations(state, []);

    const { rates, working, clinicians } = workCrew(state);
    runPlants(state, rates);
    const events = runGreenhouses(
      state,
      rates,
      scenario === "harvest" && !harvest ? unit : undefined,
    );
    for (const e of events)
      if (e.kind === "food-harvested")
        harvest ??= { id: e.structureId, minutes, kg: e.kept };
    settleCrew(state, supplies, working, rates, clinicians, true);
    const dangers = useLifeSupport(state);
    dangers.push(...watchHabitatPower(state, undefined, undefined));
    sample(minutes);
    const casualty = state.crew?.casualties?.[deaths];
    if (casualty)
      harm ??= { name: casualty.name, minutes, cause: casualty.cause };
    const death = dangers.find((e) => e.kind === "mission-director-died");
    if (death) {
      const name = "Mission Director";
      const resource =
        death.cause.kind === "ran-out" ? death.cause.stockId : "power";
      if (resource === "water" || resource === "oxygen" || resource === "power")
        shortage ??= { name, kind: resource, minutes };
      harm ??= {
        name,
        minutes,
        cause: "Campaign ends from " + resource + " loss",
      };
    }
    if (!harm || !shortage) {
      const affected = new Map<Threat["kind"], string[]>();
      for (const p of state.crew?.residents ?? []) {
        if (p.fieldRoverId) continue;
        if (!p.treatment) treated.delete(p.id);
        else if (!treated.has(p.id))
          harm ??= { name: p.name, minutes, cause: p.treatment.cause };
        const supply = supplies.get(p.vaultId);
        if (!supply || shortage) continue;
        const kind = supply.power
          ? "power"
          : supply.oxygen < 1 - 1e-8
            ? "oxygen"
            : supply.water < 1 - 1e-8
              ? "water"
              : supply.food < 1 - 1e-8
                ? "food"
                : undefined;
        if (kind) {
          const names = affected.get(kind) ?? [];
          names.push(p.name);
          affected.set(kind, names);
        }
      }
      for (const [kind, names] of affected)
        shortage ??= { kind, name: names.join(", "), minutes: minutes - 1 };
    }
  }
  return {
    scenario,
    unit,
    lows,
    shortage,
    harm,
    minutes,
    harvest,
    relief: reliefPlan(source, landing, shortage),
    extra,
    landing,
    refusal: "",
  };
}

export function resilience(state: CampaignState) {
  // Capture the instant of the request, even if the live clock runs between yields.
  return compare(copyCampaign(state));
}
function* compare(source: CampaignState) {
  const ordinary = yield* project(source, "ordinary");
  yield ordinary;
  if (ordinary.harvest)
    yield* compareFailure(source, "harvest", ordinary.harvest.id);
  for (const { scenario, unit } of largestRecovery(source))
    yield* compareFailure(source, scenario, unit);
}

function* compareFailure(
  source: CampaignState,
  scenario: Exclude<Scenario, "ordinary">,
  unit: string,
) {
  const failure = yield* project(source, scenario, unit);
  const extra = scenario === "harvest" ? "food" : scenario;
  const state = copyCampaign(source);
  const manifest = state.launchManifest.filter((l) => l.itemId !== extra);
  const count =
    (state.launchManifest.find((l) => l.itemId === extra)?.count ?? 0) + 1;
  const edit = setLaunchManifest(state, [
    ...manifest,
    { itemId: extra, count },
  ]);
  const check = edit.ok && !state.lander.trip ? sendLander(state) : edit;
  if (!check.ok) {
    yield { ...failure, refusal: check.message };
    return;
  }
  yield failure;
  const comparison = yield* project(state, scenario, unit, extra);
  yield comparison;
}
