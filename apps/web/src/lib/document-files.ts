import { randomUUID } from "node:crypto";

import { getTranslations } from "next-intl/server";

import { expiryStatus } from "@drivenx/core";
import { type prisma, type DocumentOwnerType, type DocumentStatus } from "@drivenx/db";
import { buildObjectKey, validateUpload } from "@drivenx/storage";

import { maxUploadBytes, storage } from "@/lib/storage";

/**
 * Reading, storing and recording document files. Shared by the document form and the Add
 * customer form, so an ID attached either way is checked, kept and replaced alike.
 */

type Validated = Extract<ReturnType<typeof validateUpload>, { valid: true }>;

export interface ReadyFile {
  bytes: Uint8Array;
  mimeType: Validated["mimeType"];
  fileName: string;
  sizeBytes: number;
}

/** The file in a form field, checked by its contents. Null when none was chosen. */
export async function readUpload(
  value: FormDataEntryValue | null,
): Promise<{ file: ReadyFile | null; error?: undefined } | { file?: undefined; error: string }> {
  if (!(value instanceof File) || value.size === 0) return { file: null };

  const bytes = new Uint8Array(await value.arrayBuffer());
  const checked = validateUpload(
    { fileName: value.name, declaredMimeType: value.type, bytes },
    { maxBytes: maxUploadBytes() },
  );
  if (!checked.valid) {
    // Codes rather than the English sentences, so a rejection reads in the chosen
    // language — the moment someone most needs to understand what went wrong.
    const t = await getTranslations("upload");
    return { error: checked.issues.map((issue) => t(issue.code, issue.params)).join(" ") };
  }
  return {
    file: { bytes, mimeType: checked.mimeType, fileName: checked.fileName, sizeBytes: checked.sizeBytes },
  };
}

export interface StoredFile {
  key: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

/**
 * Put files in storage, all or none.
 *
 * An object no row refers to is somebody's passport, paid for, backed up and invisible, so
 * whatever was stored before a failure is taken out again.
 */
export async function storeFiles(
  ownerType: DocumentOwnerType,
  ownerId: string,
  files: readonly ReadyFile[],
): Promise<StoredFile[]> {
  const stored: StoredFile[] = [];
  try {
    for (const file of files) {
      const key = buildObjectKey(ownerType, ownerId, file.mimeType);
      await storage().put({ key, bytes: file.bytes, mimeType: file.mimeType, fileName: file.fileName });
      stored.push({ key, fileName: file.fileName, mimeType: file.mimeType, sizeBytes: file.sizeBytes });
    }
  } catch (error) {
    await discardFiles(stored);
    throw error;
  }
  return stored;
}

export async function discardFiles(files: readonly StoredFile[]): Promise<void> {
  await Promise.all(files.map((file) => storage().delete(file.key).catch(() => undefined)));
}

function toDocumentStatus(expiryDate: Date | null, offsets: number[]): DocumentStatus {
  const status = expiryStatus(expiryDate, offsets, new Date());
  if (status === "expired") return "EXPIRED";
  if (status === "expiring") return "EXPIRING";
  // A document with no expiry is simply valid; it is never chased.
  return "VALID";
}

export interface DocumentDetails {
  ownerType: DocumentOwnerType;
  ownerId: string;
  category: { id: string; requiresExpiry: boolean; defaultReminderOffsets: number[] };
  documentNumber: string | null;
  issueDate: Date | null;
  expiryDate: Date | null;
  issuingCountry: string | null;
  notes?: string | null;
  uploadedById: string;
  front: StoredFile;
  back: StoredFile | null;
}

type Db = Pick<typeof prisma, "document">;

/** Record stored files as a document, superseding the one it renews. */
export async function recordDocument(db: Db, details: DocumentDetails): Promise<void> {
  const { category, front, back } = details;
  const created = await db.document.create({
    data: {
      ownerType: details.ownerType,
      ownerId: details.ownerId,
      categoryId: category.id,
      documentNumber: details.documentNumber,
      issueDate: details.issueDate,
      expiryDate: details.expiryDate,
      issuingCountry: details.issuingCountry,
      fileKey: front.key,
      fileName: front.fileName,
      mimeType: front.mimeType,
      sizeBytes: front.sizeBytes,
      backFileKey: back?.key ?? null,
      backFileName: back?.fileName ?? null,
      backMimeType: back?.mimeType ?? null,
      backSizeBytes: back?.sizeBytes ?? null,
      reminderOffsets: category.defaultReminderOffsets,
      status: toDocumentStatus(details.expiryDate, category.defaultReminderOffsets),
      notes: details.notes ?? null,
      uploadedById: details.uploadedById,
    },
  });

  /**
   * A renewed document supersedes the one it replaces.
   *
   * Staff renew an Emirates ID and upload the new scan; without this the old one stays
   * VALID, keeps its expiry date, and the nightly scan goes on chasing a document that has
   * already been replaced — which is how people learn to ignore the alerts. The scan skips
   * REPLACED, so marking it here is what closes that.
   *
   * Only for types that track expiry. A category like "Other customer document"
   * legitimately holds many unrelated files, and superseding those would hide them.
   */
  if (category.requiresExpiry) {
    await db.document.updateMany({
      where: {
        ownerType: details.ownerType,
        ownerId: details.ownerId,
        categoryId: category.id,
        id: { not: created.id },
        deletedAt: null,
        status: { not: "REPLACED" },
      },
      data: { status: "REPLACED", replacedById: created.id, replacedAt: new Date() },
    });
  }
}

/** An id chosen before the row exists, so files can be stored under it first. */
export function newRecordId(): string {
  return randomUUID();
}
