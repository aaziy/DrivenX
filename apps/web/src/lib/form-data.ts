import { Money, type Fils } from "@drivenx/core";

export const text = (formData: FormData, name: string) => String(formData.get(name) ?? "").trim();

export const optional = (formData: FormData, name: string) => text(formData, name) || null;

/** An amount of money above zero, or null for anything else. */
export function positiveMoney(formData: FormData, name: string): Fils | null {
  try {
    const fils = Money.parse(text(formData, name));
    return fils > 0n ? fils : null;
  } catch {
    return null;
  }
}
