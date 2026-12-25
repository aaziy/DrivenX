import { getLocale, getTranslations } from "next-intl/server";

import { countryOptions } from "@drivenx/core";

import { maxUploadBytes } from "@/lib/storage";

import { createCustomer } from "./actions";
import { CustomerForm } from "./customer-form";

/** Matches the Users page: the add form sits above the list, in a plain card. */
export async function CreateCustomerCard({ canUpload }: { canUpload: boolean }) {
  const [t, locale] = await Promise.all([getTranslations("customers"), getLocale()]);

  return (
    <div className="card">
      <div className="card-header">
        <h2>{t("addTitle")}</h2>
      </div>
      <div className="card-body">
        <CustomerForm
          action={createCustomer}
          identity={
            canUpload
              ? { countries: countryOptions(locale), limitMb: Math.floor(maxUploadBytes() / (1024 * 1024)) }
              : undefined
          }
        />
      </div>
    </div>
  );
}
