"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { isCountryCode, tidyEmiratesId } from "@drivenx/core";
import { prisma, type DocumentOwnerType } from "@drivenx/db";

import { asActor, requirePermission } from "@/lib/auth";
import { discardFiles, readUpload, recordDocument, storeFiles, type StoredFile } from "@/lib/document-files";
import { requestLogger, toUserMessage } from "@/lib/log";

export interface DocumentFormState {
  error?: string;
  success?: string;
  /** Changes on each successful upload, so the form starts afresh. */
  version?: number;
}

/** Where a document of this owner type is shown, so the right page is revalidated. */
const OWNER_PATH: Record<DocumentOwnerType, string> = {
  CUSTOMER: "customers",
  SUPPLIER: "suppliers",
  VEHICLE: "vehicles",
  CONTRACT: "contracts",
  // A policy and a service record are both shown on their car's page.
  INSURANCE_POLICY: "vehicles",
  MAINTENANCE: "vehicles",
  // A handover form and the marks on it are both read from the contract they belong to.
  HANDOVER: "contracts",
  DAMAGE_POINT: "contracts",
  // Photographs and the police report live with the car.
  ACCIDENT: "vehicles",
};

/** The owner must exist before a document is hung off it — see the schema's note on
 *  the polymorphic owner columns, which carry no foreign key to enforce this. */
async function ownerExists(ownerType: DocumentOwnerType, ownerId: string): Promise<boolean> {
  if (ownerType === "CUSTOMER") {
    return (await prisma.customer.count({ where: { id: ownerId, deletedAt: null } })) > 0;
  }
  if (ownerType === "SUPPLIER") {
    return (await prisma.supplier.count({ where: { id: ownerId, deletedAt: null } })) > 0;
  }
  if (ownerType === "VEHICLE") {
    return (await prisma.vehicle.count({ where: { id: ownerId, deletedAt: null } })) > 0;
  }
  if (ownerType === "CONTRACT") {
    return (await prisma.contract.count({ where: { id: ownerId, deletedAt: null } })) > 0;
  }
  if (ownerType === "INSURANCE_POLICY") {
    return (await prisma.insurancePolicy.count({ where: { id: ownerId, deletedAt: null } })) > 0;
  }
  if (ownerType === "MAINTENANCE") {
    return (await prisma.maintenanceRecord.count({ where: { id: ownerId, deletedAt: null } })) > 0;
  }
  if (ownerType === "HANDOVER") {
    return (await prisma.handover.count({ where: { id: ownerId, deletedAt: null } })) > 0;
  }
  if (ownerType === "ACCIDENT") {
    return (await prisma.accident.count({ where: { id: ownerId, deletedAt: null } })) > 0;
  }
  return (await prisma.damagePoint.count({ where: { id: ownerId } })) > 0;
}

export async function uploadDocument(
  ownerType: DocumentOwnerType,
  ownerId: string,
  _previous: DocumentFormState,
  formData: FormData,
): Promise<DocumentFormState> {
  const principal = await requirePermission("document.upload");

  const [t, tc] = await Promise.all([getTranslations("documents"), getTranslations("common")]);

  const fields = z
    .object({
      categoryId: z.string().min(1, t("errors.category")),
      documentNumber: z
        .string()
        .trim()
        .transform((value) => (value === "" ? null : value)),
      issueDate: z
        .union([z.literal(""), z.coerce.date()])
        .transform((value) => (value === "" ? null : value)),
      expiryDate: z
        .union([z.literal(""), z.coerce.date()])
        .transform((value) => (value === "" ? null : value)),
      notes: z
        .string()
        .trim()
        .transform((value) => (value === "" ? null : value)),
    })
    .safeParse({
      categoryId: formData.get("categoryId") ?? "",
      documentNumber: formData.get("documentNumber") ?? "",
      issueDate: formData.get("issueDate") ?? "",
      expiryDate: formData.get("expiryDate") ?? "",
      notes: formData.get("notes") ?? "",
    });

  if (!fields.success) {
    return { error: fields.error.issues[0]?.message ?? tc("checkDetails") };
  }

  if (!(await ownerExists(ownerType, ownerId))) {
    return { error: t("errors.ownerNotFound") };
  }

  const category = await prisma.documentCategory.findUnique({
    where: { id: fields.data.categoryId },
  });
  if (!category) {
    return { error: t("errors.categoryGone") };
  }
  if (category.requiresExpiry && !fields.data.expiryDate) {
    // Without a date this document can never be chased, which is the entire point of
    // recording it.
    return { error: t("errors.expiryRequired") };
  }

  const front = await readUpload(formData.get("file"));
  if (front.error !== undefined) return { error: front.error };
  if (!front.file) return { error: t("errors.file") };

  const back = await readUpload(formData.get("backFile"));
  if (back.error !== undefined) return { error: back.error };

  const country = String(formData.get("issuingCountry") ?? "");
  const number = fields.data.documentNumber;

  let stored: StoredFile[] = [];
  try {
    stored = await storeFiles(ownerType, ownerId, back.file ? [front.file, back.file] : [front.file]);
    await asActor(principal, () =>
      recordDocument(prisma, {
        ownerType,
        ownerId,
        category,
        documentNumber: category.key === "emirates_id" && number ? (tidyEmiratesId(number) ?? number) : number,
        issueDate: fields.data.issueDate,
        expiryDate: fields.data.expiryDate,
        issuingCountry: isCountryCode(country) ? country : null,
        notes: fields.data.notes,
        uploadedById: principal.id,
        front: stored[0]!,
        back: stored[1] ?? null,
      }),
    );
  } catch (error) {
    // Storage unreachable, or the row refused. Staff get a message they can act on and a
    // form that still holds what they typed, rather than an error boundary.
    await discardFiles(stored);
    return { error: await toUserMessage("uploadDocument", error) };
  }

  revalidatePath(`/${OWNER_PATH[ownerType]}/${ownerId}`);
  return { success: t("uploaded", { name: front.file.fileName }), version: Date.now() };
}

/**
 * Soft delete.
 *
 * The row is hidden and the stored object is left in place: a document that was attached
 * to a contract is part of why that contract was approved, and the audit trail should not
 * point at bytes that no longer exist. Purging belongs in a retention job, run
 * deliberately, not as a side effect of somebody tidying a list.
 */
export async function deleteDocument(documentId: string): Promise<void> {
  const principal = await requirePermission("document.delete");

  const document = await prisma.document.findFirst({
    where: { id: documentId, deletedAt: null },
    select: { id: true, ownerType: true, ownerId: true },
  });
  if (!document) return;

  await asActor(principal, async () => {
    await prisma.document.update({
      where: { id: documentId },
      data: { deletedAt: new Date() },
    });
  });

  const log = await requestLogger();
  log.info("document removed", { documentId, actorId: principal.id });

  revalidatePath(`/${OWNER_PATH[document.ownerType]}/${document.ownerId}`);
}
