import { describe, expect, it } from "vitest";

import { identityGaps, tidyEmiratesId, type IdentityDocument } from "./identity";

const TODAY = "2026-12-25";

const doc = (categoryKey: string, fields: Partial<IdentityDocument> = {}): IdentityDocument => ({
  categoryKey,
  documentNumber: "123",
  issueDate: "2024-01-01",
  expiryDate: "2028-01-01",
  issuingCountry: categoryKey === "driving_licence" ? "AE" : null,
  mimeType: "image/jpeg",
  hasBack: categoryKey !== "passport",
  ...fields,
});

describe("identityGaps", () => {
  it("asks for both when nothing is on file", () => {
    expect(identityGaps([], TODAY)).toEqual(["idMissing", "licenceMissing"]);
  });

  it.each(["emirates_id", "passport"])("accepts %s with a licence", (key) => {
    expect(identityGaps([doc(key), doc("driving_licence")], TODAY)).toEqual([]);
  });

  it("does not take a visa for an identity document", () => {
    expect(identityGaps([doc("visa"), doc("driving_licence")], TODAY)).toEqual(["idMissing"]);
  });

  it("is good on the day it expires and not the day after", () => {
    const licence = doc("driving_licence");
    expect(identityGaps([doc("passport", { expiryDate: TODAY }), licence], TODAY)).toEqual([]);
    expect(identityGaps([doc("passport", { expiryDate: "2026-12-24" }), licence], TODAY)).toEqual(["idExpired"]);
  });

  it("lets a valid passport stand in for an expired Emirates ID", () => {
    const documents = [doc("emirates_id", { expiryDate: "2025-01-01" }), doc("passport"), doc("driving_licence")];
    expect(identityGaps(documents, TODAY)).toEqual([]);
  });

  it("wants the back of a card, unless one PDF holds both sides", () => {
    const id = doc("emirates_id");
    expect(identityGaps([id, doc("driving_licence", { hasBack: false })], TODAY)).toEqual(["licenceIncomplete"]);
    expect(
      identityGaps([id, doc("driving_licence", { hasBack: false, mimeType: "application/pdf" })], TODAY),
    ).toEqual([]);
  });

  it.each([
    ["number", { documentNumber: null }],
    ["issue date", { issueDate: null }],
    ["expiry date", { expiryDate: null }],
    ["country", { issuingCountry: null }],
  ])("a licence without its %s is incomplete", (_what, fields) => {
    expect(identityGaps([doc("passport"), doc("driving_licence", fields)], TODAY)).toEqual(["licenceIncomplete"]);
  });
});

describe("tidyEmiratesId", () => {
  it("writes it the way the card does", () => {
    expect(tidyEmiratesId("784199012345671")).toBe("784-1990-1234567-1");
    expect(tidyEmiratesId("784 1990 1234567 1")).toBe("784-1990-1234567-1");
  });
  it("refuses what cannot be one", () => {
    for (const value of ["", "784-1990-123", "123199012345671", "784-1990-12345A7-1"]) {
      expect(tidyEmiratesId(value), value).toBeNull();
    }
  });
});
