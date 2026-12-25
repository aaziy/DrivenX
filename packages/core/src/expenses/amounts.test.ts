import { describe, expect, it } from "vitest";

import { expenseAmounts } from "./amounts";

describe("an amount with VAT inside or on top", () => {
  it("adds VAT to an amount that leaves it out", () => {
    expect(expenseAmounts(20_000n, 500, false)).toEqual({ netFils: 20_000n, vatFils: 1_000n, grossFils: 21_000n });
  });

  it("takes VAT out of an amount that includes it", () => {
    expect(expenseAmounts(21_000n, 500, true)).toEqual({ netFils: 20_000n, vatFils: 1_000n, grossFils: 21_000n });
  });

  it("never changes what was actually paid, whatever the rounding", () => {
    for (let paid = 0n; paid < 2_000n; paid += 1n) {
      const split = expenseAmounts(paid, 500, true);
      expect(split.grossFils).toBe(paid);
      expect(split.netFils + split.vatFils).toBe(paid);
      expect(split.vatFils >= 0n).toBe(true);
    }
  });

  it("is the same either way when there is no VAT", () => {
    expect(expenseAmounts(500n, 0, true)).toEqual(expenseAmounts(500n, 0, false));
  });
});
