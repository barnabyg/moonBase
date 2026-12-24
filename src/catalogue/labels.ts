import { catalogue } from "./catalogue";

export function resourceLabel(resourceId: string): string {
  return (
    catalogue.bulkResources.find((resource) => resource.id === resourceId)
      ?.label ?? resourceId
  );
}

/**
 * Lowercases a name, except one, such as the Rover or a Workshop, that the
 * glossary always capitalises, and the surname Whipple within one.
 */
export function inSentence(label: string): string {
  if (label.includes("Whipple")) {
    return label
      .split("Whipple")
      .map((part) => part.toLowerCase())
      .join("Whipple");
  }
  return label === catalogue.rover.label ||
    label === "Workshop" ||
    label === "Greenhouse" ||
    label === "Buried Habitat" ||
    label === "Large-scale Crew Habitat" ||
    label === "Regolith" ||
    label === "Regolith bin" ||
    label === "Mission Director's viewing area"
    ? label
    : label.toLowerCase();
}
