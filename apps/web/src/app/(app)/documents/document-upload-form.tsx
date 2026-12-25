"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import { Alert } from "@/components/alert";
import { Field, SubmitButton } from "@/components/form";
import { useKeptForm } from "@/components/use-kept-form";

import type { DocumentFormState } from "./actions";

export interface CategoryOption {
  id: string;
  label: string;
  requiresExpiry: boolean;
  /** A card, with a back to photograph. */
  twoSides: boolean;
  /** A driving licence, which may be from another country. */
  asksCountry: boolean;
}

export interface CountryOption {
  code: string;
  name: string;
}

export function DocumentUploadForm({
  action,
  categories,
  countries,
  limitMb,
}: {
  action: (state: DocumentFormState, formData: FormData) => Promise<DocumentFormState>;
  categories: CategoryOption[];
  countries: CountryOption[];
  limitMb: number;
}) {
  const { state, pending, version, form } = useKeptForm<DocumentFormState>(action);
  const t = useTranslations("documents.form");
  const [categoryId, setCategoryId] = useState("");

  // Marking the expiry field required follows the chosen type, so the rule is visible
  // before submitting rather than explained afterwards by a rejection.
  const chosen = categories.find((category) => category.id === categoryId);
  const requiresExpiry = chosen?.requiresExpiry;

  return (
    <form {...form}>
      {state.error ? <Alert tone="error">{state.error}</Alert> : null}
      {state.success ? <Alert tone="success">{state.success}</Alert> : null}

      <div
        key={version}
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 16,
        }}
      >
        <div className="field">
          <label htmlFor="categoryId">
            {t("category")}
            <span aria-hidden="true"> *</span>
          </label>
          <select
            id="categoryId"
            name="categoryId"
            required
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            <option value="" disabled>
              {t("chooseCategory")}
            </option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.label}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="file">
            {t(chosen?.twoSides ? "fileFront" : "file")}
            <span aria-hidden="true"> *</span>
          </label>
          <input
            id="file"
            name="file"
            type="file"
            required
            accept="application/pdf,image/jpeg,image/png,image/webp,image/heic"
            aria-describedby="file-hint"
          />
          <span className="field-hint" id="file-hint">
            {t("fileHint", { limitMb })}
          </span>
        </div>

        {chosen?.twoSides ? (
          <div className="field">
            <label htmlFor="backFile">{t("backFile")}</label>
            <input
              id="backFile"
              name="backFile"
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp,image/heic"
              aria-describedby="back-file-hint"
            />
            <span className="field-hint" id="back-file-hint">
              {t("backFileHint")}
            </span>
          </div>
        ) : null}

        {chosen?.asksCountry ? (
          <div className="field">
            <label htmlFor="issuingCountry">{t("issuingCountry")}</label>
            <select id="issuingCountry" name="issuingCountry" defaultValue="">
              <option value="">{t("chooseCountry")}</option>
              {countries.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <Field label={t("documentNumber")} name="documentNumber" dir="ltr" autoComplete="off" />
        <Field label={t("issueDate")} name="issueDate" type="date" dir="ltr" />
        <Field
          label={t("expiryDate")}
          name="expiryDate"
          type="date"
          dir="ltr"
          required={requiresExpiry}
        />
      </div>

      <SubmitButton busy={pending} pendingLabel={t("submitting")}>{t("submit")}</SubmitButton>
    </form>
  );
}
