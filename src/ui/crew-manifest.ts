import { crewCount } from "./wellbeing";
import { catalogue } from "../catalogue";
import {
  medicalRemoval,
  type Campaign,
  type Snapshot,
  vaultDrawKilowatts,
} from "../simulation";
import {
  formatMoment,
  plural,
  formatKilogramAmount,
  formatMillionDollars,
} from "./format";
import { resourceLabel, structureLabel } from "./labels";
import { setText } from "./dom";
import { visitStatus } from "./visitors";
import { createCrewForecast } from "./crew-forecast";

export type CrewChoices = Pick<
  Campaign,
  | "relocateCrew"
  | "sendLander"
  | "setCrewReturn"
  | "bookCrew"
  | "cancelCrew"
  | "suggestCrew"
  | "acceptCrewRisk"
  | "resilience"
>;
const rules = catalogue.crew;

function describePay(snapshot: Snapshot) {
  const p = snapshot.crew.payroll;
  const moment = (minutes: number) =>
    formatMoment(snapshot.clock.elapsedMinutes + minutes);
  const lines = [];
  if (p.minutesUntilPay !== undefined)
    lines.push(
      "Next pay " +
        formatMillionDollars(p.nextMillionDollars) +
        " on " +
        moment(p.minutesUntilPay) +
        " · " +
        formatMillionDollars(p.perLunation) +
        "/Lunation · Funding covers " +
        plural(p.coveredLunations ?? 0, "Lunation") +
        ".",
    );
  if (p.projectedLunations !== undefined)
    lines.push(
      "With bookings and planned Exports, " +
        formatMillionDollars(p.projectedRate) +
        "/Lunation for " +
        plural(p.projectedLunations, "Lunation") +
        ".",
    );
  if (p.committed && (lines.length || p.arrearsMillionDollars))
    lines.push("Manifest first · " + formatMillionDollars(p.committed) + ".");
  return lines.join(" ");
}

function describeReturn(snapshot: Snapshot) {
  const plan = snapshot.crew.returnPreview;
  if (!plan) return "";
  if (!plan.ok) return plan.reason;
  const displaced = plan.displaced
    .map(
      (line) =>
        formatKilogramAmount(line.kilograms) +
        " kg of " +
        resourceLabel(line.resourceId).toLowerCase(),
    )
    .join(", ");
  const change = displaced
    ? `First reduce Exports by ${displaced} · lose ${formatMillionDollars(plan.lostMillionDollars)}. `
    : "No Exports displaced. ";
  const balance =
    plan.shortfallMillionDollars > 0
      ? `Launch short by ${formatMillionDollars(plan.shortfallMillionDollars)}. Remove imports before sending.`
      : "Launch affordable.";
  return `With one more passenger · ${change}Proceeds ${formatMillionDollars(plan.proceedsMillionDollars)} · burn ${formatKilogramAmount(plan.burnKilograms)} kg of propellant. ${balance}`;
}

function portrait(index: number) {
  const skin = [
    "#965c42",
    "#c68c65",
    "#f6cd9e",
    "#e1aa80",
    "#aa7256",
    "#f3d6ae",
  ][index % 6];
  const hair = ["#382733", "#1c2434", "#744335", "#473636", "#3a2934"][
    index % 5
  ];
  const fringe = [
    "M8 18Q7 1 20 3Q34 2 32 18L21 10L15 14Z",
    "M9 17Q6 3 19 4Q31 2 31 17L28 11H12Z",
    "M8 25Q2 1 20 3Q36 1 32 26L27 14L19 10L9 17Z",
  ][index % 3];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
 <rect width="40" height="40" rx="9" fill="hsl(${index * 53 + 190},35%,28%)"/>
 <path fill="#dae4ec" d="M2 40Q4 28 20 28Q36 28 38 40"/>
 <rect x="16" y="25" width="8" height="9" rx="3" fill="${skin}"/>
 <ellipse cx="20" cy="18" rx="11" ry="13" fill="${skin}"/>
 <path fill="${hair}" d="${fringe}"/>
 <path stroke="#242033" stroke-width="2" stroke-linecap="round" d="M15 18v1M25 18v1"/>
 <path stroke="#653532" fill="none" stroke-linecap="round" d="M17 24q3 3 6 0"/>
 </svg>`;
  const image = document.createElement("img");
  image.width = image.height = 40;
  image.alt = "";
  image.src = "data:image/svg+xml," + encodeURIComponent(svg);
  return image;
}

export function createCrewManifest(
  campaign: CrewChoices,
  refuse: (message: string | undefined) => void,
) {
  const element = document.createElement("section");
  element.className = "launch-manifest__group";
  const title = document.createElement("h3");
  const guidance = document.createElement("p");
  guidance.className = "launch-manifest__intro";
  const payroll = document.createElement("p");
  const arrears = document.createElement("p");
  arrears.className = "launch-manifest__intro";
  const destination = document.createElement("select");
  destination.className = "panel-button";
  destination.setAttribute("aria-label", "Destination vault");
  const people = document.createElement("div");
  const returns = document.createElement("section");
  const rescue = document.createElement("section");
  const instructions = document.createElement("p");
  const countdown = document.createElement("p");
  const moves = document.createElement("div");
  const evacuate = document.createElement("button");
  evacuate.className = "screen__button";
  evacuate.addEventListener("click", () => {
    const result = campaign.sendLander(true);
    refuse(result.ok ? undefined : result.message);
  });
  rescue.append(instructions, countdown, moves, evacuate);
  let rescueKey = "";
  const heading = document.createElement("h3");
  const status = document.createElement("p");
  const forecast = document.createElement("p");
  const residents = document.createElement("div");
  returns.append(heading, status, forecast, residents);
  let lastResidents = "";
  const demand = document.createElement("p");
  const comparison = createCrewForecast(campaign, refuse);
  destination.addEventListener("change", comparison.clear);
  function button(
    label: string,
    choose: (accept?: boolean) => ReturnType<Campaign["bookCrew"]>,
  ) {
    const control = document.createElement("button");
    control.className = "screen__button";
    control.textContent = label;
    control.addEventListener("click", () => {
      comparison.clear();
      const result = choose();
      if (!result.ok && "reason" in result && result.reason === "crew-risk") {
        comparison.pending(result.message, () => {
          const next = choose(true);
          refuse(next.ok ? undefined : next.message);
        });
      }
      refuse(result.ok ? undefined : result.message);
    });
    return control;
  }
  const team = button("Suggest four with food", (accept) =>
    campaign.suggestCrew(destination.value, accept),
  );
  element.append(
    title,
    guidance,
    payroll,
    arrears,
    destination,
    rescue,
    team,
    comparison.element,
    people,
    returns,
    demand,
  );
  let lastVaults = "";
  let lastPeople = "";
  function update(snapshot: Snapshot) {
    const {
      crew,
      launchManifest: { locked },
    } = snapshot;
    element.hidden =
      !snapshot.food.available &&
      !crew.stranded.length &&
      !crew.casualties.length;
    if (element.hidden) return;
    comparison.update(snapshot);
    const vaults = snapshot.structures.filter((s) => s.vault);
    const key = vaults.map((s) => s.id).join(",");
    if (key !== lastVaults) {
      lastVaults = key;
      const previous = destination.value;
      destination.replaceChildren(
        ...vaults.map(
          (s, i) =>
            new Option(
              `Vault ${i + 1} · ${s.position.x}, ${s.position.y} m`,
              s.id,
            ),
        ),
      );
      if (vaults.some((s) => s.id === previous)) destination.value = previous;
    }
    const count = crew.residents.length;
    setText(
      title,
      `Crew · ${crew.bookings.length} of ${rules.seats} seats · ${crewCount(crew)}`,
    );
    const pay = crew.payroll;
    const paused = pay.arrearsMillionDollars > 0;
    setText(payroll, describePay(snapshot));
    payroll.hidden = !payroll.textContent;
    arrears.hidden = !paused;
    if (!paused) setText(arrears, "");
    else {
      const grace = pay.graceMinutes
        ? "Grace ends " +
          formatMoment(snapshot.clock.elapsedMinutes + pay.graceMinutes) +
          "."
        : `Wellbeing target reduced by ${rules.wellbeing.arrearsPenalty}.`;
      setText(
        arrears,
        formatMillionDollars(pay.arrearsMillionDollars) +
          " in arrears · Hiring paused. " +
          grace +
          " Sell Exports, earn research income or reduce the manifest. Life support continues.",
      );
    }
    const action = locked
      ? "Paid and locked until landing."
      : !vaults.length
        ? "Commission a Crew vault first."
        : paused
          ? "Existing bookings stand."
          : crew.bookings.length === 0
            ? `Connect the vault to power and book one specialist or the first four with ${rules.starterDays} days of food.`
            : snapshot.lander.state === "landed-free"
              ? "Check food under Supplies, then close and Send the Lander."
              : snapshot.lander.state === "landed-occupied"
                ? "Move the Mission Director into a Habitat before sending the Lander."
                : "Edit bookings until the Lander leaves Earth.";
    setText(
      guidance,
      `${action} Each recruit costs $${rules.recruitmentMillionDollars}M and takes ${rules.inboundKilograms} kg. Pay is $${rules.payMillionDollarsPerLunation}M per resident per full Lunation.`,
    );
    const failed = new Set(
      vaults
        .filter(
          (s) =>
            s.vault?.occupiedBerths && (!s.powered || s.conditionPercent <= 0),
        )
        .map((s) => s.id),
    );
    team.disabled = paused || locked || !vaults.length;
    destination.disabled = (locked && !failed.size) || !vaults.length;
    const next = JSON.stringify([
      crew.candidates,
      crew.bookings,
      locked,
      paused,
      key,
    ]);
    if (next !== lastPeople) {
      lastPeople = next;
      people.replaceChildren();
      for (const p of [...crew.bookings, ...crew.candidates]) {
        const row = document.createElement("div");
        row.className = "crew-passenger";
        const text = document.createElement("span");
        const booked = crew.bookings.find((b) => b.id === p.id);
        text.textContent =
          `${p.name} · ${[p.specialism, ...(p.qualifications ?? [])].join(", ")} · ${p.experienceDays} completed shifts${p.work ? ` · ${p.work.productiveMinutes} productive min` : ""}` +
          (p.specialism === "engineer" || p.specialism === "technician"
            ? ` · Injury risk ${100 * catalogue.crew.care.injuryChancePerHour}% per working hour`
            : "") +
          (medicalRemoval(p)
            ? " · Retired after radiation exposure. Choose another specialist."
            : "") +
          (booked?.visitor ? " · Visiting researcher" : "") +
          (booked
            ? ` · Vault ${vaults.findIndex((s) => s.id === booked.vaultId) + 1}, berth ${booked.berth}`
            : "");
        const choose = button(booked ? "Remove" : "Book", (accept) =>
          booked
            ? campaign.cancelCrew(p.id)
            : campaign.bookCrew(p.id, destination.value, accept),
        );
        choose.setAttribute(
          "aria-label",
          (booked ? "Remove " : "Book ") + p.name,
        );
        choose.disabled = (paused && !booked) || locked || medicalRemoval(p);
        row.append(portrait(p.portrait), text, choose);
        people.append(row);
      }
    }
    const reserved = crew.stranded.filter((p) => p.reserved).length;
    const seats = crew.returnIds.length + reserved + crew.returning.length;
    const landed = snapshot.lander.state === "landed-free";
    rescue.hidden = !crew.stranded.length;
    if (!rescue.hidden) {
      const left = crew.stranded.length - reserved;
      const fuel = snapshot.exports.propellantToBurnKilograms;
      const plan = landed
        ? `${reserved} can return first, burning ${formatKilogramAmount(fuel)} kg propellant. ${left ? "Make more propellant or confirm partial evacuation. Passengers left at the landing site keep only their remaining supplies." : "Close and Send the Lander to return everyone."}`
        : "The Lander is away.";
      setText(
        instructions,
        `Stranded passengers · Repair the vault with spare Components or restore power. Choose a working vault above and relocate before supplies run out or passengers die. ${plan}`,
      );
      setText(
        countdown,
        crew.stranded
          .map(
            (p) =>
              `${p.name} · ${p.reserved ? "return seat reserved" : landed ? "cannot fly yet" : "waiting at landing site"} · transit supplies ${p.remainingMinutes} min · deadline ${formatMoment(p.deadlineMinute)}`,
          )
          .join(" / "),
      );
      evacuate.hidden = !landed || !left || !reserved;
      setText(
        evacuate,
        `Confirm partial evacuation · send ${reserved}, leave ${left} at landing site`,
      );
      const ids = crew.stranded.map((p) => p.id).join(",");
      if (ids !== rescueKey) {
        rescueKey = ids;
        moves.replaceChildren(
          ...crew.stranded.map((p) =>
            button("Relocate " + p.name, () =>
              campaign.relocateCrew(p.id, destination.value),
            ),
          ),
        );
      }
    }
    returns.hidden = !seats && !count && !crew.casualties.length;
    setText(
      heading,
      `Return to Earth · ${seats} of ${rules.seats} seats · ${seats * rules.returnKilograms} kg`,
    );
    const actionReturn = landed
      ? `Each seat takes ${rules.returnKilograms} kg. At take-off, jobs and berths open up and local demand stops for those leaving. ${seats ? "Close and Send the Lander when ready." : "Choose who leaves."}`
      : "Wait for landing to change returns.";
    setText(
      status,
      [
        actionReturn,
        visitStatus(snapshot),
        ...crew.returning.map(
          (p) =>
            p.name +
            (medicalRemoval(p)
              ? " · retired"
              : " · can be booked again at Earth"),
        ),
        ...crew.casualties.map(
          (p) =>
            p.name +
            " died at minute " +
            String(p.atMinute) +
            " from " +
            p.cause +
            ". Review staffing.",
        ),
      ].join(" / "),
    );
    setText(forecast, describeReturn(snapshot));
    const workplace = (id: string) =>
      crew.jobs.find((job) => job.workers.includes(id))?.id;
    const listKey = JSON.stringify([
      crew.residents.map((p) => [
        p.id,
        p.vaultId,
        failed.has(p.vaultId),
        p.berth,
        p.reservation,
        medicalRemoval(p),
        medicalRemoval(p) ? p.radiation.lastSafeReturnAtMinute : undefined,
        workplace(p.id),
      ]),
      key,
      crew.returnIds,
      landed,
    ]);
    if (listKey !== lastResidents) {
      lastResidents = listKey;
      residents.replaceChildren();
      for (const p of crew.residents) {
        const row = document.createElement("div");
        row.className = "crew-passenger";
        const text = document.createElement("span");
        const selected = crew.returnIds.includes(p.id);
        text.textContent = `${p.name} · ${[p.specialism, ...(p.qualifications ?? [])].join(", ")} · Vault ${vaults.findIndex((s) => s.id === p.vaultId) + 1}, berth ${p.berth}${selected ? " · leaving" : ""}`;
        if (medicalRemoval(p))
          text.textContent +=
            " · Off duty. Send by " +
            formatMoment(p.radiation.lastSafeReturnAtMinute) +
            ".";
        const siteId = workplace(p.id) ?? p.reservation;
        const site = siteId && snapshot.structures.find((s) => s.id === siteId);
        if (site)
          text.textContent += ` · releases ${structureLabel(site.structureTypeId)} at ${site.position.x}, ${site.position.y} m`;
        const label = selected ? "Keep" : "Return";
        const choose = button(label, () =>
          campaign.setCrewReturn(p.id, !selected),
        );
        choose.setAttribute("aria-label", label + " " + p.name);
        choose.disabled = !landed;
        row.append(portrait(p.portrait), text, choose);
        if (failed.has(p.vaultId)) {
          text.textContent +=
            " · Vault failed. Choose a powered Destination vault above.";
          row.append(
            button("Relocate " + p.name, () =>
              campaign.relocateCrew(p.id, destination.value),
            ),
          );
        }
        residents.append(row);
      }
    }
    const draw = vaults.reduce(
      (sum, s) => sum + vaultDrawKilowatts(s.vault?.occupiedBerths ?? 0),
      0,
    );
    const total = count + crew.bookings.length - crew.returnIds.length;
    const kg = (amount: number) => Number((total * amount).toFixed(2));
    setText(
      demand,
      `Occupied vaults draw ${draw} kW. Each person needs ${rules.oxygen} kg oxygen, ${rules.water} kg water and ${catalogue.food.perResidentDayKilograms} kg food per Earth Day. After landing, allow ${kg(rules.oxygen)} kg oxygen, ${kg(rules.water)} kg water and ${kg(catalogue.food.perResidentDayKilograms)} kg food daily.`,
    );
  }
  return { element, update, comparison };
}
