"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import { toArabicName } from "@drivenx/core/names";

import { Alert } from "@/components/alert";
import { Field, SubmitButton } from "@/components/form";
import { useKeptForm } from "@/components/use-kept-form";

import type { CountryOption } from "../documents/document-upload-form";
import type { CustomerFormState } from "./actions";
import { IdentityFields } from "./identity-fields";

export interface CustomerDefaults {
  firstName: string;
  lastName: string;
  firstNameAr: string;
  lastNameAr: string;
  mobile: string;
  email: string;
  dateOfBirth: string;
  nationality: string;
  addressLine: string;
  city: string;
  emergencyName: string;
  emergencyPhone: string;
  notes: string;
}

/**
 * A name in English with its Arabic beside it. The Arabic follows the English as it is
 * typed until staff write their own; clearing theirs hands it back.
 */
function NamePair({ part, defaults }: { part: "firstName" | "lastName"; defaults?: CustomerDefaults }) {
  const t = useTranslations("customers.form");
  const [english, setEnglish] = useState(defaults?.[part] ?? "");
  const saved = defaults?.[`${part}Ar`] ?? "";
  const [own, setOwn] = useState<string | null>(saved && saved !== toArabicName(english) ? saved : null);

  return (
    <>
      <div className="field">
        <label htmlFor={part}>
          {t(part)}
          <span aria-hidden="true"> *</span>
        </label>
        <input
          id={part}
          name={part}
          required
          dir="ltr"
          autoComplete="off"
          value={english}
          onChange={(event) => setEnglish(event.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor={`${part}Ar`}>{t(`${part}Ar`)}</label>
        <input
          id={`${part}Ar`}
          name={`${part}Ar`}
          dir="rtl"
          lang="ar"
          autoComplete="off"
          value={own ?? toArabicName(english)}
          onChange={(event) => setOwn(event.target.value)}
          onBlur={() => own?.trim() === "" && setOwn(null)}
          aria-describedby={`${part}Ar-hint`}
        />
        <span className="field-hint" id={`${part}Ar-hint`}>
          {t("arabicHint")}
        </span>
      </div>
    </>
  );
}

export function CustomerForm({
  action,
  defaults,
  submitLabelKey = "submit",
  identity,
}: {
  action: (state: CustomerFormState, formData: FormData) => Promise<CustomerFormState>;
  defaults?: CustomerDefaults;
  submitLabelKey?: "submit" | "save";
  /** Given on the Add form: asks for the ID and licence too. */
  identity?: { countries: CountryOption[]; limitMb: number };
}) {
  const { state, pending, version, form } = useKeptForm<CustomerFormState>(action);
  const t = useTranslations("customers.form");

  return (
    <form {...form}>
      {state.success ? <Alert tone="success">{state.success}</Alert> : null}

      <div key={version}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 16,
          }}
        >
          <NamePair part="firstName" defaults={defaults} />
          <NamePair part="lastName" defaults={defaults} />
          {/* A phone number reads left-to-right even on an Arabic page. */}
          <Field
            label={t("mobile")}
            name="mobile"
            type="tel"
            required
            autoComplete="off"
            dir="ltr"
            hint={t("mobileHint")}
            defaultValue={defaults?.mobile}
          />
          <Field
            label={t("email")}
            name="email"
            type="email"
            autoComplete="off"
            dir="ltr"
            defaultValue={defaults?.email}
          />
          <Field
            label={t("dateOfBirth")}
            name="dateOfBirth"
            type="date"
            dir="ltr"
            defaultValue={defaults?.dateOfBirth}
          />
          <Field
            label={t("nationality")}
            name="nationality"
            autoComplete="off"
            defaultValue={defaults?.nationality}
          />
          <Field label={t("city")} name="city" autoComplete="off" defaultValue={defaults?.city} />
          <Field
            label={t("addressLine")}
            name="addressLine"
            autoComplete="off"
            defaultValue={defaults?.addressLine}
          />
          <Field
            label={t("emergencyName")}
            name="emergencyName"
            autoComplete="off"
            defaultValue={defaults?.emergencyName}
          />
          <Field
            label={t("emergencyPhone")}
            name="emergencyPhone"
            type="tel"
            dir="ltr"
            autoComplete="off"
            defaultValue={defaults?.emergencyPhone}
          />
        </div>

        <div className="field">
          <label htmlFor="notes">{t("notes")}</label>
          <textarea id="notes" name="notes" rows={3} defaultValue={defaults?.notes} />
        </div>

        {identity ? <IdentityFields {...identity} /> : null}
      </div>

      {/* Beside the button: the form is long, and an error at its top would go unseen. */}
      {state.error ? <Alert tone="error">{state.error}</Alert> : null}
      <SubmitButton busy={pending} pendingLabel={t(submitLabelKey === "save" ? "saving" : "submitting")}>
        {t(submitLabelKey)}
      </SubmitButton>
    </form>
  );
}
