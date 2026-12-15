import { describe, expect, it } from "vitest";
import { moneyColor } from "./formatMXN";

describe("moneyColor", () => {
  it("green for money made, red for money lost, neutral for zero", () => {
    expect(moneyColor(14433007)).toBe("success.main");
    expect(moneyColor(-12371629)).toBe("error.main");
    expect(moneyColor(0)).toBeUndefined();
    expect(moneyColor(Number.NaN)).toBeUndefined();
  });
});
