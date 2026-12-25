/** What a customer's identity documents still lack. The rule is `identityGaps` in core. */

import { IDENTITY_KEYS, identityGaps, LICENCE_KEY, type IdentityGap, type IsoDate } from "@drivenx/core";

import { fromDbDate } from "./dates";
import { prisma } from "./index";
import type { Tx } from "./tx";

export async function customerIdentityGaps(
  customerId: string,
  today: IsoDate,
  within?: Tx,
): Promise<IdentityGap[]> {
  const db: Tx = within ?? prisma;
  const documents = await db.document.findMany({
    where: {
      ownerType: "CUSTOMER",
      ownerId: customerId,
      deletedAt: null,
      status: { not: "REPLACED" },
      category: { key: { in: [...IDENTITY_KEYS, LICENCE_KEY] } },
    },
    select: {
      documentNumber: true,
      issueDate: true,
      expiryDate: true,
      issuingCountry: true,
      mimeType: true,
      backFileKey: true,
      category: { select: { key: true } },
    },
  });
  return identityGaps(
    documents.map((document) => ({
      categoryKey: document.category.key,
      documentNumber: document.documentNumber,
      issueDate: document.issueDate ? fromDbDate(document.issueDate) : null,
      expiryDate: document.expiryDate ? fromDbDate(document.expiryDate) : null,
      issuingCountry: document.issuingCountry,
      mimeType: document.mimeType,
      hasBack: document.backFileKey !== null,
    })),
    today,
  );
}
