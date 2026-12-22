import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// plist 3.1.0 only parses XML. It has no parseBinary implementation affected
// by this advisory. Recheck at expiry or when Electron packaging changes.
const advisory = "https://github.com/advisories/GHSA-rwwr-mcmf-whxp";
const reviewDate = Date.UTC(2027, 0, 22);

export function permitsPlistException(report, packages, now = Date.now()) {
  if (now >= reviewDate || report?.auditReportVersion !== 2 || report.error)
    return false;
  const findings = Object.entries(report.vulnerabilities ?? {});
  const dependants = new Map();
  const covered = new Set();
  for (const [name, finding] of findings) {
    if (
      finding.severity !== "high" ||
      !Array.isArray(finding.nodes) ||
      !finding.nodes.length ||
      !finding.nodes.every(
        (node) =>
          packages[node]?.dev === true &&
          (name !== "plist" ||
            (node === "node_modules/plist" &&
              packages[node].version === "3.1.0")),
      ) ||
      !Array.isArray(finding.via) ||
      !finding.via.length
    )
      return false;

    for (const cause of finding.via) {
      if (typeof cause === "string") {
        if (!Object.hasOwn(report.vulnerabilities, cause)) return false;
        const users = dependants.get(cause) ?? [];
        users.push(name);
        dependants.set(cause, users);
      } else if (
        name === "plist" &&
        cause?.url === advisory &&
        cause.severity === "high"
      ) {
        covered.add(name);
      } else return false;
    }
  }
  // Walk outward from the advisory. Electron packaging tools depend on each
  // other, so a cycle is covered only if it connects to the reviewed cause.
  for (const name of covered) {
    for (const user of dependants.get(name) ?? []) covered.add(user);
  }
  return covered.size > 0 && covered.size === findings.length;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const result = spawnSync(
    process.execPath,
    [process.env.npm_execpath, "audit", "--audit-level=low", "--json"],
    {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
    if (
      result.status === 1 &&
      permitsPlistException(JSON.parse(result.stdout), lock.packages)
    ) {
      console.log(
        "Applied development-only plist exception GHSA-rwwr-mcmf-whxp (expires 2027-01-22 UTC).",
      );
    } else {
      process.stderr.write(result.stdout);
      process.exitCode = result.status ?? 1;
    }
  }
}
