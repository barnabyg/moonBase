import { fieldReturnDelay, residentMinutes } from "./robot-expedition";
import { catalogue, batchHoursOf } from "../catalogue";
import { outputsOf, workingRecipeOf, consumptionPerHour } from "./plants";
import { structurePerformance } from "./condition";
import { readJobs } from "./crew-jobs";
import { crewWorkFactor } from "./crew-supplies";
import type { CampaignState } from "./campaign";
import { MINUTES_PER_EARTH_DAY as day } from "./clock";
import type { Passenger } from "./crew";
import { readFood } from "./food";
import { nextHarvest } from "./crops";
import { reserveKilograms } from "./life-support-reserve";
import { readLifeSupport } from "./life-support";
import { lunationMinutes, readLunation } from "./lunation";
import { occupiedNetworks } from "./crew-power";
import { readLaunchManifest } from "./launch-manifest";
import { readLander, sendLander } from "./lander";
import { climbingDownMinutes } from "./arrival";
import { cargoHandlingMinutes } from "./unloading";
import { isDesignUnlocked } from "./tech-tree";

const legs = catalogue.lander.roundTripEarthDays;
const home = Math.round(legs.toMoon * day);
const turnaround = Math.round(legs.turnaround * day);
const roundTrip = Math.round(legs.toEarth * day) + turnaround + home;

export function flight(state: CampaignState) {
  const trip = state.lander.trip;
  const remaining = trip ? trip.legEndsAtMinute - state.elapsedMinutes : 0;
  const landing = !trip
    ? roundTrip
    : remaining +
      (trip.leg === "travelling-to-earth"
        ? turnaround + home
        : trip.leg === "turnaround"
          ? home
          : 0);
  const then = readLunation(state.elapsedMinutes + landing, catalogue.lunation);
  const { daylight, lunation } = lunationMinutes(catalogue.lunation);
  // A night-time arrival still needs a complete Night after the next dusk.
  const dawn =
    landing +
    then.minutesRemaining +
    (then.part === "night" ? lunation : lunation - daylight);
  return { landing, horizon: Math.max(dawn, landing + roundTrip + day) };
}

type Stock = "oxygen" | "water" | "food";
export interface Threat {
  kind: Stock | "power";
  name: string;
  minutes: number;
  backupMinutes?: number | undefined;
}
function low(value: number, minutes = 0) {
  return { value, minutes };
}
function record(
  target: ReturnType<typeof low>,
  value: number,
  minutes: number,
) {
  if (value < target.value) {
    target.value = value;
    target.minutes = minutes;
  }
}

// Step between changes of demand, supply or sunlight. No campaign ticks or hazard draws.
function project(
  state: CampaignState,
  proposed: boolean,
  landing: number,
  horizon: number,
) {
  const crew = state.crew;
  const staying =
    crew?.residents.filter(
      (p) => !proposed || !crew.returnIds?.includes(p.id),
    ) ?? [];
  const arriving = proposed ? (crew?.bookings ?? []) : [];

  const returns = staying
    .filter((p) => p.fieldRoverId)
    .map((person) => ({
      person,
      at: fieldReturnDelay(state, person.fieldRoverId),
    }))
    .sort((a, b) => a.at - b.at);
  const occupants: Passenger[] = staying.filter((p) => !p.fieldRoverId);

  const food = readFood(state);
  let kg = food.kilograms;
  let threat: Threat | undefined;
  function danger(
    kind: Threat["kind"],
    person: Pick<Passenger, "name">,
    at: number,
    backupMinutes?: number,
  ) {
    const minutes = Math.floor(at + 1e-7);
    if (!threat || minutes < threat.minutes)
      threat = { kind, name: person.name, minutes, backupMinutes };
  }
  const networks = occupiedNetworks(
    state,
    staying,
    arriving,
    landing,
    horizon,
    danger,
  );
  const lows = {
    food: low(Infinity),
    oxygen: low(Infinity),
    water: low(Infinity),
  };
  const homes = state.structures.flatMap(({ id, vault }) =>
    vault
      ? [{ id, oxygen: vault.oxygenKilograms, water: vault.waterKilograms }]
      : [],
  );
  const stocks = readLifeSupport(state).flatMap<{
    id: "water" | "oxygen";
    director: number;
    incoming: number;
    kilograms: number;
    limitKilograms: number;
  }>((stock) => {
    const id = stock.stockId;
    if (id !== "water" && id !== "oxygen") return [];
    const director =
      state.missionDirector.residence === "lander"
        ? 0
        : (catalogue.lifeSupportStocks.find((s) => s.id === id)
            ?.usePerEarthDayKilograms ?? 0);
    let incoming = 0;
    for (const line of state.launchManifest) {
      const item = catalogue.launch.items.find(
        (i) => i.id === line.itemId,
      )?.brings;
      if (item?.kind === "life-support" && item.stockId === id)
        incoming += item.kilograms * line.count;
    }
    return [{ ...stock, id, director, incoming }];
  });
  function demand() {
    return (
      occupants.length *
      catalogue.food.perResidentDayKilograms *
      (crew?.halfRations && staying.length ? 0.5 : 1)
    );
  }
  function durationOfFood(start: number) {
    let remaining = kg,
      now = start,
      n = occupants.length;
    const each =
      (catalogue.food.perResidentDayKilograms *
        (crew?.halfRations && staying.length ? 0.5 : 1)) /
      day;
    for (const r of returns) {
      const need = (r.at - now) * n * each;
      if (need > remaining) break;
      remaining -= need;
      now = r.at;
      n++;
    }
    return n ? (now - start + remaining / (each * n)) / day : undefined;
  }
  let foodDays = durationOfFood(0);
  const openingDays = foodDays;
  const delivery = { food: 0, oxygen: 0, water: 0 };
  let overflow = 0;
  function consume(start: number, duration: number) {
    const first = occupants[0];
    if (first) {
      const rate = demand() / day;
      const lasts = kg / rate;
      if (lasts < duration - 1e-7) danger("food", first, start + lasts);
      kg = Math.max(0, kg - duration * rate);
      record(lows.food, kg, start + Math.min(duration, Math.round(lasts)));
    }
    for (const stock of stocks) {
      const { id, director } = stock;
      const reserve = reserveKilograms(id);
      const rate = catalogue.crew[id] / day;
      // Residents draw the common surplus before the Director consumes this minute's share.
      const total = rate * occupants.length + director / day;
      const surplus = Math.max(0, stock.kilograms - reserve);
      const full = total ? Math.floor(surplus / total) : 0;
      const shared = !occupants.length
        ? 0
        : Math.min(
            duration,
            full +
              Math.min(1, (surplus - full * total) / (rate * occupants.length)),
          );
      const directorLasts = director
        ? (stock.kilograms - shared * rate * occupants.length) /
          (director / day)
        : Infinity;
      if (directorLasts <= duration + 1e-7)
        danger(id, { name: "Mission Director" }, start + directorLasts);
      stock.kilograms = Math.max(
        0,
        stock.kilograms -
          (duration * director) / day -
          shared * rate * occupants.length,
      );
      let available = Math.max(0, stock.kilograms - reserve);
      for (const vault of homes) {
        const people = occupants.filter((p) => p.vaultId === vault.id);
        if (!people[0]) continue;
        const lasts = shared + vault[id] / (rate * people.length);
        if (lasts < duration - 1e-7) danger(id, people[0], start + lasts);
        vault[id] = Math.max(
          0,
          vault[id] - (duration - shared) * rate * people.length,
        );
        available += vault[id];
      }
      if (first) record(lows[id], available, start + duration);
    }
  }

  function through(from: number, until: number) {
    let now = from;
    while (returns[0] && returns[0].at <= until) {
      const next = returns[0];
      if (next.at > now) consume(now, next.at - now);
      occupants.push(next.person);
      now = next.at;
      returns.shift();
    }
    if (until > now) consume(now, until - now);
  }
  through(0, landing);
  if (proposed || state.lander.trip?.leg === "travelling-to-moon") {
    overflow = Math.max(
      0,
      food.incomingKilograms - Math.max(0, food.landingCapacityKilograms - kg),
    );
    delivery.food = food.incomingKilograms - overflow;
    kg += delivery.food;
    for (const s of stocks) {
      delivery[s.id] = Math.min(
        s.incoming,
        Math.max(0, s.limitKilograms - s.kilograms),
      );
      overflow += s.incoming - delivery[s.id];
      s.kilograms += delivery[s.id];
    }
  }
  occupants.push(...arriving);
  const foodAtLanding = kg;
  const landingDays = durationOfFood(landing);
  if (arriving.length) foodDays = landingDays;
  through(landing, horizon);
  return {
    people: staying.length + arriving.length,
    lows,
    foodDays,
    openingDays,
    landingDays,
    foodAtLanding,
    overflow,
    delivery,
    threat,
    networks,
  };
}

function duration(minutes: number) {
  if (minutes <= 0) return "now";
  const days = Math.floor(minutes / day);
  const hours = Math.floor((minutes % day) / 60);
  return (
    "in " +
    [
      days && String(days) + "d",
      hours && String(hours) + "h",
      minutes % 60 && String(minutes % 60) + "m",
    ]
      .filter(Boolean)
      .join(" ")
  );
}

export function reliefPlan(
  state: CampaignState,
  landing: number,
  threat: Threat | undefined,
) {
  const manifest = readLaunchManifest(state);
  const resource = threat?.kind ?? "food";
  if (resource === "power")
    return {
      minutes: undefined,
      interveneBy: threat?.minutes,
      action:
        "Check the affected network now. Restore its cable or add charged batteries before backup runs out.",
    };
  const item = catalogue.launch.items.find((i) =>
    resource === "food"
      ? i.brings.kind === "food"
      : i.brings.kind === "life-support" && i.brings.stockId === resource,
  );
  function impossible(action: string) {
    return { minutes: undefined, interveneBy: undefined, action };
  }
  if (!item || !isDesignUnlocked(state, item.designId))
    return impossible("Unlock the supply Design in the Tech Tree first.");
  const funds =
    manifest.funds?.totalMillionDollars ?? state.fundingMillionDollars;
  const spare = funds - (manifest.locked ? 0 : manifest.costMillionDollars);
  const cost = item.priceMillionDollars;
  const fee = catalogue.launch.feeMillionDollars;
  let minutes = landing;
  let intervention = state.lander.trip
    ? landing - home
    : (threat?.minutes ?? landing) - landing;
  let condition = "";
  if (!state.lander.trip) {
    const check = sendLander({ ...state, lander: { ...state.lander } });
    if (!check.ok) {
      if (check.reason !== "cargo-aboard" && check.reason !== "robot-aboard")
        return impossible(check.message);
      const wait = Math.max(
        state.lander.cargo.length
          ? Math.max(
              1,
              cargoHandlingMinutes().loading -
                (state.unloading?.workedMinutes ?? 0),
            )
          : 0,
        ...state.robots.map((r) =>
          r.arrival ? climbingDownMinutes() - r.arrival.workedMinutes : 0,
        ),
      );
      minutes += wait;
      condition = "At best after unloading and Robot descent. ";
    }
  }
  const full =
    manifest.payloadMassKilograms + item.massKilograms >
    catalogue.launch.payloadMassLimitKilograms;
  if (manifest.locked || full) {
    if (spare < cost + fee)
      return impossible(
        (full && !manifest.locked ? "Remove cargo or " : "") +
          "Raise Funding for the next Launch.",
      );
    const pad = readLander(state).landingPadId;
    const cargo = manifest.items.map(
      (l) => catalogue.launch.items.find((i) => i.id === l.itemId)?.brings.kind,
    );
    const wait = Math.max(
      pad && cargo.includes("component") ? cargoHandlingMinutes().loading : 0,
      cargo.includes("robot") ? climbingDownMinutes() : 0,
    );
    minutes += roundTrip + wait;
    condition =
      (manifest.locked
        ? "Locked. "
        : "Payload full. Reduce imports or wait. ") +
      (wait ? "Allow extra time for the Robot. " : "");
    intervention = (threat?.minutes ?? minutes) - roundTrip;
  } else if (spare < cost + (manifest.costMillionDollars ? 0 : fee))
    return impossible("Reduce the order or raise Funding for supplies.");
  const action =
    condition +
    "Add " +
    resource +
    " under Supplies. Earliest additional delivery " +
    duration(minutes) +
    ".";
  if (!threat) return { minutes, interveneBy: undefined, action };
  const deadline =
    minutes > threat.minutes
      ? "Too late by Launch alone. " +
        (resource === "food"
          ? "Use half rations to stretch remaining food."
          : "Check local vault stores.")
      : (state.lander.trip && !manifest.locked && !full
          ? "Edit before Earth departure "
          : "Send the Lander ") +
        duration(intervention) +
        ".";
  return {
    minutes,
    interveneBy: minutes > threat.minutes ? undefined : intervention,
    action: action + " " + deadline,
  };
}

// Estimates only. Use today's actual shift, condition and paid-for batch progress.
function conditionalOutput(
  state: CampaignState,
  jobs: ReturnType<typeof readJobs>,
  id: "oxygen" | "water",
  recoveryOnly = false,
) {
  const producers = state.structures.flatMap((site) => {
    if (!site.powered) return [];
    const recipe = workingRecipeOf(site);
    if (!recipe) return [];
    if (recoveryOnly && (site.switchedOff || recipe.id !== "recover-" + id))
      return [];
    const flow = outputsOf(state, site, recipe).find(
      (f) => f.resource.kind === "life-support" && f.resource.stockId === id,
    );
    if (!flow) return [];
    const workers = jobs.find((j) => j.id === site.id)?.workers ?? [];
    const labour =
      state.crew?.residents.reduce(
        (n, p) =>
          n +
          (workers.includes(p.id) && !state.crew?.returnIds?.includes(p.id)
            ? crewWorkFactor(state, p)
            : 0),
        0,
      ) ?? 0;
    const bonus = labour * catalogue.crew.engineeringBonus;
    const performance = structurePerformance(site);
    if (!performance) return [];
    const hours = batchHoursOf(recipe);
    const remaining = 1 - (site.batch?.minutesWorked ?? 0) / (60 * hours);
    const minutes = Math.ceil((remaining * hours * 60) / performance - 1e-9);
    const kilograms =
      flow.kilogramsPerHour *
      hours *
      (1 + (site.batch?.bonus ?? 0) + remaining * bonus);
    return [
      {
        id: site.id,
        perHour: site.switchedOff
          ? 0
          : flow.kilogramsPerHour * performance * (1 + bonus),
        minutes,
        kilograms,
      },
    ];
  });
  const largest = producers.sort((a, b) => b.perHour - a.perHour)[0];
  const perHour = producers.reduce((sum, p) => sum + p.perHour, 0);
  const used = consumptionPerHour(state, { kind: "life-support", stockId: id });
  return {
    perHour,
    used,
    largest: largest?.id,
    withoutLargest: perHour - (largest?.perHour ?? 0),
    next: producers.sort((a, b) => a.minutes - b.minutes)[0],
  };
}

export function largestRecovery(state: CampaignState) {
  const jobs = readJobs(state);
  return (["water", "oxygen"] as const).flatMap((scenario) => {
    const unit = conditionalOutput(state, jobs, scenario, true).largest;
    return unit ? [{ scenario, unit }] : [];
  });
}

function conditionalHarvest(
  state: CampaignState,
  landing: number,
  plan: ReturnType<typeof project>,
) {
  const crew = state.crew;
  if (!crew) return undefined;
  // A departing botanist cannot tend an existing crop. Don't assume new staff before landing.
  const residents = crew.residents.filter(
    (p) => !crew.returnIds?.includes(p.id),
  );
  const base = { ...state, crew: { ...crew, residents } };
  const harvest = nextHarvest(base);
  if (!harvest) return undefined;
  const minutes = harvest.atMinute - state.elapsedMinutes;
  const food = readFood(state);
  const after = minutes >= landing;
  const starting = after ? plan.foodAtLanding : food.kilograms;
  const daily =
    catalogue.food.perResidentDayKilograms * (crew.halfRations ? 0.5 : 1);
  const passengerMinutes = after
    ? (plan.people - residents.length) * (minutes - landing)
    : 0;
  const need =
    ((residentMinutes(base, minutes, after ? landing : 0) + passengerMinutes) *
      daily) /
    day;
  const before = Math.max(0, starting - need);
  const capacity = after
    ? food.landingCapacityKilograms
    : food.capacityKilograms;
  const kept = Math.min(harvest.kilograms, Math.max(0, capacity - before));
  return {
    minutes,
    before,
    kept,
    shortfall:
      Math.max(0, need - starting) +
      (after
        ? Math.max(
            0,
            (residentMinutes(base, landing) * daily) / day - food.kilograms,
          )
        : 0),
    lost: harvest.kilograms - kept,
  };
}

// While half rations last, deficit grows half as fast as it does with empty stores.
function rationDeadline(
  state: CampaignState,
  landing: number,
  stocks: ReturnType<typeof project>,
) {
  const crew = state.crew;
  if (!crew?.halfRations || !crew.residents.length) return undefined;
  const { foodIncapacity, foodDeath } = catalogue.crew.survivalMinutes;
  const supplied = Math.min(landing, (stocks.openingDays ?? 0) * day);
  const delivered = (stocks.landingDays ?? 0) * day;
  const deadlines = crew.residents
    .map((p) => {
      const debt = p.exposure?.foodDebt ?? 0;
      const fatal = debt >= foodIncapacity;
      const left = (fatal ? foodDeath : foodIncapacity) - debt;
      const returnAt = fieldReturnDelay(state, p.fieldRoverId);
      const before =
        returnAt + left + Math.min(left, Math.max(0, supplied - returnAt) / 2);
      const after = Math.max(landing, returnAt);
      const available = Math.max(0, delivered - (after - landing));
      const minutes = Math.ceil(
        before + Math.min(Math.max(0, before - after), available / 2) - 1e-7,
      );
      return { name: p.name, minutes, fatal };
    })
    .sort((a, b) => a.minutes - b.minutes || Number(b.fatal) - Number(a.fatal));
  const first = deadlines[0];
  if (!first) return undefined;
  const { minutes, fatal } = first;
  const names = deadlines
    .filter((d) => d.minutes === minutes && d.fatal === fatal)
    .map((d) => d.name)
    .join(", ");
  return {
    minutes,
    names,
    fatal,
    warning:
      names +
      " — " +
      (fatal ? "death" : "unable to work") +
      " " +
      duration(minutes) +
      " on half rations. Restore full rations and maintain food supplies.",
  };
}

export function expansionForecast(
  state: CampaignState,
  jobs = readJobs(state),
) {
  if (!state.crew?.bookings.length && !state.crew?.residents.length)
    return undefined;
  const { landing, horizon } = flight(state);
  const current = project(state, false, landing, horizon);
  const unchanged =
    !state.crew.bookings.length &&
    !state.crew.returnIds?.length &&
    (!state.launchManifest.length ||
      state.lander.trip?.leg === "travelling-to-moon");
  const plan = unchanged ? current : project(state, true, landing, horizon);
  const risk =
    state.crew.bookings.length &&
    plan.threat &&
    state.lander.trip?.leg !== "travelling-to-moon"
      ? JSON.stringify([
          plan.threat.name,
          plan.threat.kind,
          Math.floor(plan.threat.minutes / day),
        ])
      : undefined;
  const threat = state.lander.trip ? plan.threat : current.threat;
  const relief = reliefPlan(state, landing, threat);
  const stockWarning = threat
    ? threat.name +
      " faces a " +
      threat.kind +
      " shortfall " +
      duration(threat.minutes) +
      ". " +
      relief.action
    : undefined;
  const nutrition = rationDeadline(state, landing, current);
  const warning =
    [stockWarning, nutrition?.warning].filter(Boolean).join(" ") || undefined;
  const proposedRelief =
    threat === plan.threat ? relief : reliefPlan(state, landing, plan.threat);
  const production = {
    oxygen: conditionalOutput(state, jobs, "oxygen"),
    water: conditionalOutput(state, jobs, "water"),
  };
  const harvest = conditionalHarvest(state, landing, plan);
  return {
    current,
    plan,
    landing,
    horizon,
    risk,
    accepted: !!risk && risk === state.crew.acceptedRisk,
    relief,
    proposedRelief,
    warning,
    nutrition,
    threat,
    production,
    harvest,
  };
}
