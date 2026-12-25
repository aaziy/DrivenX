import { describe, expect, it } from "vitest";

import { chequeSeries, MAX_CHEQUES_IN_SERIES } from "./cheques";

const series = (overrides = {}) =>
  chequeSeries({ firstNumber: "000098", firstDate: "2027-01-31", count: 3, everyMonths: 1, ...overrides });

describe("a series of cheques", () => {
  it("runs the numbers on, keeping the leading zeros", () => {
    expect(series()).toMatchObject([
      { chequeNumber: "000098" },
      { chequeNumber: "000099" },
      { chequeNumber: "000100" },
    ]);
  });

  it("counts every date from the first, so a short month does not shift the rest", () => {
    expect(series()).toMatchObject([
      { chequeDate: "2027-01-31" },
      { chequeDate: "2027-02-28" },
      { chequeDate: "2027-03-31" },
    ]);
  });

  it("spaces them by the months asked for", () => {
    expect(series({ everyMonths: 3 })).toMatchObject([
      { chequeDate: "2027-01-31" },
      { chequeDate: "2027-04-30" },
      { chequeDate: "2027-07-31" },
    ]);
  });

  it("takes any reference for one cheque, but needs a number to count from", () => {
    expect(series({ firstNumber: "A-17", count: 1 })).toEqual([
      { chequeNumber: "A-17", chequeDate: "2027-01-31" },
    ]);
    expect(series({ firstNumber: "A-17" })).toBe("numberNotNumeric");
  });

  it("refuses a count or spacing that makes no sense", () => {
    for (const count of [0, -1, 1.5, Number.NaN, MAX_CHEQUES_IN_SERIES + 1]) {
      expect(series({ count })).toBe("invalidCount");
    }
    expect(series({ everyMonths: 0 })).toBe("invalidCount");
  });
});
