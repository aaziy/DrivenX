/**
 * Expenses (P2-11, SOW §13).
 *
 * Everything DrivenX pays for that is not a supplier's monthly bill, a service, a fine or
 * a crash — and, importantly, the costs that belong to no car at all.
 *
 * The allocation is the whole design. A cost charged to a car reaches that car's
 * profitability; a cost charged to a contract reaches the customer's too; a company-wide
 * cost carries no dimensions and so reaches the month without being smeared across
 * vehicles that did not incur it. The database enforces that, because an overhead filed
 * against a car is invisible once it is in the ledger and would quietly distort every
 * per-vehicle figure from then on.
 */

import {
  allocationDimensions,
  defaultVatBasisPoints,
  expenseLedgerCategory,
  vatOn,
  type ExpenseAllocation,
  type ExpenseCategory,
  type ExpensePaymentMethod,
  type IsoDate,
} from "@drivenx/core";

import { fromDbDate, toDbDate } from "./dates";
import { prisma } from "./index";
import { postToLedger } from "./ledger";
import type { Tx } from "./tx";

export type ExpenseRuleCode =
  | "invalidExpense"
  | "vehicleRequired"
  | "contractRequired"
  | "vehicleNotFound"
  | "contractNotFound"
  | "expenseNotFound";

export class ExpenseRuleError extends Error {
  constructor(readonly code: ExpenseRuleCode) {
    super(`Expense refused: ${code}`);
    this.name = "ExpenseRuleError";
  }
}

export interface NewExpense {
  category: ExpenseCategory;
  allocation: ExpenseAllocation;
  /** Required when charging a car. */
  vehicleId?: string | null;
  /** Required when charging a contract. */
  contractId?: string | null;
  incurredOn: IsoDate;
  description: string;
  supplierName?: string | null;
  referenceNumber?: string | null;
  /** Net of VAT. */
  netFils: bigint;
  /** Left out, it follows from the category: government charges carry none. */
  vatBasisPoints?: number;
  /** Given when the amount was typed with VAT inside; otherwise worked out from the net. */
  vatFils?: bigint;
  /** HH:MM, Dubai time. */
  incurredTime?: string | null;
  paymentMethod?: ExpensePaymentMethod | null;
  notes?: string | null;
  /** For a cheque reaching its date after the car or contract it was charged to is gone. */
  allowArchived?: boolean;
}

/**
 * The car, contract and customer a cost lands on, checked to exist.
 *
 * A contract's car and customer are taken from it rather than asked for: they are facts
 * about the contract, and two places to state them is two places to disagree.
 */
export async function expenseTarget(
  tx: Tx,
  input: Pick<NewExpense, "allocation" | "vehicleId" | "contractId" | "allowArchived">,
): Promise<{ vehicleId: string | null; contractId: string | null; customerId: string | null }> {
  const needs = allocationDimensions(input.allocation);
  if (needs.needsVehicle && !input.vehicleId) throw new ExpenseRuleError("vehicleRequired");
  if (needs.needsContract && !input.contractId) throw new ExpenseRuleError("contractRequired");
  const present = input.allowArchived ? {} : { deletedAt: null };

  if (needs.needsVehicle) {
    const vehicle = await tx.vehicle.findFirst({
      where: { id: input.vehicleId as string, ...present },
      select: { id: true },
    });
    if (!vehicle) throw new ExpenseRuleError("vehicleNotFound");
    return { vehicleId: vehicle.id, contractId: null, customerId: null };
  }

  if (needs.needsContract) {
    const contract = await tx.contract.findFirst({
      where: { id: input.contractId as string, ...present },
      select: { id: true, vehicleId: true, customerId: true },
    });
    if (!contract) throw new ExpenseRuleError("contractNotFound");
    return { vehicleId: contract.vehicleId, contractId: contract.id, customerId: contract.customerId };
  }

  return { vehicleId: null, contractId: null, customerId: null };
}

/**
 * Record a cost and post it, in one transaction.
 *
 * Posted on the day it was incurred, and only the net: whatever VAT is reclaimable is
 * the FTA's, not a cost, exactly as for maintenance and supplier invoices.
 */
export async function recordExpense(input: NewExpense, actorId: string | null, within?: Tx) {
  const description = input.description.trim();
  if (!description || input.netFils < 0n) throw new ExpenseRuleError("invalidExpense");

  const vatBasisPoints = input.vatBasisPoints ?? defaultVatBasisPoints(input.category);
  const vatFils = input.vatFils ?? vatOn(input.netFils, vatBasisPoints);

  const write = async (tx: Tx) => {
    const { vehicleId, contractId, customerId } = await expenseTarget(tx, input);

    const expense = await tx.expense.create({
      data: {
        category: input.category,
        allocation: input.allocation,
        vehicleId,
        contractId,
        customerId,
        incurredOn: toDbDate(input.incurredOn),
        incurredTime: input.incurredTime || null,
        description,
        supplierName: input.supplierName?.trim() || null,
        referenceNumber: input.referenceNumber?.trim() || null,
        netFils: input.netFils,
        vatBasisPoints,
        vatFils,
        grossFils: input.netFils + vatFils,
        paymentMethod: input.paymentMethod ?? null,
        notes: input.notes?.trim() || null,
        createdById: actorId,
      },
    });

    if (expense.netFils > 0n) {
      await postToLedger(tx, {
        occurredOn: input.incurredOn,
        direction: "COST",
        category: expenseLedgerCategory(input.category),
        // Net: reclaimable VAT is the FTA's, not a cost.
        amountFils: expense.netFils,
        vehicleId,
        contractId,
        customerId,
        sourceType: "Expense",
        sourceId: expense.id,
        memo: description,
      });
    }

    return expense;
  };

  return within ? write(within) : prisma.$transaction(write);
}

/**
 * Take back an expense whose cheque was never paid.
 *
 * The ledger is append-only, so this is an opposite entry rather than a deletion (INV-7).
 * Dated the day of the original, unlike a waiver: the money never moved, so the month it
 * was counted in has to come out as though it had not been.
 */
export async function reverseExpense(tx: Tx, expenseId: string): Promise<void> {
  const expense = await tx.expense.findFirst({ where: { id: expenseId, deletedAt: null } });
  if (!expense) throw new ExpenseRuleError("expenseNotFound");
  await tx.expense.update({ where: { id: expenseId }, data: { deletedAt: new Date() } });

  const original = await tx.ledgerEntry.findFirst({ where: { sourceType: "Expense", sourceId: expenseId } });
  if (!original) return;
  await postToLedger(tx, {
    occurredOn: fromDbDate(original.occurredOn),
    direction: "COST",
    category: original.category,
    amountFils: -original.amountFils,
    vehicleId: original.vehicleId,
    contractId: original.contractId,
    customerId: original.customerId,
    sourceType: "ExpenseReversal",
    sourceId: expenseId,
    reversesId: original.id,
    memo: original.memo,
  });
}

export interface ExpenseQuery {
  from?: IsoDate;
  to?: IsoDate;
  category?: ExpenseCategory;
  allocation?: ExpenseAllocation;
  vehicleId?: string;
  take?: number;
}

export async function listExpenses(query: ExpenseQuery = {}) {
  return prisma.expense.findMany({
    where: {
      deletedAt: null,
      ...(query.category ? { category: query.category } : {}),
      ...(query.allocation ? { allocation: query.allocation } : {}),
      ...(query.vehicleId ? { vehicleId: query.vehicleId } : {}),
      ...(query.from || query.to
        ? {
            incurredOn: {
              ...(query.from ? { gte: toDbDate(query.from) } : {}),
              ...(query.to ? { lte: toDbDate(query.to) } : {}),
            },
          }
        : {}),
    },
    orderBy: [{ incurredOn: "desc" }, { incurredTime: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take: query.take ?? 200,
    include: {
      vehicle: { select: { id: true, code: true, make: true, model: true, plateCode: true, plateNumber: true } },
      contract: { select: { id: true, number: true } },
    },
  });
}

/** What each kind of expense came to over a period, for the breakdown on the screen. */
export async function expenseTotals(query: ExpenseQuery = {}) {
  const rows = await prisma.expense.groupBy({
    by: ["category"],
    where: {
      deletedAt: null,
      ...(query.allocation ? { allocation: query.allocation } : {}),
      ...(query.vehicleId ? { vehicleId: query.vehicleId } : {}),
      ...(query.from || query.to
        ? {
            incurredOn: {
              ...(query.from ? { gte: toDbDate(query.from) } : {}),
              ...(query.to ? { lte: toDbDate(query.to) } : {}),
            },
          }
        : {}),
    },
    _sum: { netFils: true },
  });

  return rows
    .map((row) => ({ category: row.category, netFils: row._sum.netFils ?? 0n }))
    .sort((a, b) => (b.netFils > a.netFils ? 1 : b.netFils < a.netFils ? -1 : 0));
}
