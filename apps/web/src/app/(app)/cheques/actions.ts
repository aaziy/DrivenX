"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";

import { businessDate, CHEQUE_OUTCOMES, isIsoDate, type ChequeDirection, type ChequeOutcome } from "@drivenx/core";
import { ChequeRuleError, ContractRuleError, receiveCheques, settleCheque } from "@drivenx/db";

import { asActor, requirePermission } from "@/lib/auth";
import { positiveMoney, text } from "@/lib/form-data";
import { toUserMessage } from "@/lib/log";

export interface ChequeFormState {
  error?: string;
  success?: string;
  /** Set on success, so the form starts afresh. */
  version?: number;
}

export async function receiveChequesAction(
  _previous: ChequeFormState,
  formData: FormData,
): Promise<ChequeFormState> {
  const principal = await requirePermission("payment.record");
  const [t, te] = await Promise.all([getTranslations("cheques"), getTranslations("cheques.errors")]);

  const contractId = text(formData, "contractId");
  if (!contractId) return { error: te("chooseContract") };
  const amountFils = positiveMoney(formData, "amount");
  if (amountFils === null) return { error: te("money") };
  const chequeDate = text(formData, "chequeDate");
  if (!isIsoDate(chequeDate)) return { error: te("date") };

  try {
    const { count } = await asActor(principal, () =>
      receiveCheques(
        {
          contractId,
          amountFils,
          chequeNumber: text(formData, "chequeNumber"),
          bankName: text(formData, "bankName"),
          chequeDate,
          count: Number(text(formData, "count") || "1"),
          everyMonths: Number(text(formData, "everyMonths") || "1"),
        },
        { actorId: principal.id, today: businessDate(new Date()) },
      ),
    );
    revalidatePath("/cheques");
    return { success: t("received.added", { count }), version: Date.now() };
  } catch (error) {
    if (error instanceof ChequeRuleError) return { error: te(error.code) };
    return { error: await toUserMessage("receiveCheques", error) };
  }
}

/** Paying out and taking in are different people's jobs, so the direction picks the permission. */
export async function settleChequeAction(
  chequeId: string,
  direction: ChequeDirection,
  _previous: ChequeFormState,
  formData: FormData,
): Promise<ChequeFormState> {
  const principal = await requirePermission(direction === "ISSUED" ? "expense.manage" : "payment.record");
  const [te, tContract] = await Promise.all([
    getTranslations("cheques.errors"),
    getTranslations("contracts.errors"),
  ]);

  const outcome = text(formData, "outcome");
  if (!(CHEQUE_OUTCOMES as readonly string[]).includes(outcome)) return { error: te("outcome") };
  const settledOn = text(formData, "settledOn");
  if (!isIsoDate(settledOn)) return { error: te("date") };

  try {
    await asActor(principal, () =>
      settleCheque(chequeId, outcome as ChequeOutcome, {
        actorId: principal.id,
        today: businessDate(new Date()),
        settledOn,
        direction,
      }),
    );
    revalidatePath("/cheques");
    revalidatePath("/expenses");
    revalidatePath("/contracts", "layout");
    // Nothing to say: the cheque moves to the settled list, which is its own answer.
    return {};
  } catch (error) {
    if (error instanceof ChequeRuleError) return { error: te(error.code) };
    if (error instanceof ContractRuleError && error.code === "contractNotLive") {
      return { error: tContract("contractNotLive") };
    }
    return { error: await toUserMessage("settleCheque", error) };
  }
}
