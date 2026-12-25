import { expect, test } from "@playwright/test";

import { carOnContract, choose, PERSONAS, signInExpectingSuccess } from "./helpers";

/** Cheques waiting for their date (client, 2026-12-26), through the screens. */

const stamp = () => `${Date.now()}`.slice(-8);
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

test.describe("cheques", () => {
  test("a series of rent cheques waits its turn, and one can be cancelled", async ({ page }) => {
    const first = `1${stamp()}`;
    const what = `Yard rent ${first}`;
    await signInExpectingSuccess(page, PERSONAS.finance);
    await page.goto("/expenses");

    await page.getByRole("combobox", { name: "Kind", exact: true }).selectOption("OFFICE_RENT");
    await page.getByRole("combobox", { name: "Charged to", exact: true }).selectOption("COMPANY");
    await page.getByRole("combobox", { name: "Paid by", exact: true }).selectOption("CHEQUE");
    await page.getByRole("textbox", { name: "Amount of each cheque (AED)" }).fill("5,000");
    await page.getByRole("textbox", { name: "Paid to" }).fill("Al Quoz Yards");
    await page.getByRole("textbox", { name: "Cheque number" }).fill(first);
    await page.getByRole("textbox", { name: "Bank" }).fill("Emirates NBD");
    await page.getByLabel("Cheque date").fill(inDays(10));
    await page.getByLabel("How many cheques").fill("3");
    await page.getByLabel("What it was for").fill(what);
    await page.getByRole("button", { name: "Record expense" }).click();
    await expect(page.getByText("3 cheques saved.")).toBeVisible();

    // Not a cost yet, so not among the expenses.
    await expect(page.getByRole("row", { name: what })).toHaveCount(0);

    await page.getByRole("link", { name: "Cheques", exact: true }).click();
    const toPay = page.getByRole("region", { name: "Cheques to pay" });
    await expect(toPay.getByRole("row", { name: what })).toHaveCount(3);
    // Written for the total, VAT on top.
    await expect(toPay.getByRole("row", { name: first })).toHaveCount(3);
    await expect(toPay.getByRole("row", { name: what }).first()).toContainText("5,250.00");

    // Before its date the bank can have done nothing with it, so only cancelling is offered.
    await toPay.getByRole("button", { name: `Update cheque ${first}` }).click();
    await expect(toPay.getByRole("combobox", { name: "What happened" }).getByRole("option")).toHaveText(["Cancelled"]);
    await toPay.getByRole("button", { name: "Save" }).click();
    await expect(toPay.getByRole("button", { name: `Update cheque ${first}` })).toHaveCount(0);
    await toPay.getByText(/settled cheque/).click();
    await expect(toPay.getByRole("row", { name: `${first} · Emirates NBD` })).toContainText("Cancelled");
  });

  test("a customer's cheque counts as paid once it clears", async ({ page }) => {
    const number = `2${stamp()}`;
    await signInExpectingSuccess(page, PERSONAS.management);
    const { name } = await carOnContract(page);
    await page.goto("/cheques");
    await choose(page, "Contract", name);
    await page.getByRole("textbox", { name: "Cheque number" }).fill(number);
    await page.getByRole("textbox", { name: "Bank" }).fill("ADCB");
    await page.getByRole("textbox", { name: "Amount of each cheque (AED)" }).fill("100");
    await page.getByRole("button", { name: "Save cheques" }).click();
    await expect(page.getByText("Cheque saved.")).toBeVisible();

    const toBank = page.getByRole("region", { name: "Cheques to bank" });
    await expect(toBank.getByRole("row", { name: number })).toContainText("Today");
    await toBank.getByRole("button", { name: `Update cheque ${number}` }).click();
    await toBank.getByRole("combobox", { name: "What happened" }).selectOption("CLEARED");
    await toBank.getByRole("button", { name: "Save" }).click();
    await expect(toBank.getByRole("button", { name: `Update cheque ${number}` })).toHaveCount(0);

    await toBank.getByText(/settled cheque/).click();
    await toBank.getByRole("row", { name: number }).getByRole("link").click();
    await expect(page.getByRole("row", { name: number })).toContainText("Cheque");
  });

  test("operations see our cheques but not customers', and sales see neither", async ({ page }) => {
    await signInExpectingSuccess(page, PERSONAS.operations);
    await page.goto("/cheques");
    await expect(page.getByRole("region", { name: "Cheques to pay" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Cheques to bank" })).toHaveCount(0);

    await page.context().clearCookies();
    await signInExpectingSuccess(page, PERSONAS.sales);
    await expect(page.getByRole("link", { name: "Cheques", exact: true })).toHaveCount(0);
    await page.goto("/cheques");
    await expect(page.getByText("Not permitted")).toBeVisible();
  });
});
