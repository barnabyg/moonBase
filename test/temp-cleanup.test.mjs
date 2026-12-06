import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import temp from "temp";
import { expect, test } from "vitest";

test("only temp relies on the limited rimraf adapter", () => {
  const { packages } = JSON.parse(readFileSync("package-lock.json", "utf8"));
  expect(
    Object.keys(packages).filter((key) => packages[key].dependencies?.rimraf),
  ).toEqual(["node_modules/temp"]);
});

test("temp removes literal directory trees through both cleanup APIs", async () => {
  temp.track();
  try {
    for (const sync of [true, false]) {
      const dir = temp.mkdirSync("moon[359]");
      writeFileSync(join(dir, "file"), "test");
      if (sync) temp.cleanupSync();
      else await promisify(temp.cleanup)();
      expect(existsSync(dir)).toBe(false);
    }
  } finally {
    temp.cleanupSync();
    temp.track(false);
  }
});
