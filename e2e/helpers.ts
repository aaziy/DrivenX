import { expect, type BrowserContext, type Page } from "@playwright/test";

/**
 * Close a context without masking a real failure.
 *
 * When a test times out, Playwright tears the context down before the `finally` block
 * runs, and the close then throws "Target page, context or browser has been closed" —
 * which replaces the actual assertion failure in the report with a cleanup error.
 */
export async function closeQuietly(...contexts: BrowserContext[]): Promise<void> {
  await Promise.all(contexts.map((context) => context.close().catch(() => undefined)));
}

/**
 * Golden dataset personas (packages/db/src/golden/dataset.ts).
 *
 * Referenced by role rather than by email so a spec reads as "sign in as Sales" —
 * which is the thing being tested — instead of as a string literal.
 */
export const PERSONAS = {
  superAdmin: "sara.admin@drivenx.ae",
  management: "omar.management@drivenx.ae",
  sales: "layla.sales@drivenx.ae",
  finance: "imran.finance@drivenx.ae",
  operations: "yusuf.ops@drivenx.ae",
  deactivated: "deactivated@drivenx.ae",
  noRoles: "noroles@drivenx.ae",
} as const;

export const GOLDEN_PASSWORD = "GoldenDataset2026";

/**
 * Sign in and wait for a definite outcome.
 *
 * Server actions finish with a client-side navigation or a re-render, and
 * `networkidle` resolves before either — waiting on it produces assertions that pass
 * or fail depending on machine speed.
 */
export async function signIn(
  page: Page,
  email: string,
  password: string = GOLDEN_PASSWORD,
): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();

  // Three possible outcomes, all of them settled states: the application shell, a
  // rejection on the login form, or a 403 — which is where a user whose roles grant
  // nothing lands after a perfectly successful sign-in.
  await expect(
    page.locator("aside.sidebar, .alert-error, h1:has-text('Not permitted')").first(),
  ).toBeVisible();
}

export async function signInExpectingSuccess(page: Page, email: string): Promise<void> {
  await signIn(page, email);
  await expect(page.locator("aside.sidebar")).toBeVisible();
}

export async function signOut(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByLabel("Email")).toBeVisible();
}

/**
 * The permission rows occupy real space inside their group.
 *
 * Guards a defect that every other kind of check missed: a floated group heading took
 * the full width, the rows collapsed to zero and were pushed outside the container, and
 * they stayed clickable throughout — so the tests passed while the page showed nothing.
 */
export async function expectPermissionRowsLaidOut(page: Page): Promise<void> {
  const list = await page.locator(".perm-list").first().boundingBox();
  expect(list?.width ?? 0).toBeGreaterThan(200);
}

/**
 * Every control in a form is the same height.
 *
 * Guards a defect nothing else catches: the stylesheet lists the input types it styles,
 * so a field added with a type that is not on the list — `tel`, `date`, `number` —
 * renders as a bare browser default next to styled siblings. Every test still passes;
 * the form simply looks broken. Heights diverge sharply when it happens.
 */
export async function expectFormControlsConsistent(page: Page, formSelector: string) {
  // Text-like controls only. Checkboxes and radios deliberately keep their native size,
  // so measuring them against 36px fields reports a mismatch that is not a defect.
  const textLike = 'input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"])';
  const boxes = await page
    .locator(`${formSelector} ${textLike}, ${formSelector} select`)
    .all();
  const heights: number[] = [];

  for (const control of boxes) {
    if (!(await control.isVisible())) continue;
    const box = await control.boundingBox();
    if (box) heights.push(box.height);
  }

  expect(heights.length).toBeGreaterThan(3);
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(6);
}

/** Set one permission on a role and save. Returns true if anything changed. */
export async function setRolePermission(
  page: Page,
  roleName: string,
  permissionKey: string,
  granted: boolean,
): Promise<boolean> {
  await page.goto("/admin/roles");
  await page.locator(`tr:has-text("${roleName}") a`).click();
  await expect(page.locator('input[type="checkbox"]').first()).toBeVisible();

  // The rows once laid out at zero width and sat outside their own box, so the whole
  // editor looked empty. `toBeVisible` does not catch that — each row still reports a
  // real size — so the width of the list is measured instead.
  await expectPermissionRowsLaidOut(page);

  const checkbox = page.locator(`label:has-text("${permissionKey}") input[type="checkbox"]`);
  if ((await checkbox.isChecked()) === granted) return false;

  await checkbox.setChecked(granted);
  await page.getByRole("button", { name: "Save permissions" }).click();
  await expect(page.locator(".alert-success")).toBeVisible();
  return true;
}

/** A real PDF header, padded so the file is not trivially small. One PDF holds both sides. */
export const SAMPLE_PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(2048, 0x20)]);

/** First and last name on the Add customer form, from one "First Last" string. */
export async function fillCustomerName(page: Page, fullName: string): Promise<void> {
  const [first = "", ...rest] = fullName.split(" ");
  await page.getByRole("textbox", { name: "First name", exact: true }).fill(first);
  await page.getByRole("textbox", { name: "Last name", exact: true }).fill(rest.join(" "));
}

/** An Emirates ID and a licence on the Add customer form, which a contract needs to start. */
export async function fillIdentity(page: Page): Promise<void> {
  for (const [name, number] of [
    ["Emirates ID", "784-1990-1234567-1"],
    ["Driving licence", "DXB-1234567"],
  ] as const) {
    const section = page.getByRole("group", { name, exact: true });
    await section.getByLabel(/number/).fill(number);
    await section.getByLabel("Issue date").fill("2024-01-01");
    await section.getByLabel("Expiry date").fill("2035-01-01");
    await section.getByLabel("Front").setInputFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer: SAMPLE_PDF });
  }
  await page.getByLabel("Issued by (country)").first().selectOption("AE");
}

/** Choose the option containing some text, whatever else its label says. */
export async function choose(page: Page, label: string, text: string) {
  const select = page.getByRole("combobox", { name: label, exact: true });
  const value = await select.locator("option", { hasText: text }).getAttribute("value");
  await select.selectOption(value ?? "");
}

let serial = 0;

/** A car out on a live contract, and the contract's page. */
export async function carOnContract(page: Page) {
  serial += 1;
  const stamp = `${Date.now()}${serial}`.slice(-9);
  const name = `E2E Driver ${stamp}`;
  const plate = stamp.slice(-5);

  await page.goto("/customers");
  await fillCustomerName(page, name);
  await page.getByLabel("Mobile").fill("050 765 4321");
  await fillIdentity(page);
  await page.getByRole("button", { name: "Add customer" }).click();
  await expect(page.locator(".alert-success")).toBeVisible();

  await page.goto("/vehicles/new");
  await page.getByLabel("Make").fill("Kia");
  await page.getByRole("textbox", { name: "Model", exact: true }).fill("Seltos");
  await page.getByRole("spinbutton", { name: "Model year" }).fill("2025");
  await page.getByLabel("Plate code").fill("J");
  await page.getByLabel("Plate number").fill(plate);
  await page.getByLabel("VIN or chassis number").fill(`KNA${stamp.padStart(14, "0")}`);
  await page.getByRole("button", { name: "Add vehicle" }).click();
  await page.waitForURL(/\/vehicles\/(?!new)[^/]+$/);
  const vehicleUrl = page.url();

  await page.goto("/contracts/new");
  await choose(page, "Customer", name);
  await choose(page, "Vehicle", plate);
  await page.getByLabel("Term (months)").fill("6");
  await page.getByRole("textbox", { name: "Monthly rental (AED, excluding VAT)" }).fill("3,000");
  await page.getByRole("button", { name: "Save as draft" }).click();
  await page.waitForURL(/\/contracts\/(?!new)[^/]+$/);
  await page.getByRole("button", { name: "Activate contract" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Active");

  return { vehicleUrl, contractUrl: page.url(), name };
}
