import { describe, expect, it } from "vitest";

import { customerNames, hasArabic, splitFullName, toArabicName } from "./names";

describe("toArabicName", () => {
  it.each([
    ["Ahmed Al Mansoori", "أحمد المنصوري"],
    ["Fatima Al-Marri", "فاطمة المري"],
    ["Yousef AlHashimi", "يوسف الهاشمي"],
    ["MOHAMMED", "محمد"],
    ["Khalid Al Suwaidi", "خالد السويدي"],
    ["Hamad Al Dhaheri", "حمد الظاهري"],
    ["Rajesh Kumar", "راجش كومار"],
    ["Omar Khalil", "عمر خليل"],
    ["Daniel Okafor", "دانيال أوكافور"],
  ])("%s", (english, arabic) => {
    expect(toArabicName(english)).toBe(arabic);
  });

  it("keeps what is already Arabic", () => {
    expect(toArabicName("سارة Haddad")).toBe("سارة حداد");
  });

  it("writes something in Arabic for any Latin name", () => {
    for (const name of ["Xavier", "Eve", "Ian", "Zoë", "Björn", "O'Brien", "Ee", "Al", "Phuong"]) {
      const arabic = toArabicName(name);
      expect(hasArabic(arabic), name).toBe(true);
      expect(arabic, name).not.toMatch(/[A-Za-z]/);
    }
  });

  it("has nothing to say about an empty name", () => {
    expect(toArabicName("  ")).toBe("");
  });
});

describe("customerNames", () => {
  it("fills in only the Arabic that was not given", () => {
    expect(customerNames({ firstName: " Sara ", lastName: "Al  Marri", firstNameAr: "ساره" })).toEqual({
      firstName: "Sara",
      lastName: "Al Marri",
      fullName: "Sara Al Marri",
      firstNameAr: "ساره",
      lastNameAr: "المري",
      fullNameAr: "ساره المري",
    });
  });

  it("allows a single name, as a lead may have", () => {
    const names = customerNames(splitFullName("Hessa"));
    expect(names).toMatchObject({ fullName: "Hessa", lastName: null, fullNameAr: "حصة", lastNameAr: null });
  });
});

describe("splitFullName", () => {
  it("takes the first word as the first name", () => {
    expect(splitFullName(" Yousef  Al Hashimi ")).toEqual({ firstName: "Yousef", lastName: "Al Hashimi" });
  });
});
