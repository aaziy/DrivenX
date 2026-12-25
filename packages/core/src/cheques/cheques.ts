/**
 * Cheques dated for a future day: the ones DrivenX writes and the ones customers hand over.
 *
 * The client brought these back on 2026-12-26, having said in September that cheques were
 * not used. A cheque is a promise rather than money, so nothing is counted when one is
 * entered: a cheque DrivenX wrote becomes a cost on its own date, and a customer's cheque
 * becomes a payment once the bank has cleared it.
 */

import { addMonths, type IsoDate } from "../contracts/calendar";

export const CHEQUE_DIRECTIONS = ["ISSUED", "RECEIVED"] as const;
export type ChequeDirection = (typeof CHEQUE_DIRECTIONS)[number];

export const CHEQUE_OUTCOMES = ["CLEARED", "RETURNED", "CANCELLED"] as const;
export type ChequeOutcome = (typeof CHEQUE_OUTCOMES)[number];

/** Days before a cheque's date that somebody is reminded of it. */
export const CHEQUE_REMINDER_OFFSETS: readonly number[] = [7, 3, 1];

/** Five years of monthly cheques: more than any chequebook, less than a slip of the finger. */
export const MAX_CHEQUES_IN_SERIES = 60;

export function chequeReminderDedupeKey(chequeId: string, offset: number): string {
  return `cheque:${chequeId}:reminder:${offset}`;
}

/** Its day has passed and nobody has said what the bank did with it. */
export function chequeUnsettledDedupeKey(chequeId: string): string {
  return `cheque:${chequeId}:unsettled`;
}

export interface ChequeSeries {
  firstNumber: string;
  firstDate: IsoDate;
  count: number;
  /** Months from one cheque to the next. */
  everyMonths: number;
}

export type ChequeSeriesProblem = "invalidCount" | "numberNotNumeric";

/**
 * The cheques in a series: numbers running on as they do in a chequebook, zeros kept, and
 * each date counted from the first, so one starting on the 31st returns to the 31st after
 * February. A single cheque may carry any reference; a series needs a number to count from.
 */
export function chequeSeries(
  series: ChequeSeries,
): Array<{ chequeNumber: string; chequeDate: IsoDate }> | ChequeSeriesProblem {
  const { count, everyMonths } = series;
  if (!Number.isInteger(count) || count < 1 || count > MAX_CHEQUES_IN_SERIES) return "invalidCount";
  if (!Number.isInteger(everyMonths) || everyMonths < 1 || everyMonths > 12) return "invalidCount";

  const first = series.firstNumber.trim();
  if (count === 1) return [{ chequeNumber: first, chequeDate: series.firstDate }];
  if (!/^\d+$/.test(first)) return "numberNotNumeric";

  return Array.from({ length: count }, (_, index) => ({
    chequeNumber: String(BigInt(first) + BigInt(index)).padStart(first.length, "0"),
    chequeDate: addMonths(series.firstDate, index * everyMonths),
  }));
}
