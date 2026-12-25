/**
 * Cheques held until their date: the ones DrivenX writes and the ones customers give it
 * (client, 2026-12-26).
 *
 * Entering one posts nothing. A cheque DrivenX wrote becomes an expense on its own date,
 * whoever is or is not at a desk that day, and one cancelled or returned afterwards takes
 * its cost back out of the month it was in, so it never counts. A customer's cheque is
 * money only when the bank says so, and then it is recorded as an ordinary payment.
 */

import { randomUUID } from "node:crypto";

import {
  addDays,
  chequeSeries,
  expenseAmounts,
  type ChequeDirection,
  type ChequeOutcome,
  type ChequeSeriesProblem,
  type ExpenseAllocation,
  type ExpenseCategory,
  type IsoDate,
} from "@drivenx/core";

import { recordPayment } from "./contracts";
import { fromDbDate, toDbDate } from "./dates";
import { expenseTarget, recordExpense, reverseExpense } from "./expenses";
import { prisma } from "./index";
import type { Tx } from "./tx";

export type ChequeRuleCode =
  | ChequeSeriesProblem
  | "invalidCheque"
  | "duplicateCheque"
  | "contractNotFound"
  | "chequeNotFound"
  | "alreadySettled"
  | "notYetDated"
  | "settledInFuture";

export class ChequeRuleError extends Error {
  constructor(readonly code: ChequeRuleCode) {
    super(`Cheque refused: ${code}`);
    this.name = "ChequeRuleError";
  }
}

interface ChequePaper {
  /** The first cheque's number; a series runs on from it. */
  chequeNumber: string;
  bankName: string;
  chequeDate: IsoDate;
  /** How many, and how many months apart. One, when left out. */
  count?: number;
  everyMonths?: number;
}

export interface ChequeCost {
  category: ExpenseCategory;
  allocation: ExpenseAllocation;
  vehicleId?: string | null;
  contractId?: string | null;
  vatBasisPoints: number;
}

export interface NewIssuedCheque extends ChequePaper {
  partyName: string;
  description: string;
  /** As typed, for each cheque. */
  amountFils: bigint;
  /** False: the VAT goes on top, and the cheque is written for the total. */
  vatIncluded: boolean;
  /** Null for something the system already counts: the cheque is tracked and costs nothing. */
  cost: ChequeCost | null;
}

export interface NewReceivedCheque extends ChequePaper {
  contractId: string;
  amountFils: bigint;
}

interface Options {
  actorId: string | null;
  today: IsoDate;
}

function papers(input: ChequePaper) {
  const chequeNumber = input.chequeNumber.trim();
  const bankName = input.bankName.trim();
  if (!chequeNumber || !bankName) throw new ChequeRuleError("invalidCheque");

  const cheques = chequeSeries({
    firstNumber: chequeNumber,
    firstDate: input.chequeDate,
    count: input.count ?? 1,
    everyMonths: input.everyMonths ?? 1,
  });
  if (typeof cheques === "string") throw new ChequeRuleError(cheques);
  return { bankName, cheques, seriesId: cheques.length > 1 ? randomUUID() : null };
}

/** The same cheque entered twice would be counted twice. A cancelled one may be re-entered. */
async function refuseDuplicates(
  tx: Tx,
  direction: ChequeDirection,
  bankName: string,
  numbers: string[],
  contractId?: string,
) {
  const found = await tx.cheque.count({
    where: {
      direction,
      bankName: { equals: bankName, mode: "insensitive" },
      chequeNumber: { in: numbers },
      status: { in: ["SCHEDULED", "CLEARED"] },
      // Two customers of one bank can hold the same number; one customer cannot.
      ...(contractId ? { contractId } : {}),
    },
  });
  if (found > 0) throw new ChequeRuleError("duplicateCheque");
}

/** Enter cheques DrivenX has written. Any already dated today or earlier are costed now. */
export async function issueCheques(input: NewIssuedCheque, options: Options) {
  const { bankName, cheques, seriesId } = papers(input);
  const partyName = input.partyName.trim();
  const description = input.description.trim();
  if (!partyName || !description || input.amountFils <= 0n) throw new ChequeRuleError("invalidCheque");

  const { cost } = input;
  const amounts = expenseAmounts(input.amountFils, cost?.vatBasisPoints ?? 0, input.vatIncluded);

  return prisma.$transaction(
    async (tx) => {
      // Checked now rather than on the cheque's date, when nobody is there to put it right.
      const target = cost ? await expenseTarget(tx, cost) : null;
      await refuseDuplicates(tx, "ISSUED", bankName, cheques.map((cheque) => cheque.chequeNumber));

      let posted = 0;
      for (const cheque of cheques) {
        const created = await tx.cheque.create({
          data: {
            direction: "ISSUED",
            chequeNumber: cheque.chequeNumber,
            chequeDate: toDbDate(cheque.chequeDate),
            bankName,
            seriesId,
            partyName,
            description,
            amountFils: amounts.grossFils,
            createdById: options.actorId,
            ...(cost && target
              ? {
                  category: cost.category,
                  allocation: cost.allocation,
                  vatBasisPoints: cost.vatBasisPoints,
                  netFils: amounts.netFils,
                  vehicleId: target.vehicleId,
                  contractId: target.contractId,
                }
              : {}),
          },
        });
        if (await postCost(tx, created.id, options.today)) posted += 1;
      }
      return { count: cheques.length, posted };
    },
    { timeout: 30_000 },
  );
}

/** Enter cheques a customer has handed over against a contract. */
export async function receiveCheques(input: NewReceivedCheque, options: Options) {
  const { bankName, cheques, seriesId } = papers(input);
  if (input.amountFils <= 0n) throw new ChequeRuleError("invalidCheque");

  return prisma.$transaction(async (tx) => {
    const contract = await tx.contract.findFirst({
      // A draft too: cheques are usually handed over when the contract is signed.
      where: { id: input.contractId, deletedAt: null, status: { in: ["DRAFT", "ACTIVE", "OVERDUE"] } },
      select: { id: true, vehicleId: true, customer: { select: { fullName: true } } },
    });
    if (!contract) throw new ChequeRuleError("contractNotFound");
    await refuseDuplicates(tx, "RECEIVED", bankName, cheques.map((cheque) => cheque.chequeNumber), contract.id);

    for (const cheque of cheques) {
      await tx.cheque.create({
        data: {
          direction: "RECEIVED",
          chequeNumber: cheque.chequeNumber,
          chequeDate: toDbDate(cheque.chequeDate),
          bankName,
          seriesId,
          partyName: contract.customer.fullName,
          amountFils: input.amountFils,
          contractId: contract.id,
          vehicleId: contract.vehicleId,
          createdById: options.actorId,
        },
      });
    }
    return { count: cheques.length };
  });
}

/** Locked, so the nightly job and somebody at the screen cannot both act on one cheque. */
async function lockCheque(tx: Tx, chequeId: string) {
  await tx.$queryRaw`SELECT id FROM cheques WHERE id = ${chequeId} FOR UPDATE`;
  return tx.cheque.findUnique({ where: { id: chequeId } });
}

/** Turn an issued cheque into its expense, if its day has come and it has not been yet. */
async function postCost(tx: Tx, chequeId: string, today: IsoDate): Promise<boolean> {
  const cheque = await lockCheque(tx, chequeId);
  if (!cheque || cheque.status !== "SCHEDULED" || cheque.expenseId) return false;
  if (!cheque.category || !cheque.allocation || cheque.netFils === null) return false;

  const chequeDate = fromDbDate(cheque.chequeDate);
  if (chequeDate > today) return false;

  const expense = await recordExpense(
    {
      category: cheque.category,
      allocation: cheque.allocation,
      vehicleId: cheque.vehicleId,
      contractId: cheque.contractId,
      incurredOn: chequeDate,
      description: cheque.description ?? cheque.partyName,
      supplierName: cheque.partyName,
      referenceNumber: cheque.chequeNumber,
      netFils: cheque.netFils,
      vatFils: cheque.amountFils - cheque.netFils,
      vatBasisPoints: cheque.vatBasisPoints ?? 0,
      paymentMethod: "CHEQUE",
      // The bank pays it whether or not the car has since left the fleet.
      allowArchived: true,
    },
    cheque.createdById,
    tx,
  );
  await tx.cheque.update({ where: { id: cheque.id }, data: { expenseId: expense.id } });
  return true;
}

/** Cost every issued cheque whose date has come. Nightly, and safe to run twice. */
export async function postDueCheques(today: IsoDate): Promise<number> {
  const due = await prisma.cheque.findMany({
    where: {
      direction: "ISSUED",
      status: "SCHEDULED",
      category: { not: null },
      expenseId: null,
      chequeDate: { lte: toDbDate(today) },
    },
    orderBy: { chequeDate: "asc" },
    select: { id: true },
  });

  let posted = 0;
  for (const { id } of due) {
    if (await prisma.$transaction((tx) => postCost(tx, id, today))) posted += 1;
  }
  return posted;
}

/**
 * Say what became of a cheque. Final: a returned cheque that is replaced is a new cheque.
 *
 * The bank cannot clear or return a cheque before its date, but one can be cancelled at
 * any time.
 */
export async function settleCheque(
  chequeId: string,
  outcome: ChequeOutcome,
  options: Options & { settledOn: IsoDate; direction: ChequeDirection },
): Promise<void> {
  if (options.settledOn > options.today) throw new ChequeRuleError("settledInFuture");

  await prisma.$transaction(
    async (tx) => {
      const cheque = await lockCheque(tx, chequeId);
      // The direction decides who may do this, so it is checked rather than assumed.
      if (!cheque || cheque.direction !== options.direction) throw new ChequeRuleError("chequeNotFound");
      if (cheque.status !== "SCHEDULED") throw new ChequeRuleError("alreadySettled");
      if (outcome !== "CANCELLED" && options.settledOn < fromDbDate(cheque.chequeDate)) {
        throw new ChequeRuleError("notYetDated");
      }

      let paymentId: string | null = null;
      if (outcome === "CLEARED") {
        if (cheque.direction === "ISSUED") {
          await postCost(tx, cheque.id, options.today);
        } else if (cheque.contractId) {
          const payment = await recordPayment(
            cheque.contractId,
            {
              amountFils: cheque.amountFils,
              receivedOn: options.settledOn,
              method: "CHEQUE",
              reference: cheque.chequeNumber,
            },
            { actorId: options.actorId, today: options.today },
            tx,
          );
          paymentId = payment.paymentId;
        }
      } else if (cheque.expenseId) {
        await reverseExpense(tx, cheque.expenseId);
      }

      await tx.cheque.update({
        where: { id: cheque.id },
        data: { status: outcome, settledOn: toDbDate(options.settledOn), ...(paymentId ? { paymentId } : {}) },
      });
    },
    { timeout: 30_000 },
  );
}

const WITH_LINKS = {
  vehicle: { select: { id: true, plateCode: true, plateNumber: true } },
  contract: { select: { id: true, number: true } },
} as const;

/** Cheques still waiting, soonest first, and the last few that were settled. */
export async function listCheques(direction: ChequeDirection, options: { settled?: number } = {}) {
  const [waiting, settled] = await Promise.all([
    prisma.cheque.findMany({
      where: { direction, status: "SCHEDULED" },
      orderBy: [{ chequeDate: "asc" }, { chequeNumber: "asc" }],
      include: WITH_LINKS,
    }),
    prisma.cheque.findMany({
      where: { direction, status: { not: "SCHEDULED" } },
      orderBy: [{ settledOn: "desc" }, { updatedAt: "desc" }],
      take: options.settled ?? 50,
      include: WITH_LINKS,
    }),
  ]);
  return { waiting, settled };
}

/** Waiting cheques dated up to `days` from today, for the nightly reminders. */
export async function chequesComingUp(today: IsoDate, days: number) {
  return prisma.cheque.findMany({
    where: { status: "SCHEDULED", chequeDate: { lte: toDbDate(addDays(today, days)) } },
    orderBy: { chequeDate: "asc" },
    include: { contract: { select: { number: true } } },
  });
}

