"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import {
  defaultVatBasisPoints,
  EXPENSE_ALLOCATIONS,
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  expenseAmounts,
  MAX_CHEQUES_IN_SERIES,
  Money,
  type ExpenseAllocation,
  type ExpenseCategory,
  type ExpensePaymentMethod,
} from "@drivenx/core";

import { Alert } from "@/components/alert";
import { Field, SubmitButton } from "@/components/form";
import { useKeptForm } from "@/components/use-kept-form";

import type { ExpenseFormState, recordExpenseAction } from "./actions";
import { VAT_CHOICES, VAT_ON_AMOUNT, type VatChoice } from "./vat";

const GRID = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
  gap: 12,
} as const;

interface Choices {
  today: string;
  vehicles: Array<{ id: string; label: string }>;
  contracts: Array<{ id: string; label: string }>;
}

/** Recording a cost, or the cheques that will pay for one. */
export function ExpenseForm({ action, ...choices }: Choices & { action: typeof recordExpenseAction }) {
  const { state, pending, version, form } = useKeptForm<ExpenseFormState>(action);
  const t = useTranslations("expenses");

  return (
    <form {...form}>
      <ExpenseFields key={version} {...choices} />
      {state.error ? <Alert tone="error">{state.error}</Alert> : null}
      {state.success ? <Alert tone="success">{state.success}</Alert> : null}
      <SubmitButton busy={pending} pendingLabel={t("adding")}>
        {t("add")}
      </SubmitButton>
    </form>
  );
}

/**
 * The form asks for a car or a contract only when the allocation needs one, because a
 * field that is sometimes meaningless is a field people fill in anyway, and an overhead
 * with a car against it is the one thing the allocation exists to prevent. Cheque details
 * appear only for a cheque, for the same reason.
 *
 * The VAT box follows the kind as it changes: a registration fee carries none and fuel
 * carries five per cent, which is right far more often than whatever was chosen last.
 */
function ExpenseFields({ today, vehicles, contracts }: Choices) {
  const t = useTranslations("expenses");
  const [category, setCategory] = useState<ExpenseCategory>("FUEL");
  const [allocation, setAllocation] = useState<ExpenseAllocation>("VEHICLE");
  const [method, setMethod] = useState<ExpensePaymentMethod>("CASH");
  const [vat, setVat] = useState<VatChoice>("ADDED");
  const [amount, setAmount] = useState("");
  const [count, setCount] = useState("1");
  const [trackOnly, setTrackOnly] = useState(false);

  const cheque = method === "CHEQUE";
  const costed = !(cheque && trackOnly);

  return (
    <>
      <div style={GRID}>
        {costed ? (
          <>
            <div className="field">
              <label htmlFor="category">{t("form.category")}</label>
              <select
                id="category"
                name="category"
                value={category}
                onChange={(event) => {
                  const next = event.target.value as ExpenseCategory;
                  setCategory(next);
                  if (defaultVatBasisPoints(next) === 0) setVat("NONE");
                  else if (vat === "NONE") setVat("ADDED");
                }}
              >
                {EXPENSE_CATEGORIES.map((value) => (
                  <option key={value} value={value}>
                    {t(`categories.${value}`)}
                  </option>
                ))}
              </select>
              {category === "INSURANCE" ? <span className="field-hint">{t("form.insuranceHint")}</span> : null}
            </div>

            <div className="field">
              <label htmlFor="allocation">{t("form.allocation")}</label>
              <select
                id="allocation"
                name="allocation"
                value={allocation}
                onChange={(event) => setAllocation(event.target.value as ExpenseAllocation)}
              >
                {EXPENSE_ALLOCATIONS.map((value) => (
                  <option key={value} value={value}>
                    {t(`allocations.${value}`)}
                  </option>
                ))}
              </select>
            </div>

            {allocation === "VEHICLE" ? (
              <Choice name="vehicleId" label={t("form.vehicle")} empty={t("form.chooseVehicle")} options={vehicles} />
            ) : null}
            {allocation === "CONTRACT" ? (
              <Choice
                name="contractId"
                label={t("form.contract")}
                empty={t("form.chooseContract")}
                options={contracts}
              />
            ) : null}
          </>
        ) : null}

        {cheque ? null : (
          <>
            <Field label={t("form.incurredOn")} name="incurredOn" type="date" dir="ltr" required defaultValue={today} />
            <Field label={t("form.incurredTime")} name="incurredTime" type="time" dir="ltr" />
          </>
        )}

        <div className="field">
          <label htmlFor="amount">
            {cheque ? t("form.amountEach") : t("form.amount")}
            <span aria-hidden="true"> *</span>
          </label>
          <input
            id="amount"
            name="amount"
            dir="ltr"
            inputMode="decimal"
            required
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>
        {costed ? (
          <div className="field">
            <label htmlFor="vat">{t("form.vat")}</label>
            <select id="vat" name="vat" value={vat} onChange={(event) => setVat(event.target.value as VatChoice)}>
              {VAT_CHOICES.map((value) => (
                <option key={value} value={value}>
                  {t(`vatChoices.${value}`)}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className="field">
          <label htmlFor="paymentMethod">{t("form.method")}</label>
          <select
            id="paymentMethod"
            name="paymentMethod"
            value={method}
            onChange={(event) => setMethod(event.target.value as ExpensePaymentMethod)}
          >
            {EXPENSE_PAYMENT_METHODS.map((value) => (
              <option key={value} value={value}>
                {t(`methods.${value}`)}
              </option>
            ))}
          </select>
        </div>

        <Field label={t("form.supplier")} name="supplierName" required={cheque} />
        {cheque ? null : <Field label={t("form.reference")} name="referenceNumber" dir="ltr" />}
      </div>

      {cheque ? (
        <fieldset className="field" style={{ border: 0, padding: 0, margin: "0 0 16px" }}>
          <legend className="field-label">{t("form.chequeTitle")}</legend>
          <div style={GRID}>
            <Field label={t("form.chequeNumber")} name="chequeNumber" dir="ltr" required />
            <Field label={t("form.bankName")} name="bankName" required />
            <Field label={t("form.chequeDate")} name="chequeDate" type="date" dir="ltr" required defaultValue={today} />
            <div className="field">
              <label htmlFor="count">{t("form.count")}</label>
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
          <label className="row" style={{ gap: 8, alignItems: "center" }}>
            <input
              type="checkbox"
              name="trackOnly"
              checked={trackOnly}
              onChange={(event) => setTrackOnly(event.target.checked)}
            />
            {t("form.trackOnly")}
          </label>
          <span className="field-hint">{trackOnly ? t("form.trackOnlyHint") : t("form.chequeHint")}</span>
        </fieldset>
      ) : null}

      <div className="field">
        <label htmlFor="description">{t("form.description")}</label>
        <input id="description" name="description" required />
      </div>

      {costed ? <Split amount={amount} vat={vat} /> : null}
    </>
  );
}

function Choice({
  name,
  label,
  empty,
  options,
}: {
  name: string;
  label: string;
  empty: string;
  options: Array<{ id: string; label: string }>;
}) {
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <select id={name} name={name} defaultValue="">
        <option value="">{empty}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** How far apart the cheques of a series are. Shared with the customer cheque form. */
export function EveryMonths() {
  const t = useTranslations("cheques.every");
  return (
    <div className="field">
      <label htmlFor="everyMonths">{t("label")}</label>
      <select id="everyMonths" name="everyMonths" defaultValue="1">
        {(["1", "2", "3", "6", "12"] as const).map((months) => (
          <option key={months} value={months}>
            {t(`months.${months}`)}
          </option>
        ))}
      </select>
    </div>
  );
}

/** What the typed amount comes to, so "included" and "on top" can be told apart before saving. */
function Split({ amount, vat }: { amount: string; vat: VatChoice }) {
  const t = useTranslations("expenses");
  let typed: bigint;
  try {
    typed = Money.parse(amount);
  } catch {
    return null;
  }
  if (typed <= 0n) return null;

  const { basisPoints, included } = VAT_ON_AMOUNT[vat];
  const split = expenseAmounts(typed, basisPoints, included);
  const format = (fils: bigint) => Money.format(fils, { currency: null });
  return (
    <p className="muted" aria-live="polite">
      {t("split", { net: format(split.netFils), vat: format(split.vatFils), paid: format(split.grossFils) })}
    </p>
  );
}
