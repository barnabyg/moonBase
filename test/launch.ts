import type { ManifestLine } from "../src/simulation";
import type { Scenario } from "./scenario";

export function setManifest(
  game: Scenario,
  manifest: readonly ManifestLine[],
): void {
  const result = game.campaign.setLaunchManifest(manifest);
  if (!result.ok) throw new Error(result.message);
}

export function send(game: Scenario): void {
  const result = game.campaign.sendLander();
  if (!result.ok) throw new Error(result.message);
}
