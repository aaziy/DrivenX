/**
 * Who a customer is, on paper (client, 2026-12-25).
 *
 * A customer can be saved with a name and a mobile, but a contract cannot start until one
 * identity document — an Emirates ID or a passport — and a driving licence are on file,
 * complete and in date. One function answers that, so the customer page, the contract page
 * and the refusal at activation cannot disagree.
 */

export const IDENTITY_KEYS = ["emirates_id", "passport"] as const;
export const LICENCE_KEY = "driving_licence";

export type IdentityKey = (typeof IDENTITY_KEYS)[number];

/** Cards have a back — the mulkiya too. A passport is read from its photo page alone. */
export function hasTwoSides(categoryKey: string): boolean {
  return ["emirates_id", LICENCE_KEY, "mulkiya"].includes(categoryKey);
}

export interface IdentityDocument {
  categoryKey: string;
  documentNumber: string | null;
  /** Calendar days, `YYYY-MM-DD`. */
  issueDate: string | null;
  expiryDate: string | null;
  issuingCountry: string | null;
  mimeType: string;
  hasBack: boolean;
}

export type IdentityGap =
  | "idMissing"
  | "idIncomplete"
  | "idExpired"
  | "licenceMissing"
  | "licenceIncomplete"
  | "licenceExpired";

type State = "ok" | "Expired" | "Incomplete" | "Missing";

function stateOf(document: IdentityDocument, today: string): State {
  const complete =
    document.documentNumber !== null &&
    document.issueDate !== null &&
    document.expiryDate !== null &&
    // One PDF can hold both sides; one photo cannot.
    (!hasTwoSides(document.categoryKey) || document.hasBack || document.mimeType === "application/pdf") &&
    (document.categoryKey !== LICENCE_KEY || document.issuingCountry !== null);
  if (!complete) return "Incomplete";
  // Good for the whole of its last day.
  return document.expiryDate! < today ? "Expired" : "ok";
}

const ORDER: readonly State[] = ["ok", "Expired", "Incomplete", "Missing"];

/** The best of several: one good document is enough, whatever else is on file. */
function best(documents: readonly IdentityDocument[], today: string): State {
  const states = documents.map((document) => stateOf(document, today));
  return ORDER.find((state) => states.includes(state)) ?? "Missing";
}

/** What still stands between this customer and a live contract. Empty means nothing. */
export function identityGaps(documents: readonly IdentityDocument[], today: string): IdentityGap[] {
  const id = best(
    documents.filter((d) => (IDENTITY_KEYS as readonly string[]).includes(d.categoryKey)),
    today,
  );
  const licence = best(documents.filter((d) => d.categoryKey === LICENCE_KEY), today);
  const gaps: IdentityGap[] = [];
  if (id !== "ok") gaps.push(`id${id}`);
  if (licence !== "ok") gaps.push(`licence${licence}`);
  return gaps;
}

/**
 * `784-YYYY-NNNNNNN-C` from fifteen digits however they were typed, or null.
 *
 * The check digit is not enforced here: refusing a customer who is holding the card up
 * would be worse than recording what it says.
 */
export function tidyEmiratesId(value: string): string | null {
  const digits = value.replace(/[\s-]/g, "");
  if (!/^784\d{12}$/.test(digits)) return null;
  return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7, 14)}-${digits.slice(14)}`;
}
