import { expect, it } from "vitest";

import { COUNTRY_CODES, countryOptions, isCountryCode } from "./countries";

it("lists every country once, the UAE first, with a name", () => {
  expect(new Set(COUNTRY_CODES).size).toBe(249);
  for (const locale of ["en-GB", "ar-AE"]) {
    const options = countryOptions(locale);
    expect(options).toHaveLength(249);
    expect(options[0]!.code).toBe("AE");
    expect(options.every((option) => option.name !== option.code)).toBe(true);
  }
});

it("knows a code from anything else", () => {
  expect(isCountryCode("AE")).toBe(true);
  expect(isCountryCode("ae")).toBe(false);
  expect(isCountryCode("")).toBe(false);
});
