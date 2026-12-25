"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import { Field } from "@/components/form";

import type { CountryOption } from "../documents/document-upload-form";

const GRID = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
  gap: 16,
} as const;

const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp,image/heic";

type IdKey = "emirates_id" | "passport";
type SectionKey = IdKey | "driving_licence";

/** One document's fields, named `<document>.<field>` so the action can read each apart. */
function DocumentFields({
  section,
  countries,
  limitMb,
  shown = true,
}: {
  section: SectionKey;
  countries?: CountryOption[];
  limitMb: number;
  shown?: boolean;
}) {
  const t = useTranslations("customers.identity");
  const card = section !== "passport";
  const id = (field: string) => `${section}-${field}`;

  const upload = (field: "front" | "back", label: string) => (
    <div className="field">
      <label htmlFor={id(field)}>{label}</label>
      <input
        id={id(field)}
        name={`${section}.${field}`}
        type="file"
        accept={ACCEPT}
        aria-describedby={`${id(field)}-hint`}
      />
      <span className="field-hint" id={`${id(field)}-hint`}>
        {field === "back" ? t("backHint") : t("fileHint", { limitMb })}
      </span>
    </div>
  );

  // Disabled as well as hidden: a disabled field is not submitted, but keeps what was
  // typed and chosen in case staff switch back.
  return (
    <fieldset
      hidden={!shown}
      disabled={!shown}
      style={{ border: 0, padding: 0, margin: 0, minInlineSize: 0 }}
      aria-label={t(`names.${section}`)}
    >
      <div style={GRID}>
        <Field
          label={t(`numbers.${section}`)}
          name={`${section}.number`}
          id={id("number")}
          dir="ltr"
          autoComplete="off"
          placeholder={section === "emirates_id" ? "784-1990-1234567-1" : undefined}
        />
        {countries ? (
          <div className="field">
            <label htmlFor={id("country")}>{t("issuingCountry")}</label>
            <select id={id("country")} name={`${section}.country`} defaultValue="">
              <option value="">{t("chooseCountry")}</option>
              {countries.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <Field label={t("issueDate")} name={`${section}.issueDate`} id={id("issueDate")} type="date" dir="ltr" />
        <Field label={t("expiryDate")} name={`${section}.expiryDate`} id={id("expiryDate")} type="date" dir="ltr" />
        {upload("front", t(card ? "front" : "photoPage"))}
        {card ? upload("back", t("back")) : null}
      </div>
    </fieldset>
  );
}

/**
 * ID and licence, on the Add customer form (client, 2026-12-25): an Emirates ID or a
 * passport, the other as well if there is one, and a driving licence. All of it can wait;
 * a contract cannot start until it is there.
 */
export function IdentityFields({ countries, limitMb }: { countries: CountryOption[]; limitMb: number }) {
  const t = useTranslations("customers.identity");
  const [idType, setIdType] = useState<IdKey>("emirates_id");
  const [both, setBoth] = useState(false);
  const other: IdKey = idType === "emirates_id" ? "passport" : "emirates_id";

  // Both are always rendered in the same order, so choosing one never discards the other.
  const ids = (["emirates_id", "passport"] as const).map((key) => (
    <div key={key}>
      {both ? <p style={{ fontWeight: 560, marginBlock: "4px 10px" }}>{t(`names.${key}`)}</p> : null}
      <DocumentFields section={key} limitMb={limitMb} shown={both || key === idType} />
    </div>
  ));

  return (
    <>
      <h3 className="form-section">{t("idTitle")}</h3>
      <p className="muted">{t("optionalHint")}</p>
      <div style={{ maxWidth: 320 }}>
        <div className="field">
          <label htmlFor="idType">{t("idType")}</label>
          <select id="idType" value={idType} onChange={(event) => setIdType(event.target.value as IdKey)}>
            <option value="emirates_id">{t("names.emirates_id")}</option>
            <option value="passport">{t("names.passport")}</option>
          </select>
        </div>
      </div>
      <label className="checkbox-row">
        <input type="checkbox" checked={both} onChange={(event) => setBoth(event.target.checked)} />
        <span>{t("addOther", { document: t(`names.${other}`) })}</span>
      </label>
      {ids}

      <h3 className="form-section">{t("licenceTitle")}</h3>
      <DocumentFields section="driving_licence" countries={countries} limitMb={limitMb} />
    </>
  );
}
