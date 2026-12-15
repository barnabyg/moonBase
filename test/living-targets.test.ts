import { it, expect } from "vitest";
import { checkExpansion } from "./living-trials";

it("checks the expansion deadline even if the last window passes", () => {
  expect(() => {
    checkExpansion(121 * 1440 + 1, undefined, undefined);
  }).toThrow(/121/);
  expect(() => {
    checkExpansion(121 * 1440, undefined, 0.2);
  }).not.toThrow();
});
it("rejects early imports and a single weak dawn", () => {
  expect(() => {
    checkExpansion(10 * 1440, 10 * 1440, undefined);
  }).toThrow(/import/);
  expect(() => {
    checkExpansion(25200, undefined, 0.1999);
  }).toThrow(/dawn/);
});
