"use client";

import { useTranslations } from "next-intl";

import { Field } from "@/components/form";

const GRID = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
  gap: 16,
} as const;

const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp,image/heic";

/** Registration dates and the mulkiya scan, which become the car's mulkiya document. */
export function RegistrationFields({ limitMb }: { limitMb: number }) {
  const t = useTranslations("vehicles.papers");

  const upload = (side: "front" | "back", hint: string) => (
    <div className="field">
      <label htmlFor={`mulkiya-${side}`}>{t(`mulkiya.${side}`)}</label>
      <input
        id={`mulkiya-${side}`}
        name={`mulkiya.${side}`}
        type="file"
        accept={ACCEPT}
        aria-describedby={`mulkiya-${side}-hint`}
      />
      <span className="field-hint" id={`mulkiya-${side}-hint`}>
        {hint}
      </span>
    </div>
  );

  return (
    <div style={GRID}>
      <Field label={t("registrationIssue")} name="mulkiya.issueDate" id="mulkiya-issueDate" type="date" dir="ltr" />
      <Field label={t("registrationExpiry")} name="mulkiya.expiryDate" id="mulkiya-expiryDate" type="date" dir="ltr" />
      {upload("front", t("fileHint", { limitMb }))}
      {upload("back", t("backHint"))}
    </div>
  );
}

/** The car's insurance, which becomes its first policy. */
export function InsuranceFields() {
  const t = useTranslations("vehicles.papers");
  const ti = useTranslations("insurance");

  return (
    <>
      <h3 className="form-section">{t("insuranceTitle")}</h3>
      <p className="muted">{t("insuranceHint")}</p>
      <div style={GRID}>
        <Field label={t("insurer")} name="insurance.provider" id="insurance-provider" />
        <Field label={t("insuranceIssue")} name="insurance.startDate" id="insurance-startDate" type="date" dir="ltr" />
        <Field label={t("insuranceExpiry")} name="insurance.expiryDate" id="insurance-expiryDate" type="date" dir="ltr" />
        <Field label={ti("form.policyNumber")} name="insurance.policyNumber" id="insurance-policyNumber" dir="ltr" />
        <div className="field">
          <label htmlFor="insurance-coverage">{ti("form.coverage")}</label>
          <select id="insurance-coverage" name="insurance.coverage" defaultValue="COMPREHENSIVE">
            <option value="COMPREHENSIVE">{ti("coverage.COMPREHENSIVE")}</option>
            <option value="THIRD_PARTY">{ti("coverage.THIRD_PARTY")}</option>
          </select>
        </div>
        <Field
          label={ti("form.premium")}
          name="insurance.premium"
          id="insurance-premium"
          dir="ltr"
          hint={ti("form.premiumHint")}
        />
      </div>
    </>
  );
}
