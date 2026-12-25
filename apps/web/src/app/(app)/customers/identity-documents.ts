import { getTranslations } from "next-intl/server";

import { businessDate, hasTwoSides, isCountryCode, isIsoDate, LICENCE_KEY, tidyEmiratesId } from "@drivenx/core";

import { readUpload, type ReadyFile } from "@/lib/document-files";

export const SECTIONS = ["emirates_id", "passport", "driving_licence"] as const;
type Section = (typeof SECTIONS)[number];

export interface IdentityUpload {
  section: Section;
  documentNumber: string;
  issueDate: Date;
  expiryDate: Date;
  issuingCountry: string | null;
  front: ReadyFile;
  back: ReadyFile | null;
}

/**
 * The identity documents on the Add customer form.
 *
 * Each may be left empty, but not half filled in: a number without its scan would look
 * recorded and still stop the contract. The first problem is returned, naming the document.
 */
export async function readIdentityDocuments(
  formData: FormData,
): Promise<{ uploads: IdentityUpload[]; error?: undefined } | { uploads?: undefined; error: string }> {
  const t = await getTranslations("customers.identity");
  const today = businessDate(new Date());
  const uploads: IdentityUpload[] = [];

  for (const section of SECTIONS) {
    const text = (field: string) => String(formData.get(`${section}.${field}`) ?? "").trim();
    const chosen = (field: string) => {
      const value = formData.get(`${section}.${field}`);
      return value instanceof File && value.size > 0;
    };
    const started =
      ["number", "country", "issueDate", "expiryDate"].some((field) => text(field) !== "") ||
      chosen("front") ||
      chosen("back");
    if (!started) continue;

    const problem = (message: string) => ({ error: `${t(`names.${section}`)}: ${message}` });

    const typed = text("number");
    if (!typed) return problem(t("errors.number"));
    const documentNumber = section === "emirates_id" ? tidyEmiratesId(typed) : typed.toUpperCase();
    if (!documentNumber) return problem(t("errors.emiratesId"));

    const country = text("country");
    if (section === LICENCE_KEY && !isCountryCode(country)) return problem(t("errors.country"));

    const issueDate = text("issueDate");
    const expiryDate = text("expiryDate");
    if (!isIsoDate(issueDate)) return problem(t("errors.issueDate"));
    if (issueDate > today) return problem(t("errors.issuedInFuture"));
    if (!isIsoDate(expiryDate)) return problem(t("errors.expiryDate"));
    if (expiryDate <= issueDate) return problem(t("errors.expiresBeforeIssue"));

    const front = await readUpload(formData.get(`${section}.front`));
    if (front.error !== undefined) return problem(front.error);
    if (!front.file) return problem(t(hasTwoSides(section) ? "errors.front" : "errors.photoPage"));

    const back = await readUpload(formData.get(`${section}.back`));
    if (back.error !== undefined) return problem(back.error);
    if (hasTwoSides(section) && !back.file && front.file.mimeType !== "application/pdf") {
      return problem(t("errors.back"));
    }

    uploads.push({
      section,
      documentNumber,
      issueDate: new Date(`${issueDate}T00:00:00Z`),
      expiryDate: new Date(`${expiryDate}T00:00:00Z`),
      issuingCountry: section === LICENCE_KEY ? country : null,
      front: front.file,
      back: back.file,
    });
  }
  return { uploads };
}
