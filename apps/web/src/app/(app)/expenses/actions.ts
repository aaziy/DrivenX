"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";

import {
  businessDate,
  EXPENSE_ALLOCATIONS,
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  expenseAmounts,
  isIsoDate,
  type ExpenseAllocation,
  type ExpenseCategory,
  type ExpensePaymentMethod,
} from "@drivenx/core";
import { ChequeRuleError, ExpenseRuleError, issueCheques, recordExpense } from "@drivenx/db";

import { asActor, requirePermission } from "@/lib/auth";
import { optional, positiveMoney, text } from "@/lib/form-data";
import { toUserMessage } from "@/lib/log";

import { isVatChoice, VAT_ON_AMOUNT } from "./vat";

export interface ExpenseFormState {
  error?: string;
  success?: string;
  /** Set on success, so the form starts afresh. */
  version?: number;
}

const oneOf = <T extends string>(values: readonly T[], value: string): value is T =>
  (values as readonly string[]).includes(value);

export async function recordExpenseAction(
  _previous: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const principal = await requirePermission("expense.manage");
  const [t, te, tc] = await Promise.all([
    getTranslations("expenses"),
    getTranslations("expenses.errors"),
    getTranslations("cheques.errors"),
  ]);

  const amount = positiveMoney(formData, "amount");
  if (amount === null) return { error: te("money") };

  const paymentMethod = text(formData, "paymentMethod");
  if (!oneOf<ExpensePaymentMethod>(EXPENSE_PAYMENT_METHODS, paymentMethod)) return { error: te("method") };
  const cheque = paymentMethod === "CHEQUE";
  const trackOnly = cheque && formData.get("trackOnly") !== null;

  const category = text(formData, "category");
  const allocation = text(formData, "allocation");
  const vat = text(formData, "vat");
  const costed =
    oneOf<ExpenseCategory>(EXPENSE_CATEGORIES, category) &&
    oneOf<ExpenseAllocation>(EXPENSE_ALLOCATIONS, allocation) &&
    isVatChoice(vat)
      ? {
          category,
          allocation,
          vehicleId: optional(formData, "vehicleId"),
          contractId: optional(formData, "contractId"),
          vatBasisPoints: VAT_ON_AMOUNT[vat].basisPoints,
          vatIncluded: VAT_ON_AMOUNT[vat].included,
        }
      : null;
  if (!costed && !trackOnly) return { error: te("invalidExpense") };

  const description = text(formData, "description");
  if (!description) return { error: te("invalidExpense") };

  const date = text(formData, cheque ? "chequeDate" : "incurredOn");
  if (!isIsoDate(date)) return { error: te("date") };

  let success = t("added");
  try {
    if (cheque) {
      const result = await asActor(principal, () =>
        issueCheques(
          {
            chequeNumber: text(formData, "chequeNumber"),
            bankName: text(formData, "bankName"),
            chequeDate: date,
            count: Number(text(formData, "count") || "1"),
            everyMonths: Number(text(formData, "everyMonths") || "1"),
            partyName: text(formData, "supplierName"),
            description,
            amountFils: amount,
            vatIncluded: costed?.vatIncluded ?? true,
            cost: trackOnly ? null : costed,
          },
          { actorId: principal.id, today: businessDate(new Date()) },
        ),
      );
      success = t("chequesAdded", { count: result.count });
    } else if (costed) {
      const incurredTime = optional(formData, "incurredTime");
      if (incurredTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(incurredTime)) return { error: te("time") };

      const { netFils, vatFils } = expenseAmounts(amount, costed.vatBasisPoints, costed.vatIncluded);
      await asActor(principal, () =>
        recordExpense(
          {
            category: costed.category,
            allocation: costed.allocation,
            vehicleId: costed.vehicleId,
            contractId: costed.contractId,
            incurredOn: date,
            incurredTime,
            description,
            supplierName: optional(formData, "supplierName"),
            referenceNumber: optional(formData, "referenceNumber"),
            netFils,
            vatFils,
            vatBasisPoints: costed.vatBasisPoints,
            paymentMethod,
          },
          principal.id,
        ),
      );
    }
  } catch (error) {
    if (error instanceof ExpenseRuleError) return { error: te(error.code) };
    if (error instanceof ChequeRuleError) return { error: tc(error.code) };
    return { error: await toUserMessage("recordExpense", error) };
  }

  revalidatePath("/expenses");
  revalidatePath("/cheques");
  return { success, version: Date.now() };
}
