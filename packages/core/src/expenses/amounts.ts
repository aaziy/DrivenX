import { netFromGross, vatOn } from "../contracts/schedule";
import type { Fils } from "../money/money";

export interface ExpenseAmounts {
  netFils: Fils;
  vatFils: Fils;
  grossFils: Fils;
}

/**
 * An amount as typed, split into cost and VAT.
 *
 * When the VAT is already inside, it is what is left after the net rather than a second
 * rounding: for a few amounts the two differ by a fils, and the figure that left the bank
 * is the one that must come out unchanged.
 */
export function expenseAmounts(typed: Fils, vatBasisPoints: number, vatIncluded: boolean): ExpenseAmounts {
  if (vatIncluded) {
    const netFils = netFromGross(typed, vatBasisPoints);
    return { netFils, vatFils: typed - netFils, grossFils: typed };
  }
  const vatFils = vatOn(typed, vatBasisPoints);
  return { netFils: typed, vatFils, grossFils: typed + vatFils };
}
