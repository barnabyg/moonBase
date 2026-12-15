import { catalogue } from "../catalogue";
import {
  type Campaign,
  type Snapshot,
  vaultDrawKilowatts,
} from "../simulation";
import { setText } from "./dom";

export type CrewChoices = Pick<
  Campaign,
  "bookCrew" | "cancelCrew" | "suggestCrew"
>;
const rules = catalogue.crew;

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
  const destination = document.createElement("select");
  destination.className = "panel-button";
  destination.setAttribute("aria-label", "Destination vault");
  const people = document.createElement("div");
  const residents = document.createElement("p");
  const demand = document.createElement("p");
  function button(
    label: string,
    choose: () => ReturnType<Campaign["bookCrew"]>,
  ) {
    const control = document.createElement("button");
    control.className = "screen__button";
    control.textContent = label;
    control.addEventListener("click", () => {
      const result = choose();
      refuse(result.ok ? undefined : result.message);
    });
    return control;
  }
  const team = button("Suggest four with food", () =>
    campaign.suggestCrew(destination.value),
  );
  element.append(title, guidance, destination, team, people, residents, demand);
  let lastVaults = "";
  let lastPeople = "";
  function update(snapshot: Snapshot) {
    const {
      crew,
      launchManifest: { locked },
    } = snapshot;
    element.hidden = !snapshot.food.available;
    if (element.hidden) return;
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
      `Crew · ${crew.bookings.length} of ${rules.seats} seats · ${count} ${count === 1 ? "resident" : "residents"}`,
    );
    const action = locked
      ? "Paid and locked until landing."
      : !vaults.length
        ? "Commission a Crew vault first."
        : crew.bookings.length === 0
          ? `Connect the vault to power and book one specialist or the first four with ${rules.starterDays} days of food.`
          : snapshot.lander.state === "landed-free"
            ? "Check food under Supplies, then close and Send the Lander."
            : snapshot.lander.state === "landed-occupied"
              ? "Move the Mission Director into a Habitat before sending the Lander."
              : "Edit bookings until the Lander leaves Earth.";
    setText(
      guidance,
      `${action} Each recruit costs $${rules.recruitmentMillionDollars}M and takes ${rules.inboundKilograms} kg. Pay rate $${rules.payMillionDollarsPerLunation}M per Lunation.`,
    );
    team.disabled = destination.disabled = locked || !vaults.length;
    const next = JSON.stringify([crew.candidates, crew.bookings, locked, key]);
    if (next !== lastPeople) {
      lastPeople = next;
      people.replaceChildren();
      for (const p of [...crew.bookings, ...crew.candidates]) {
        const row = document.createElement("div");
        row.className = "crew-passenger";
        const text = document.createElement("span");
        const booked = crew.bookings.find((b) => b.id === p.id);
        text.textContent =
          `${p.name} · ${p.specialism} · ${p.experienceDays} days worked` +
          (booked
            ? ` · Vault ${vaults.findIndex((s) => s.id === booked.vaultId) + 1}, berth ${booked.berth}`
            : "");
        const choose = button(booked ? "Remove" : "Book", () =>
          booked
            ? campaign.cancelCrew(p.id)
            : campaign.bookCrew(p.id, destination.value),
        );
        choose.setAttribute(
          "aria-label",
          (booked ? "Remove " : "Book ") + p.name,
        );
        choose.disabled = locked;
        row.append(portrait(p.portrait), text, choose);
        people.append(row);
      }
    }
    setText(
      residents,
      [
        ...crew.residents.map(
          (p) =>
            `${p.name} · Vault ${vaults.findIndex((s) => s.id === p.vaultId) + 1}, berth ${p.berth}`,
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
        ...crew.stranded.map((p) => p.name + " · aboard, restore vault power"),
      ].join(" / "),
    );
    const draw = vaults.reduce(
      (sum, s) => sum + vaultDrawKilowatts(s.vault?.occupiedBerths ?? 0),
      0,
    );
    const total = count + crew.bookings.length;
    const kg = (amount: number) => Number((total * amount).toFixed(2));
    setText(
      demand,
      `Occupied vaults draw ${draw} kW. Each person needs ${rules.oxygen} kg oxygen, ${rules.water} kg water and ${catalogue.food.perResidentDayKilograms} kg food per Earth Day. After landing, allow ${kg(rules.oxygen)} kg oxygen, ${kg(rules.water)} kg water and ${kg(catalogue.food.perResidentDayKilograms)} kg food daily.`,
    );
  }
  return { element, update };
}
