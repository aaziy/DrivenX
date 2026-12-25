/**
 * The nightly cheque run (client, 2026-12-26).
 *
 * Cheques DrivenX wrote become a cost on their date. Then reminders: a week, three days and
 * a day before each cheque in either direction, and once more if its date passes with
 * nobody saying what the bank did. That last one matters most for a customer's cheque,
 * which is not counted as paid until somebody marks it cleared.
 */

import {
  businessDate,
  CHEQUE_REMINDER_OFFSETS,
  chequeReminderDedupeKey,
  chequeUnsettledDedupeKey,
  dueReminderOffsets,
  Money,
} from "@drivenx/core";
import { chequesComingUp, postDueCheques, prisma } from "@drivenx/db";
import { logger } from "@drivenx/logger";

export interface ChequesDueResult {
  costsPosted: number;
  notificationsCreated: number;
}

export async function runChequesDue(now: Date = new Date()): Promise<ChequesDueResult> {
  const today = businessDate(now);
  const costsPosted = await postDueCheques(today);

  const cheques = await chequesComingUp(today, Math.max(...CHEQUE_REMINDER_OFFSETS));
  const notifications = cheques.flatMap((cheque) => {
    const issued = cheque.direction === "ISSUED";
    const date = businessDate(cheque.chequeDate);
    const overdue = date < today;
    // Only the narrowest: one entered two days ahead has no use for its week's notice.
    const offset = dueReminderOffsets(cheque.chequeDate, CHEQUE_REMINDER_OFFSETS, now).at(-1);
    if (!overdue && offset === undefined) return [];

    const contract = cheque.contract ? ` (${cheque.contract.number})` : "";
    const what = `Cheque ${cheque.chequeNumber} ${issued ? "to" : "from"} ${cheque.partyName}${contract} for ${Money.format(cheque.amountFils)}`;

    return [
      {
        type: issued ? ("CHEQUE_TO_PAY" as const) : ("CHEQUE_TO_BANK" as const),
        severity: overdue ? ("CRITICAL" as const) : ("WARNING" as const),
        title: overdue ? "Did this cheque clear?" : issued ? "Cheque to pay soon" : "Cheque to bank soon",
        body: overdue
          ? `${what} was dated ${date}. Mark it cleared, returned or cancelled.`
          : `${what} is dated ${date}.`,
        entityType: "Cheque",
        entityId: cheque.id,
        dueOn: cheque.chequeDate,
        dedupeKey: overdue ? chequeUnsettledDedupeKey(cheque.id) : chequeReminderDedupeKey(cheque.id, offset!),
      },
    ];
  });

  const created = notifications.length
    ? await prisma.notification.createMany({ data: notifications, skipDuplicates: true })
    : { count: 0 };

  return { costsPosted, notificationsCreated: created.count };
}

export async function runChequesDueLogged(now: Date = new Date()): Promise<void> {
  const startedAt = Date.now();
  const result = await runChequesDue(now);
  logger.info("cheques run complete", { ...result, durationMs: Date.now() - startedAt });
}
