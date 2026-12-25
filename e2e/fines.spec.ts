import { expect, test, type Page } from "@playwright/test";

import { carOnContract, PERSONAS, signInExpectingSuccess } from "./helpers";

/**
 * Traffic fines (P2-07, P2-08, SOW §13), through the screens.
 *
 * The rule the journey is here to prove is the one that decides whether the books are
 * right: nothing is posted for a fine until money actually moves, and recharging it
 * raises a real invoice on the customer's contract rather than a number on a screen.
 */

const card = (page: Page) =>
  page.locator(".card", { has: page.getByRole("heading", { name: "Traffic fines" }) });

const row = (page: Page, fineNumber: string) => card(page).locator("tbody tr", { hasText: fineNumber });

async function recordFine(page: Page, fineNumber: string) {
  const form = card(page);
  await form.getByLabel("Fine number").fill(fineNumber);
  await form.getByLabel("Authority").fill("Dubai Police");
  await form.getByRole("textbox", { name: "Amount (AED)" }).fill("600");
  await form.getByRole("button", { name: "Record fine" }).click();
  await expect(page.getByText("Fine recorded.")).toBeVisible();
}

test.describe("traffic fines", () => {
  test("a fine is paid, recharged, and appears on the customer's schedule", async ({ page }) => {
    await signInExpectingSuccess(page, PERSONAS.management);
    const { vehicleUrl, contractUrl, name } = await carOnContract(page);

    await page.goto(vehicleUrl);
    const fineNumber = `DXB-${Date.now()}`;
    await recordFine(page, fineNumber);

    // Recorded against the driver of the day, and owed by nobody yet.
    const fine = row(page, fineNumber);
    await expect(fine).toContainText("Open");
    await expect(fine).toContainText(name);

    // DrivenX pays the authority: now it is a cost.
    await fine.getByRole("button", { name: "DrivenX paid it" }).click();
    await expect(row(page, fineNumber)).toContainText("Paid by DrivenX");
    await expect(card(page)).toContainText("600.00 paid and not recovered");

    // And recharging it raises a real invoice. Asserted on the row rather than on a
    // message: recharging replaces the control that would have shown one.
    await row(page, fineNumber).getByRole("button", { name: "Recharge the customer" }).click();
    await expect(row(page, fineNumber)).toContainText("Recovered");
    await expect(row(page, fineNumber)).toContainText(/INV-\d{6}/);
    await expect(card(page)).not.toContainText("paid and not recovered");

    // The invoice is on the contract's schedule, at the fine's exact amount: a fine is
    // not a supply, so nothing is added on top of it.
    await page.goto(contractUrl);
    const schedule = page.locator(".card", { has: page.getByRole("heading", { name: "Payment schedule" }) });
    const recharge = schedule.locator("tbody tr", { hasText: "Traffic fine" });
    await expect(recharge).toContainText("600.00");
    await expect(recharge).not.toContainText("630.00");
  });

  test("a fine the customer settles themselves never becomes a cost", async ({ page }) => {
    await signInExpectingSuccess(page, PERSONAS.management);
    const { vehicleUrl } = await carOnContract(page);

    await page.goto(vehicleUrl);
    const fineNumber = `DXB-C-${Date.now()}`;
    await recordFine(page, fineNumber);

    await row(page, fineNumber).getByRole("button", { name: "Customer paid it" }).click();
    await expect(row(page, fineNumber)).toContainText("Paid by customer");
    // Nothing was ever out of pocket, so the card has no figure to show.
    await expect(card(page)).not.toContainText("paid and not recovered");
    // And it is finished: no further moves are offered.
    await expect(row(page, fineNumber).getByRole("button")).toHaveCount(0);
  });

  test("the same notice cannot be entered twice", async ({ page }) => {
    await signInExpectingSuccess(page, PERSONAS.management);
    const { vehicleUrl } = await carOnContract(page);

    await page.goto(vehicleUrl);
    const fineNumber = `DXB-D-${Date.now()}`;
    await recordFine(page, fineNumber);
    await recordFine(page, fineNumber).catch(() => undefined);

    await expect(
      card(page).getByText("That fine number is already recorded for this authority."),
    ).toBeVisible();
  });
});
