import { expect, test } from "@playwright/test";

import {
  expectFormControlsConsistent, fillCustomerName, PERSONAS, signInExpectingSuccess,
} from "./helpers";

/**
 * Customers (P1A). One journey, end to end — the wiring, not the logic.
 *
 * The mobile number is typed the way staff type it and asserted in the form it is stored
 * in, because normalisation is the part that silently turns one person into three.
 */

function uniqueName(): string {
  return `E2E Customer ${Date.now()}`;
}

test.describe("customers", () => {
  test("adds a customer, finds them by search, and edits them", async ({ page }) => {
    await signInExpectingSuccess(page, PERSONAS.management);
    await page.goto("/customers");

    const name = uniqueName();

    await fillCustomerName(page, name);
    // Not `exact`: the required marker lives inside the label, so its text is "Mobile *".
    // Typed the way it is typed on the phone: spaces, local leading zero.
    await page.getByLabel("Mobile").fill("050 123 4567");
    await page.getByLabel("Email").fill(`e2e.${Date.now()}@example.com`);
    await page.getByLabel("Nationality").fill("Emirati");

    // The stylesheet only styles the input types it names; tel and date fields were
    // unstyled once already.
    await expectFormControlsConsistent(page, ".card form");

    await page.getByRole("button", { name: "Add customer" }).click();
    await expect(page.locator(".alert-success")).toBeVisible();

    // Stored normalised, whatever was typed.
    const row = page.locator(`tr:has-text("${name}")`);
    await expect(row).toBeVisible();
    await expect(row).toContainText("+971501234567");
    await expect(row).toContainText("CUS-");

    // Search finds them by name. Waiting for the navigation the search starts, not just
    // for the row: clicking into a page that is still loading loses the click, which is
    // a failure that passes twice and then fails for no reason anyone can see.
    // `exact`, because the sidebar's "Search everything" box also contains "Search".
    await page.getByLabel("Search", { exact: true }).fill(name);
    await page.getByRole("button", { name: "Search" }).click();
    await page.waitForURL(/[?&]q=/);
    await expect(page.locator(`tr:has-text("${name}")`)).toBeVisible();

    // And the code is a link through to the record.
    await page.locator(`tr:has-text("${name}") a`).first().click();
    await page.waitForURL(/\/customers\/.+/);
    await expect(page.getByRole("heading", { name })).toBeVisible();

    await page.getByLabel("City").fill("Dubai");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.locator(".alert-success")).toBeVisible();
    await expect(page.getByLabel("City")).toHaveValue("Dubai");
  });

  test("rejects a mobile number that is not a UAE mobile", async ({ page }) => {
    await signInExpectingSuccess(page, PERSONAS.management);
    await page.goto("/customers");

    await fillCustomerName(page, uniqueName());
    // 51 is not an operator prefix in use.
    await page.getByLabel("Mobile").fill("0511234567");
    await page.getByRole("button", { name: "Add customer" }).click();

    await expect(page.locator(".alert-error")).toBeVisible();
  });

  test("sales staff can add a customer but cannot remove one", async ({ page }) => {
    // Sales holds customer.create and customer.update, deliberately not customer.delete.
    await signInExpectingSuccess(page, PERSONAS.sales);
    await page.goto("/customers");

    // Creates its own record rather than clicking whatever an earlier test left behind:
    // a spec that depends on another spec's leftovers fails for reasons that are not
    // about the thing it is testing.
    const name = uniqueName();
    await fillCustomerName(page, name);
    await page.getByLabel("Mobile").fill("055 987 6543");
    await page.getByRole("button", { name: "Add customer" }).click();
    await expect(page.locator(".alert-success")).toBeVisible();

    await page.locator(`tr:has-text("${name}") a`).first().click();
    await page.waitForURL(/\/customers\/.+/);

    await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove customer" })).toHaveCount(0);
  });

  /** As big as a phone photo: three together pass 10 MB, where Next.js once cut the form off. */
  const PHOTO = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(4 * 1024 * 1024, 0x20)]);
  const photo = (name: string) => ({ name, mimeType: "image/jpeg", buffer: PHOTO });

  test("spells the name in Arabic, and lets staff correct it", async ({ page }) => {
    await signInExpectingSuccess(page, PERSONAS.management);
    await page.goto("/customers");

    const surname = `Almansoori${Date.now()}`;
    await fillCustomerName(page, `Ahmed ${surname}`);
    await expect(page.getByLabel("Arabic first name")).toHaveValue("أحمد");
    await expect(page.getByLabel("Arabic last name")).toHaveValue("المنصوري");
    await page.getByLabel("Arabic last name").fill("المنصورى");
    await page.getByLabel("Mobile").fill("050 123 4567");
    await page.getByRole("button", { name: "Add customer" }).click();
    await expect(page.locator(".alert-success")).toBeVisible();

    await expect(page.locator(`tr:has-text("${surname}")`)).toContainText("أحمد المنصورى");
    // The form starts afresh for the next customer.
    await expect(page.locator("#firstName")).toHaveValue("");
  });

  test("keeps a passport and a licence, both sides, and gives each file back", async ({ page }) => {
    await signInExpectingSuccess(page, PERSONAS.sales);
    await page.goto("/customers");
    const name = uniqueName();
    await fillCustomerName(page, name);
    await page.getByLabel("Mobile").fill("050 123 4567");

    // Started and then switched away from: it must not be submitted with the passport.
    await page.getByLabel("Emirates ID number").fill("784");
    await page.getByLabel("ID type").selectOption("passport");
    const passport = page.getByRole("group", { name: "Passport" });
    await passport.getByLabel("Passport number").fill("n1234567");
    await passport.getByLabel("Issue date").fill("2024-01-01");
    await passport.getByLabel("Expiry date").fill("2034-01-01");
    await passport.getByLabel("Photo page").setInputFiles(photo("passport.jpg"));

    const licence = page.getByRole("group", { name: "Driving licence" });
    await licence.getByLabel("Licence number").fill("DL-778899");
    await licence.getByLabel("Issued by (country)").selectOption({ label: "India" });
    await licence.getByLabel("Issue date").fill("2024-01-01");
    await licence.getByLabel("Expiry date").fill("2034-01-01");
    await licence.getByLabel("Front").setInputFiles(photo("front.jpg"));
    await expectFormControlsConsistent(page, ".card form");

    // The back is missing. Refused, with everything typed and chosen still there.
    await page.getByRole("button", { name: "Add customer" }).click();
    await expect(page.locator(".alert-error")).toContainText("Driving licence: upload the back.");
    await expect(page.locator("#lastName")).toHaveValue(name.split(" ").slice(1).join(" "));
    await licence.getByLabel("Back").setInputFiles(photo("back.jpg"));
    await page.getByRole("button", { name: "Add customer" }).click();
    await expect(page.locator(".alert-success")).toBeVisible();

    await page.locator(`tr:has-text("${name}") a`).first().click();
    await page.waitForURL(/\/customers\/.+/);
    await expect(page.locator('tr:has-text("N1234567")')).toContainText("Passport");
    const row = page.locator('tr:has-text("DL-778899")');
    await expect(row).toContainText("India");
    await expect(page.getByTestId("identity-gaps")).toHaveCount(0);

    for (const [link, file] of [
      ["Download", "front"],
      ["Download back", "back"],
    ] as const) {
      const href = await row.getByRole("link", { name: link, exact: true }).getAttribute("href");
      const response = await page.request.get(href!);
      expect(response.status()).toBe(200);
      expect(response.headers()["content-disposition"]).toContain(file);
      expect((await response.body()).equals(PHOTO)).toBe(true);
    }
  });
});
