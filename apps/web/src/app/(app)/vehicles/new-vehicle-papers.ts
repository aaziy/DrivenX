import { getTranslations } from "next-intl/server";

import { businessDate, isIsoDate, Money, type Fils, type IsoDate } from "@drivenx/core";

import { readUpload, type ReadyFile } from "@/lib/document-files";

/**
 * The registration and insurance sections of the Add vehicle form (client, 2026-12-25).
 *
 * They write the records the car's own page already keeps — a mulkiya document and an
 * insurance policy — so the expiry alerts and the insurance cost follow by themselves.
 * Either may be left empty, but not half filled in.
 */

const text = (formData: FormData, name: string) => String(formData.get(name) ?? "").trim();

export interface MulkiyaUpload {
  issueDate: Date;
  expiryDate: Date;
  front: ReadyFile;
  back: ReadyFile | null;
}

export async function readMulkiya(
  formData: FormData,
): Promise<{ mulkiya: MulkiyaUpload | null; error?: undefined } | { mulkiya?: undefined; error: string }> {
  const t = await getTranslations("vehicles.papers.errors");
  const issue = text(formData, "mulkiya.issueDate");
  const expiry = text(formData, "mulkiya.expiryDate");

  const front = await readUpload(formData.get("mulkiya.front"));
  if (front.error !== undefined) return { error: front.error };
  const back = await readUpload(formData.get("mulkiya.back"));
  if (back.error !== undefined) return { error: back.error };

  if (!issue && !expiry && !front.file && !back.file) return { mulkiya: null };
  if (!isIsoDate(issue)) return { error: t("registrationIssue") };
  if (issue > businessDate(new Date())) return { error: t("registrationFuture") };
  if (!isIsoDate(expiry)) return { error: t("registrationExpiry") };
  if (expiry <= issue) return { error: t("registrationOrder") };
  if (!front.file) return { error: t("mulkiyaFile") };

  return {
    mulkiya: {
      issueDate: new Date(`${issue}T00:00:00Z`),
      expiryDate: new Date(`${expiry}T00:00:00Z`),
      front: front.file,
      back: back.file,
    },
  };
}

export interface PolicyFields {
  provider: string;
  policyNumber: string;
  coverage: "COMPREHENSIVE" | "THIRD_PARTY";
  startDate: IsoDate;
  expiryDate: IsoDate;
  premiumNetFils: Fils;
}

export async function readPolicy(
  formData: FormData,
): Promise<{ policy: PolicyFields | null; error?: undefined } | { policy?: undefined; error: string }> {
  const t = await getTranslations("vehicles.papers.errors");
  const provider = text(formData, "insurance.provider");
  const policyNumber = text(formData, "insurance.policyNumber");
  const startDate = text(formData, "insurance.startDate");
  const expiryDate = text(formData, "insurance.expiryDate");
  const premium = text(formData, "insurance.premium");

  if (![provider, policyNumber, startDate, expiryDate, premium].some(Boolean)) return { policy: null };
  if (!provider) return { error: t("insurer") };
  if (!isIsoDate(startDate)) return { error: t("insuranceIssue") };
  if (!isIsoDate(expiryDate)) return { error: t("insuranceExpiry") };
  if (expiryDate <= startDate) return { error: t("insuranceOrder") };
  if (!policyNumber) return { error: t("policyNumber") };

  let premiumNetFils: Fils;
  try {
    premiumNetFils = Money.parse(premium);
  } catch {
    return { error: t("premium") };
  }
  if (premiumNetFils <= 0n) return { error: t("premium") };

  return {
    policy: {
      provider,
      policyNumber,
      coverage: text(formData, "insurance.coverage") === "THIRD_PARTY" ? "THIRD_PARTY" : "COMPREHENSIVE",
      startDate,
      expiryDate,
      premiumNetFils,
    },
  };
}
