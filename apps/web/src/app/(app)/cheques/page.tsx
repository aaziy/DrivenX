import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";

import { addDays, businessDate, Money, type ChequeDirection } from "@drivenx/core";
import { listCheques, prisma } from "@drivenx/db";

import { requireUser } from "@/lib/auth";

import { receiveChequesAction, settleChequeAction } from "./actions";
import { ReceiveChequesForm, SettleForm } from "./forms";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cheques");
  return { title: `${t("title")} · DrivenX` };
}

type Cheque = Awaited<ReturnType<typeof listCheques>>["waiting"][number];

/**
 * Cheques waiting for their date, in both directions (client, 2026-12-26).
 *
 * Two lists because they are two jobs: making sure the money is in the account, and
 * getting the cheque to the bank. Each is shown only to people who may see that side.
 */
export default async function ChequesPage() {
  const principal = await requireUser();
  const can = (key: Parameters<typeof principal.permissions.has>[0]) => principal.permissions.has(key);
  if (!can("expense.view") && !can("payment.view")) forbidden();

  const today = businessDate(new Date());
  const [t, issued, received, contracts] = await Promise.all([
    getTranslations("cheques"),
    can("expense.view") ? listCheques("ISSUED") : null,
    can("payment.view") ? listCheques("RECEIVED") : null,
    can("payment.record")
      ? prisma.contract.findMany({
          where: { deletedAt: null, status: { in: ["DRAFT", "ACTIVE", "OVERDUE"] } },
          orderBy: { number: "asc" },
          select: { id: true, number: true, customer: { select: { fullName: true } } },
        })
      : [],
  ]);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{t("title")}</h1>
          <p className="page-subtitle">{t("subtitle")}</p>
        </div>
      </div>

      <div className="page-body stack">
        {issued ? (
          <ChequeCard direction="ISSUED" {...issued} today={today} canSettle={can("expense.manage")}>
            {can("expense.manage") ? (
              <p className="field-hint">
                {t("issued.howTo")} <Link href="/expenses">{t("issued.link")}</Link>
              </p>
            ) : null}
          </ChequeCard>
        ) : null}

        {received ? (
          <ChequeCard direction="RECEIVED" {...received} today={today} canSettle={can("payment.record")}>
            <p className="field-hint">{t("received.hint")}</p>
          </ChequeCard>
        ) : null}

        {can("payment.record") ? (
          <section className="card">
            <div className="card-header">
              <h2>{t("received.addTitle")}</h2>
            </div>
            <div className="card-body">
              <ReceiveChequesForm
                action={receiveChequesAction}
                today={today}
                contracts={contracts.map((contract) => ({
                  id: contract.id,
                  label: `${contract.number} · ${contract.customer.fullName}`,
                }))}
              />
            </div>
          </section>
        ) : null}
      </div>
    </>
  );
}

async function ChequeCard({
  direction,
  waiting,
  settled,
  today,
  canSettle,
  children,
}: {
  direction: ChequeDirection;
  waiting: Cheque[];
  settled: Cheque[];
  today: string;
  canSettle: boolean;
  children: React.ReactNode;
}) {
  const [t, format] = await Promise.all([getTranslations("cheques"), getFormatter()]);
  const side = direction === "ISSUED" ? "issued" : "received";
  const day = (date: Date) => format.dateTime(date, { dateStyle: "medium", timeZone: "UTC" });
  const amount = (fils: bigint) => Money.format(fils, { currency: null });

  const horizon = addDays(today, 30);
  const soon = waiting.filter((cheque) => businessDate(cheque.chequeDate) <= horizon);
  const soonTotal = soon.reduce((sum, cheque) => sum + cheque.amountFils, 0n);

  const table = (cheques: Cheque[], open: boolean) => (
    <div style={{ overflowX: "auto" }}>
      <table className="data">
        <thead>
          <tr>
            <th>{t("columns.date")}</th>
            <th>{t("columns.cheque")}</th>
            <th>{t(`${side}.party`)}</th>
            <th className="numeric">{t("columns.amount")}</th>
            <th>{t("columns.status")}</th>
            {open && canSettle ? <th>{t("columns.action")}</th> : null}
          </tr>
        </thead>
        <tbody>
          {cheques.map((cheque) => {
            const date = businessDate(cheque.chequeDate);
            return (
              <tr key={cheque.id}>
                <td style={{ whiteSpace: "nowrap" }}>{day(cheque.chequeDate)}</td>
                <td>
                  <bdi dir="ltr">{cheque.chequeNumber}</bdi>
                  <span className="muted"> · {cheque.bankName}</span>
                </td>
                <td>
                  {cheque.partyName}
                  {cheque.description ? <span className="muted"> · {cheque.description}</span> : null}
                  {cheque.contract ? (
                    <>
                      {" · "}
                      <Link href={`/contracts/${cheque.contract.id}`}>{cheque.contract.number}</Link>
                    </>
                  ) : null}
                </td>
                <td className="numeric">{amount(cheque.amountFils)}</td>
                <td style={{ whiteSpace: "nowrap" }}>
                  {open ? (
                    date < today ? (
                      <span className="badge badge-danger">{t("late")}</span>
                    ) : date === today ? (
                      <span className="badge badge-warning">{t("dueToday")}</span>
                    ) : (
                      <span className="badge">{t("status.SCHEDULED")}</span>
                    )
                  ) : (
                    <>
                      <span
                        className={`badge ${cheque.status === "CLEARED" ? "badge-success" : cheque.status === "RETURNED" ? "badge-danger" : ""}`.trim()}
                      >
                        {t(`status.${cheque.status}`)}
                      </span>
                      {cheque.settledOn ? <span className="muted"> {day(cheque.settledOn)}</span> : null}
                    </>
                  )}
                </td>
                {open && canSettle ? (
                  <td>
                    <SettleForm
                      action={settleChequeAction.bind(null, cheque.id, direction)}
                      chequeNumber={cheque.chequeNumber}
                      dated={date <= today}
                      today={today}
                    />
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <section className="card" aria-label={t(`${side}.title`)}>
      <div className="card-header">
        <h2>{t(`${side}.title`)}</h2>
        {soon.length > 0 ? (
          <span className="muted">{t("soon", { count: soon.length, total: amount(soonTotal) })}</span>
        ) : null}
      </div>
      {waiting.length > 0 ? table(waiting, true) : null}
      <div className="card-body">
        {waiting.length === 0 ? <p className="muted">{t(`${side}.none`)}</p> : null}
        {children}
        {settled.length > 0 ? (
          <details>
            <summary>{t("history", { count: settled.length })}</summary>
            {table(settled, false)}
          </details>
        ) : null}
      </div>
    </section>
  );
}
