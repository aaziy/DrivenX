/** How the typed amount relates to its VAT. */
export const VAT_CHOICES = ["ADDED", "INCLUDED", "NONE"] as const;

export type VatChoice = (typeof VAT_CHOICES)[number];

export const VAT_ON_AMOUNT: Record<VatChoice, { basisPoints: number; included: boolean }> = {
  ADDED: { basisPoints: 500, included: false },
  INCLUDED: { basisPoints: 500, included: true },
  NONE: { basisPoints: 0, included: false },
};

export function isVatChoice(value: string): value is VatChoice {
  return (VAT_CHOICES as readonly string[]).includes(value);
}
