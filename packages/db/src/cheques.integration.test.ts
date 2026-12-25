/**
 * Cheques against a real database (client, 2026-12-26).
 *
 * The rule worth the most: a cheque is not money until its day, or until the bank clears
 * it, and one that never paid leaves nothing behind in any month's figures.
 */

import { beforeEach, describe, expect, it } from "vitest";

import { Money } from "@drivenx/core";

import {
  issueCheques,
  listCheques,
  postDueCheques,
  receiveCheques,
  settleCheque,
  type NewIssuedCheque,
} from "./cheques";
import { activateContract, createContract } from "./contracts";
import { listExpenses } from "./expenses";
import { createVehicle } from "./fleet";
import { prisma } from "./index";
import { reconcile } from "./reconcile";
import { withIdentity } from "./testing";

const aed = (value: string) => Money.parse(value);
const TODAY = "2026-07-10";
const at = (today: string) => ({ actorId: null, today });

let serial = 0;
let vehicleId: string;
let contractId: string;

const rent = (overrides: Partial<NewIssuedCheque> = {}): NewIssuedCheque => ({
  chequeNumber: "000101",
  bankName: "Emirates NBD",
  chequeDate: "2026-08-01",
  partyName: "Business Bay Properties",
  description: "Office rent",
  amountFils: aed("10500"),
  vatIncluded: true,
  cost: { category: "OFFICE_RENT", allocation: "COMPANY", vatBasisPoints: 500 },
  ...overrides,
});

const received = (overrides = {}) => ({
  contractId,
  chequeNumber: "700001",
  bankName: "ADCB",
  chequeDate: "2026-07-01",
  amountFils: aed("3150"),
  ...overrides,
});

const waiting = async (direction: "ISSUED" | "RECEIVED") => (await listCheques(direction)).waiting;
const costIn = async (periodMonth: number) =>
  (await prisma.ledgerEntry.aggregate({ where: { direction: "COST", periodMonth }, _sum: { amountFils: true } }))._sum
    .amountFils ?? 0n;

beforeEach(async () => {
  serial += 1;
  const customerId = await withIdentity(
    (
      await prisma.customer.create({
        data: { code: `CUS-Q${Date.now()}${serial}`, fullName: "Noura Ali", mobile: "+971501234572" },
      })
    ).id,
  );
  vehicleId = (
    await createVehicle(
      {
        make: "Honda",
        model: "Accord",
        year: 2025,
        plateEmirate: "DUBAI",
        plateCode: "Q",
        plateNumber: String(72000 + serial),
        vin: `JHMCHQ${String(serial).padStart(11, "0")}`,
        currentMileageKm: 5_000,
        ownershipType: "COMPANY_OWNED",
      },
      null,
    )
  ).id;
  const draft = await createContract(
    {
      customerId,
      vehicleId,
      type: "LONG_TERM_RENTAL",
      startDate: "2026-07-01",
      durationMonths: 12,
      monthlyRentalFils: aed("3000"),
    },
    null,
  );
  await activateContract(draft.id, at("2026-07-01"));
  contractId = draft.id;
});

describe("a cheque DrivenX writes", () => {
  it("costs nothing until its date, then its net in that month, once", async () => {
    await issueCheques(rent(), at(TODAY));
    expect(await postDueCheques("2026-07-31")).toBe(0);
    expect(await listExpenses()).toHaveLength(0);

    expect(await postDueCheques("2026-08-01")).toBe(1);
    expect(await postDueCheques("2026-08-01")).toBe(0);

    const [expense] = await listExpenses();
    expect(expense).toMatchObject({
      category: "OFFICE_RENT",
      paymentMethod: "CHEQUE",
      referenceNumber: "000101",
      netFils: aed("10000"),
      vatFils: aed("500"),
      grossFils: aed("10500"),
    });
    expect(await costIn(202608)).toBe(aed("10000"));
    expect(await reconcile()).toEqual([]);
  });

  it("lands on its own date when the job runs late", async () => {
    await issueCheques(rent({ chequeDate: "2026-07-31" }), at(TODAY));
    await postDueCheques("2026-08-03");
    expect(await costIn(202607)).toBe(aed("10000"));
    expect(await costIn(202608)).toBe(0n);
  });

  it("is a cost at once when it is dated today", async () => {
    expect(await issueCheques(rent({ chequeDate: TODAY }), at(TODAY))).toEqual({ count: 1, posted: 1 });
    expect(await listExpenses()).toHaveLength(1);
  });

  it("writes a year of rent in one go", async () => {
    await issueCheques(rent({ count: 12 }), at(TODAY));
    const cheques = await waiting("ISSUED");
    expect(cheques).toHaveLength(12);
    expect(cheques.at(-1)).toMatchObject({
      chequeNumber: "000112",
      chequeDate: new Date("2027-07-01T00:00:00Z"),
      amountFils: aed("10500"),
    });
    expect(new Set(cheques.map((cheque) => cheque.seriesId)).size).toBe(1);
  });

  it("never counts when cancelled before its date", async () => {
    await issueCheques(rent(), at(TODAY));
    const [cheque] = await waiting("ISSUED");
    await settleCheque(cheque!.id, "CANCELLED", { ...at(TODAY), settledOn: TODAY, direction: "ISSUED" });
    expect(await postDueCheques("2026-09-01")).toBe(0);
    expect(await costIn(202608)).toBe(0n);
  });

  it("leaves nothing in the month it was counted in when the bank returns it", async () => {
    await issueCheques(rent({ chequeDate: "2026-07-31" }), at(TODAY));
    await postDueCheques("2026-07-31");
    const [cheque] = await waiting("ISSUED");
    await settleCheque(cheque!.id, "RETURNED", { ...at("2026-08-04"), settledOn: "2026-08-04", direction: "ISSUED" });

    expect(await costIn(202607)).toBe(0n);
    expect(await costIn(202608)).toBe(0n);
    expect(await listExpenses()).toHaveLength(0);
    // Reversed, not erased: both entries are still there to be read.
    expect(await prisma.ledgerEntry.count({ where: { category: "cost.office_rent" } })).toBe(2);
    expect(await reconcile()).toEqual([]);
  });

  it("only follows the cheque when the cost is already counted elsewhere", async () => {
    await issueCheques(rent({ chequeDate: TODAY, cost: null }), at(TODAY));
    const [cheque] = await waiting("ISSUED");
    expect(cheque!.amountFils).toBe(aed("10500"));
    await settleCheque(cheque!.id, "CLEARED", { ...at(TODAY), settledOn: TODAY, direction: "ISSUED" });
    expect(await listExpenses()).toHaveLength(0);
  });

  it("is still counted if its car has left the fleet by then", async () => {
    await issueCheques(
      rent({ cost: { category: "RECOVERY", allocation: "VEHICLE", vehicleId, vatBasisPoints: 500 } }),
      at(TODAY),
    );
    await prisma.vehicle.update({ where: { id: vehicleId }, data: { deletedAt: new Date() } });
    expect(await postDueCheques("2026-08-01")).toBe(1);
  });

  it("refuses the same cheque twice, but takes one re-entered after a cancellation", async () => {
    await issueCheques(rent(), at(TODAY));
    await expect(issueCheques(rent({ bankName: "emirates nbd" }), at(TODAY))).rejects.toMatchObject({
      code: "duplicateCheque",
    });
    const [cheque] = await waiting("ISSUED");
    await settleCheque(cheque!.id, "CANCELLED", { ...at(TODAY), settledOn: TODAY, direction: "ISSUED" });
    await expect(issueCheques(rent(), at(TODAY))).resolves.toMatchObject({ count: 1 });
  });

  it("saves none of a series when one is refused, or when it has no car to charge", async () => {
    await issueCheques(rent({ chequeNumber: "000103" }), at(TODAY));
    await expect(issueCheques(rent({ count: 5 }), at(TODAY))).rejects.toMatchObject({ code: "duplicateCheque" });
    await expect(
      issueCheques(
        rent({ chequeNumber: "9", cost: { category: "FUEL", allocation: "VEHICLE", vatBasisPoints: 500 } }),
        at(TODAY),
      ),
    ).rejects.toMatchObject({ code: "vehicleRequired" });
    expect(await waiting("ISSUED")).toHaveLength(1);
  });
});

describe("a cheque from a customer", () => {
  it("pays the contract only once it clears", async () => {
    await receiveCheques(received(), at(TODAY));
    expect(await prisma.payment.count()).toBe(0);

    const [cheque] = await waiting("RECEIVED");
    const settle = { ...at(TODAY), settledOn: "2026-07-03", direction: "RECEIVED" as const };
    await settleCheque(cheque!.id, "CLEARED", settle);

    expect(await prisma.payment.findFirstOrThrow()).toMatchObject({
      contractId,
      method: "CHEQUE",
      reference: "700001",
      amountFils: aed("3150"),
      receivedOn: new Date("2026-07-03T00:00:00Z"),
      creditFils: 0n,
    });
    const first = await prisma.installment.findFirstOrThrow({ where: { contractId }, orderBy: { dueDate: "asc" } });
    expect(first.status).toBe("PAID");

    await expect(settleCheque(cheque!.id, "CLEARED", settle)).rejects.toMatchObject({ code: "alreadySettled" });
    expect(await prisma.payment.count()).toBe(1);
    expect(await reconcile()).toEqual([]);
  });

  it("pays nothing when the bank returns it", async () => {
    await receiveCheques(received(), at(TODAY));
    const [cheque] = await waiting("RECEIVED");
    await settleCheque(cheque!.id, "RETURNED", { ...at(TODAY), settledOn: TODAY, direction: "RECEIVED" });
    expect(await prisma.payment.count()).toBe(0);
  });

  it("cannot clear before its date, or on a day that has not come", async () => {
    await receiveCheques(received({ chequeDate: "2026-08-01" }), at(TODAY));
    const [cheque] = await waiting("RECEIVED");
    await expect(
      settleCheque(cheque!.id, "CLEARED", { ...at(TODAY), settledOn: TODAY, direction: "RECEIVED" }),
    ).rejects.toMatchObject({ code: "notYetDated" });
    await expect(
      settleCheque(cheque!.id, "CLEARED", { ...at(TODAY), settledOn: "2026-08-01", direction: "RECEIVED" }),
    ).rejects.toMatchObject({ code: "settledInFuture" });
  });

  it("cannot be settled as though it were ours, which would sidestep the permission", async () => {
    await receiveCheques(received(), at(TODAY));
    const [cheque] = await waiting("RECEIVED");
    await expect(
      settleCheque(cheque!.id, "CLEARED", { ...at(TODAY), settledOn: TODAY, direction: "ISSUED" }),
    ).rejects.toMatchObject({ code: "chequeNotFound" });
  });
});
