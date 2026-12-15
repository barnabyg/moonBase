import { catalogue } from "../catalogue";
import { medicalRemoval, type Campaign, type Snapshot } from "../simulation";
import { setText } from "./dom";
import { formatMoment, formatMillionDollars } from "./format";
import { structureLabel } from "./labels";

const {
  visit,
  shiftMinutes,
  seats,
  inboundKilograms,
  returnKilograms,
  recruitmentMillionDollars,
} = catalogue.crew;

export function visitStatus(s: Snapshot) {
  const {
    crew,
    clock: { elapsedMinutes: now },
  } = s;
  const guest = crew.residents.find((p) => p.visitor);
  if (guest?.visitDeadline === undefined) return "";
  const deadline = guest.visitDeadline;
  const worked = guest.work?.productiveMinutes ?? 0;
  const job = crew.jobs.find((j) => j.workers.includes(guest.id));
  const site = s.structures.find(
    (b) => b.id === (job?.id ?? guest.reservation),
  );
  const selected = crew.returnIds.includes(guest.id);
  const seat = selected
    ? "Return seat reserved."
    : s.lander.legEndsAtMinute !== undefined
      ? "Lander away. Check the return seat on landing."
      : "No return seat. Choose Return in Launch manifest. Reduce Exports or make propellant if needed.";
  const work =
    worked >= shiftMinutes
      ? "Shift complete."
      : `${worked} / ${shiftMinutes} min. ${job ? "Working." : guest.availability !== "available" ? guest.availability + "." : "Reserve this scientist in Crew jobs and run a staffed project."}`;
  const timing =
    now >= deadline
      ? "Overdue. No payment. Keep supplying the visitor and send them home."
      : `Take off by ${formatMoment(deadline)}. ${worked < shiftMinutes ? "Leaving now forfeits payment." : selected ? "Send the Lander." : ""}`;
  const health = medicalRemoval(guest)
    ? `Off duty. Return for medical reasons by ${formatMoment(guest.radiation.lastSafeReturnAtMinute)}.`
    : guest.treatment
      ? "Treatment interrupts work. Check medical care."
      : "";
  const loss = site
    ? `Departure releases ${structureLabel(site.structureTypeId)} at ${site.position.x}, ${site.position.y} m. Assign a replacement.`
    : "";
  return [
    guest.name + " · visiting scientist.",
    seat,
    health,
    work,
    timing,
    loss,
  ]
    .filter(Boolean)
    .join(" ");
}

export function createVisit(
  campaign: Pick<Campaign, "previewVisitor" | "hostVisitor">,
  refuse: (message: string | undefined) => void,
) {
  const card = document.createElement("article");
  card.className = "screen__card";
  card.setAttribute("aria-label", "Visiting researcher");
  const heading = document.createElement("h3");
  heading.className = "task-card__name";
  heading.textContent = `Visiting researcher · ${formatMillionDollars(visit.grantMillionDollars)}`;
  const terms = document.createElement("p");
  terms.className = "research-tasks__now-detail";
  terms.textContent = `${visit.sponsor} pays at take-off after ${shiftMinutes} min of research within ${visit.days} Earth Days of moving in. Pay the shared Launch fee plus ${formatMillionDollars(recruitmentMillionDollars)} passage. Provide normal supplies. No wages or resident credit.`;
  const status = document.createElement("p");
  const destination = document.createElement("select");
  destination.setAttribute("aria-label", "Visitor destination");
  const accept = document.createElement("button");
  accept.type = "button";
  accept.className = "screen__button";
  accept.textContent = "Host visitor";
  accept.addEventListener("click", () => {
    const result = campaign.hostVisitor(destination.value);
    refuse(result.ok ? undefined : result.message);
  });
  card.append(heading, terms, status, destination, accept);
  let key = "";
  return {
    card,
    update(s: Snapshot) {
      const { crew } = s;
      const vaults = s.structures.filter((b) => b.vault);
      const next = vaults.map((b) => b.id).join(",");
      if (key !== next) {
        key = next;
        destination.replaceChildren(
          ...vaults.map(
            (b, i) =>
              new Option(
                `Vault ${i + 1} · ${b.position.x}, ${b.position.y} m`,
                b.id,
              ),
          ),
        );
      }
      const booked = crew.bookings.find((p) => p.visitor);
      const stranded = crew.stranded.find((p) => p.visitor);
      const returning = crew.returning.find((p) => p.visitor);
      const current = visitStatus(s);
      const active = !!(booked || stranded || returning || current);
      accept.hidden = destination.hidden = active || !vaults.length;
      if (active) {
        const message = booked
          ? `Booked · ${booked.name} · Vault ${vaults.findIndex((b) => b.id === booked.vaultId) + 1}, berth ${booked.berth}. ${s.lander.legEndsAtMinute === undefined ? "Review supplies in Launch manifest and send the Lander." : "Wait for landing."} Return seat held for the next flight after landing, subject to rescues.`
          : stranded
            ? `${stranded.name} is stranded. Relocate or return in Launch manifest within ${stranded.remainingMinutes} min.`
            : returning
              ? returning.name + " is returning to Earth."
              : current;
        setText(status, message);
        return;
      }
      const plan = campaign.previewVisitor(destination.value);
      accept.disabled = !plan.ok;
      setText(
        status,
        !plan.ok
          ? plan.message
          : `${plan.name} · scientist · berth ${plan.berth} · seat ${crew.bookings.length + 1} of ${seats} · ${inboundKilograms} kg · Launch total ${formatMillionDollars(plan.total)}. Send now for arrival ${formatMoment(plan.arrival)}. Take off by ${formatMoment(plan.deadline)}. One of ${seats} return seats reserved on landing. Rescues take priority. ${returnKilograms} kg leaves ${catalogue.lander.returnMassKilograms - returnKilograms} kg for Exports without extra propellant. ${crew.labs.length ? "" : "Build a staffed laboratory first."}`,
      );
    },
  };
}
