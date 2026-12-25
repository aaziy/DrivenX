"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { customerNames, normaliseUaeMobile } from "@drivenx/core";
import { nextCustomerCode, prisma } from "@drivenx/db";

import { asActor, requirePermission } from "@/lib/auth";
import { discardFiles, newRecordId, recordDocument, storeFiles, type StoredFile } from "@/lib/document-files";
import { toUserMessage } from "@/lib/log";

import { readIdentityDocuments, type IdentityUpload } from "./identity-documents";

export interface CustomerFormState {
  error?: string;
  success?: string;
  /** Changes on each successful save, so the fields start afresh. */
  version?: number;
}

const PARTY_STATUSES = ["ACTIVE", "INACTIVE", "BLACKLISTED"] as const;

/**
 * Built per request so validation messages come out in the language on screen.
 *
 * The mobile number is normalised rather than merely checked: staff type `050 123 4567`,
 * `+971 50 123 4567` and `971501234567` for the same person, and storing them as typed
 * makes one customer look like three and global search miss two of them.
 */
async function customerSchema() {
  const t = await getTranslations("customers.errors");

  return z.object({
    firstName: z.string().trim().min(1, t("firstName")),
    lastName: z.string().trim().min(1, t("lastName")),
    firstNameAr: arabicName(t("arabicName")),
    lastNameAr: arabicName(t("arabicName")),
    mobile: z
      .string()
      .trim()
      .transform((value) => normaliseUaeMobile(value))
      .refine((value): value is string => value !== null, t("mobile")),
    email: z
      .union([z.literal(""), z.string().trim().toLowerCase().email(t("email"))])
      .transform((value) => (value === "" ? null : value)),
    dateOfBirth: z
      .union([z.literal(""), z.coerce.date()])
      .transform((value) => (value === "" ? null : value)),
    nationality: emptyToNull(),
    addressLine: emptyToNull(),
    city: emptyToNull(),
    emergencyName: emptyToNull(),
    emergencyPhone: emptyToNull(),
    notes: emptyToNull(),
  });
}

/** Blank is fine — it is spelled out from the English — but Latin letters here are a slip. */
function arabicName(message: string) {
  return z.string().trim().regex(/^[^A-Za-z]*$/, message);
}

function emptyToNull() {
  return z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable();
}

function readForm(formData: FormData) {
  return {
    firstName: formData.get("firstName") ?? "",
    lastName: formData.get("lastName") ?? "",
    firstNameAr: formData.get("firstNameAr") ?? "",
    lastNameAr: formData.get("lastNameAr") ?? "",
    mobile: formData.get("mobile") ?? "",
    email: formData.get("email") ?? "",
    dateOfBirth: formData.get("dateOfBirth") ?? "",
    nationality: formData.get("nationality") ?? "",
    addressLine: formData.get("addressLine") ?? "",
    city: formData.get("city") ?? "",
    emergencyName: formData.get("emergencyName") ?? "",
    emergencyPhone: formData.get("emergencyPhone") ?? "",
    notes: formData.get("notes") ?? "",
  };
}

export async function createCustomer(
  _previous: CustomerFormState,
  formData: FormData,
): Promise<CustomerFormState> {
  const principal = await requirePermission("customer.create");

  const [schema, tc, t] = await Promise.all([
    customerSchema(),
    getTranslations("common"),
    getTranslations("customers"),
  ]);

  const parsed = schema.safeParse(readForm(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? tc("checkDetails") };
  }

  let uploads: IdentityUpload[] = [];
  if (principal.permissions.has("document.upload")) {
    const identity = await readIdentityDocuments(formData);
    if (identity.error !== undefined) return { error: identity.error };
    uploads = identity.uploads;
  }

  const names = customerNames(parsed.data);
  const customerId = newRecordId();
  const stored: StoredFile[] = [];
  try {
    const files: Array<{ front: StoredFile; back: StoredFile | null }> = [];
    for (const { front, back } of uploads) {
      const [frontFile, backFile] = await storeFiles("CUSTOMER", customerId, back ? [front, back] : [front]);
      stored.push(frontFile!, ...(backFile ? [backFile] : []));
      files.push({ front: frontFile!, back: backFile ?? null });
    }
    const categories = uploads.length
      ? await prisma.documentCategory.findMany({ where: { key: { in: uploads.map((u) => u.section) } } })
      : [];

    // The customer and their documents together or not at all: a customer saved without
    // the scans staff just chose would be added a second time.
    await asActor(principal, async () => {
      const code = await nextCustomerCode();
      await prisma.$transaction(async (tx) => {
        await tx.customer.create({
          data: { ...parsed.data, ...names, id: customerId, code, createdById: principal.id },
        });
        for (const [index, upload] of uploads.entries()) {
          const category = categories.find((candidate) => candidate.key === upload.section);
          if (!category) throw new Error(`Document category ${upload.section} is missing`);
          await recordDocument(tx, {
            ownerType: "CUSTOMER",
            ownerId: customerId,
            category,
            documentNumber: upload.documentNumber,
            issueDate: upload.issueDate,
            expiryDate: upload.expiryDate,
            issuingCountry: upload.issuingCountry,
            uploadedById: principal.id,
            ...files[index]!,
          });
        }
      });
    });
  } catch (error) {
    await discardFiles(stored);
    return { error: await toUserMessage("createCustomer", error) };
  }

  revalidatePath("/customers");
  return { success: t("created", { name: names.fullName }), version: Date.now() };
}

export async function updateCustomer(
  customerId: string,
  _previous: CustomerFormState,
  formData: FormData,
): Promise<CustomerFormState> {
  const principal = await requirePermission("customer.update");

  const [schema, tc, t, te] = await Promise.all([
    customerSchema(),
    getTranslations("common"),
    getTranslations("customers"),
    getTranslations("customers.errors"),
  ]);

  const parsed = schema.safeParse(readForm(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? tc("checkDetails") };
  }

  const existing = await prisma.customer.findFirst({
    where: { id: customerId, deletedAt: null },
    select: { id: true },
  });
  if (!existing) {
    return { error: te("notFound") };
  }

  try {
    await asActor(principal, async () => {
      await prisma.customer.update({ where: { id: customerId }, data: { ...parsed.data, ...customerNames(parsed.data) } });
    });
  } catch (error) {
    return { error: await toUserMessage("updateCustomer", error) };
  }

  revalidatePath("/customers");
  revalidatePath(`/customers/${customerId}`);
  return { success: t("updated"), version: Date.now() };
}

export async function setCustomerStatus(customerId: string, formData: FormData): Promise<void> {
  const principal = await requirePermission("customer.update");

  const status = z.enum(PARTY_STATUSES).safeParse(formData.get("status"));
  if (!status.success) return;

  await asActor(principal, async () => {
    await prisma.customer.update({
      where: { id: customerId },
      data: { status: status.data },
    });
  });

  revalidatePath("/customers");
  revalidatePath(`/customers/${customerId}`);
}

/**
 * Soft delete. The row stays: a customer is referenced by contracts, payments and ledger
 * entries, and removing it would either orphan those or cascade away financial history.
 */
export async function deleteCustomer(customerId: string): Promise<void> {
  const principal = await requirePermission("customer.delete");

  await asActor(principal, async () => {
    await prisma.customer.update({
      where: { id: customerId },
      data: { deletedAt: new Date() },
    });
  });

  revalidatePath("/customers");
}
