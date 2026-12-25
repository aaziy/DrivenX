/** The nightly cheque run against a real database. */

import { describe, expect, it } from "vitest";

import { Money } from "@drivenx/core";
import { issueCheques, listExpenses, prisma } from "@drivenx/db";

import { runChequesDue } from "./cheques-due";

const night = (date: string) => runChequesDue(new Date(`${date}T02:45:00+04:00`));

describe("runChequesDue", () => {
  it("reminds at 7, 3 and 1 days, costs it on the day, then asks once whether it cleared", async () => {
    await issueCheques(
      {
        chequeNumber: "000500",
        bankName: "Emirates NBD",
        chequeDate: "2026-08-20",
        partyName: "Business Bay Properties",
        description: "Office rent",
        amountFils: Money.parse("5250"),
        vatIncluded: true,
        cost: { category: "OFFICE_RENT", allocation: "COMPANY", vatBasisPoints: 500 },
      },
      { actorId: null, today: "2026-08-01" },
    );

    const raised: string[] = [];
    for (let day = 10; day <= 24; day += 1) {
      const result = await night(`2026-08-${day}`);
      if (result.notificationsCreated > 0) raised.push(`${day}`);
      expect(result.costsPosted, `cost on ${day}`).toBe(day === 20 ? 1 : 0);
    }
    expect(raised).toEqual(["13", "17", "19", "21"]);
    expect(await listExpenses()).toHaveLength(1);

    const last = await prisma.notification.findFirstOrThrow({ where: { severity: "CRITICAL" } });
    expect(last).toMatchObject({ type: "CHEQUE_TO_PAY", entityType: "Cheque" });
    expect(last.body).toContain("000500 to Business Bay Properties");
  });
});
