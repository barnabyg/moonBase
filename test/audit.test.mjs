import { expect, test } from "vitest";
import { permitsPlistException } from "../scripts/audit.mjs";

const cause = {
  severity: "high",
  url: "https://github.com/advisories/GHSA-rwwr-mcmf-whxp",
};
const finding = (name, via) => ({
  severity: "high",
  nodes: ["node_modules/" + name],
  via,
});
const packages = Object.fromEntries(
  ["plist", "builder", "packager"].map((name) => [
    "node_modules/" + name,
    { dev: true, version: "3.1.0" },
  ]),
);
const findings = {
  plist: finding("plist", [cause]),
  builder: finding("builder", ["packager", "plist"]),
  packager: finding("packager", ["builder"]),
};
const report = { auditReportVersion: 2, vulnerabilities: findings };
const now = Date.UTC(2026, 11, 22);

test("accepts development-only dependants, including connected packaging cycles, until review", () => {
  expect(permitsPlistException(report, packages, now)).toBe(true);
  expect(permitsPlistException(report, packages, Date.UTC(2027, 0, 22))).toBe(
    false,
  );
  for (const entry of [
    { dev: false, version: "3.1.0" },
    { dev: true, version: "3.1.1" },
  ]) {
    expect(
      permitsPlistException(
        report,
        { ...packages, "node_modules/plist": entry },
        now,
      ),
    ).toBe(false);
  }
});

test("rejects unrelated advisories, unresolved causes, disconnected cycles and registry errors", () => {
  const unrelated = finding("plist", [
    { ...cause, url: "https://github.com/advisories/another" },
  ]);
  expect(
    permitsPlistException(
      { ...report, vulnerabilities: { ...findings, plist: unrelated } },
      packages,
      now,
    ),
  ).toBe(false);
  for (const builder of [
    finding("builder", [cause]),
    finding("builder", ["missing"]),
    finding("builder", ["packager"]),
    { ...findings.builder, severity: "low" },
  ]) {
    expect(
      permitsPlistException(
        { ...report, vulnerabilities: { ...findings, builder } },
        packages,
        now,
      ),
    ).toBe(false);
  }
  expect(permitsPlistException({ ...report, error: {} }, packages, now)).toBe(
    false,
  );
});
