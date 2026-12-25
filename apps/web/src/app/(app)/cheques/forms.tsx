"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";

import { CHEQUE_OUTCOMES, MAX_CHEQUES_IN_SERIES } from "@drivenx/core";

import { Alert } from "@/components/alert";
import { Field, SubmitButton } from "@/components/form";
import { useKeptForm } from "@/components/use-kept-form";

import { EveryMonths } from "../expenses/expense-form";
import type { ChequeFormState } from "./actions";

type Action = (state: ChequeFormState, formData: FormData) => Promise<ChequeFormState>;

interface Choices {
  today: string;
  contracts: Array<{ id: string; label: string }>;
}

/** Cheques a customer has handed over, usually a year of them at once. */
export function ReceiveChequesForm({ action, ...choices }: Choices & { action: Action }) {
  const { state, pending, version, form } = useKeptForm<ChequeFormState>(action);
  const t = useTranslations("cheques");

  return (
    <form {...form}>
      <ReceivedFields key={version} {...choices} />
      {state.error ? <Alert tone="error">{state.error}</Alert> : null}
      {state.success ? <Alert tone="success">{state.success}</Alert> : null}
      <SubmitButton busy={pending} pendingLabel={t("saving")}>
        {t("received.add")}
      </SubmitButton>
    </form>
  );
}

function ReceivedFields({ today, contracts }: Choices) {
  const t = useTranslations("cheques.form");
  const [count, setCount] = useState("1");

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 }}>
      <div className="field">
        <label htmlFor="contractId">{t("contract")}</label>
        <select id="contractId" name="contractId" defaultValue="">
          <option value="">{t("chooseContract")}</option>
          {contracts.map((contract) => (
            <option key={contract.id} value={contract.id}>
              {contract.label}
            </option>
          ))}
        </select>
      </div>
      <Field label={t("chequeNumber")} name="chequeNumber" dir="ltr" required />
      <Field label={t("bankName")} name="bankName" required />
      <Field label={t("chequeDate")} name="chequeDate" type="date" dir="ltr" required defaultValue={today} />
      <Field label={t("amount")} name="amount" dir="ltr" required hint={t("amountHint")} />
      <div className="field">
        <label htmlFor="count">{t("count")}</label>
        <input
          id="count"
          name="count"
          type="number"
          dir="ltr"
          min={1}
          max={MAX_CHEQUES_IN_SERIES}
          value={count}
          onChange={(event) => setCount(event.target.value)}
        />
      </div>
      {Number(count) > 1 ? <EveryMonths /> : null}
    </div>
  );
}

/** Says what became of one cheque. Folded away, because the answer is final. */
export function SettleForm({
  action,
  chequeNumber,
  dated,
  today,
}: {
  action: Action;
  chequeNumber: string;
  /** Its day has come, so the bank can have cleared or returned it. */
  dated: boolean;
  today: string;
}) {
  const [state, formAction] = useActionState<ChequeFormState, FormData>(action, {});
  const [open, setOpen] = useState(false);
  const t = useTranslations("cheques");

  if (!open) {
    return (
      <button
        type="button"
        className="btn-link"
        aria-label={t("updateNumber", { number: chequeNumber })}
        onClick={() => setOpen(true)}
      >
        {t("update")}
      </button>
    );
  }

  return (
    <form action={formAction} className="row" style={{ gap: 6, alignItems: "center", flexWrap: "wrap" }}>
      <select name="outcome" aria-label={t("outcome")} defaultValue={dated ? "CLEARED" : "CANCELLED"}>
        {(dated ? CHEQUE_OUTCOMES : (["CANCELLED"] as const)).map((outcome) => (
          <option key={outcome} value={outcome}>
            {t(`status.${outcome}`)}
          </option>
        ))}
      </select>
      <input name="settledOn" type="date" dir="ltr" aria-label={t("settledOn")} defaultValue={today} max={today} />
      <SubmitButton variant="secondary" pendingLabel={t("saving")}>
        {t("save")}
      </SubmitButton>
      {state.error ? (
        <span className="field-error" role="alert">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}
