/**
 * Optional tax & statutory deductions (spec §4.5, §6.3).
 * PURE TypeScript. All money math via decimal.js (./money.ts).
 *
 * Finnish practice notes:
 * - Withholding (ennakonpidätys) is computed on GROSS pay. TyEL and
 *   unemployment insurance contributions are deducted from pay separately and
 *   are taken into account in taxation via the tax card percentage, so they do
 *   NOT reduce the withholding base.
 * - The tax card's `annualIncomeLimit` is the cumulative annual income limit
 *   (tuloraja). Income up to the limit is withheld at `baseRate`, income above
 *   it at `additionalRate`. `incomeEarnedBeforePeriod` is the income already
 *   earned in the year before this pay period.
 * - TyEL is not withheld when a whole-month period earns less than the TyEL
 *   lower limit (`tyelMonthlyThreshold`, 71.72 EUR in 2026).
 * - Union fee: `unionFeeRate` (fraction of gross) takes precedence over
 *   `unionFeeFixedEur` if both are set.
 * - Each line is rounded to cents; `total` is the sum of the rounded lines and
 *   `netPay = grossPay - total`.
 */
import type { DeductionLine, UserProfile } from './types';
import { D, dec, sumEur, toEur, type Dec } from './money';
import { getTaxRates } from './taxRates';

export interface CalculateDeductionsInput {
  grossPay: number;
  profile: Pick<UserProfile, 'ageGroup' | 'taxCard' | 'unionFeeRate' | 'unionFeeFixedEur'>;
  year: number;
  /** Base of a percentage union fee: cash gross when grossPay includes fringe benefits. Default grossPay. */
  unionFeeBase?: number;
  /** Income already earned this year before the pay period (EUR). Default 0. */
  incomeEarnedBeforePeriod?: number;
  /**
   * The pay period is one whole calendar month. Only then is the TyEL lower
   * earnings limit (per month) applied; shorter periods cannot know the month's
   * total. Default false.
   */
  fullMonthPeriod?: boolean;
  include?: {
    /** Include TyEL & unemployment insurance lines. Default true. */
    statutory?: boolean;
  };
}

export interface CalculateDeductionsResult {
  lines: DeductionLine[];
  total: number;
  /** null when no tax card is present (gross-only view). */
  netPay: number | null;
}

export const DEDUCTION_LABEL_KEYS: Record<DeductionLine['key'], string> = {
  withholding: 'deduction.withholding',
  tyel: 'deduction.tyel',
  unemployment: 'deduction.unemployment',
  union: 'deduction.union',
};

function withholdingLine(
  gross: Dec,
  taxCard: NonNullable<UserProfile['taxCard']>,
  incomeBefore: Dec,
): DeductionLine {
  const base = dec(taxCard.baseRate);
  const { additionalRate, annualIncomeLimit } = taxCard;

  if (additionalRate === undefined || annualIncomeLimit === undefined) {
    return {
      key: 'withholding',
      labelKey: DEDUCTION_LABEL_KEYS.withholding,
      rate: taxCard.baseRate,
      amount: toEur(gross.times(base)),
    };
  }

  const remainingUnderLimit = D.max(dec(annualIncomeLimit).minus(incomeBefore), 0);
  const belowPortion = D.min(remainingUnderLimit, gross);
  const abovePortion = gross.minus(belowPortion);
  const amount = belowPortion.times(base).plus(abovePortion.times(additionalRate));

  let rate: number | undefined;
  if (abovePortion.isZero()) rate = taxCard.baseRate;
  else if (belowPortion.isZero()) rate = additionalRate;
  // Mixed: the effective rate is not a single tax card percentage → omit.

  const line: DeductionLine = {
    key: 'withholding',
    labelKey: DEDUCTION_LABEL_KEYS.withholding,
    amount: toEur(amount),
  };
  if (rate !== undefined) line.rate = rate;
  return line;
}

export function calculateDeductions(input: CalculateDeductionsInput): CalculateDeductionsResult {
  const { profile } = input;
  const gross = dec(input.grossPay);
  const incomeBefore = dec(input.incomeEarnedBeforePeriod ?? 0);
  const includeStatutory = input.include?.statutory !== false;
  const rates = getTaxRates(input.year);
  const lines: DeductionLine[] = [];

  if (profile.taxCard) {
    lines.push(withholdingLine(gross, profile.taxCard, incomeBefore));
  }

  if (includeStatutory) {
    const tyelRate = rates.tyelEmployee[profile.ageGroup] ?? 0;
    const belowTyelLimit = input.fullMonthPeriod === true && gross.lessThan(rates.tyelMonthlyThreshold);
    if (tyelRate > 0 && !belowTyelLimit) {
      lines.push({
        key: 'tyel',
        labelKey: DEDUCTION_LABEL_KEYS.tyel,
        rate: tyelRate,
        amount: toEur(gross.times(tyelRate)),
      });
    }
    const unemploymentRate = rates.unemploymentEmployee[profile.ageGroup] ?? 0;
    if (unemploymentRate > 0) {
      lines.push({
        key: 'unemployment',
        labelKey: DEDUCTION_LABEL_KEYS.unemployment,
        rate: unemploymentRate,
        amount: toEur(gross.times(unemploymentRate)),
      });
    }
  }

  if (profile.unionFeeRate !== undefined && profile.unionFeeRate > 0) {
    lines.push({
      key: 'union',
      labelKey: DEDUCTION_LABEL_KEYS.union,
      rate: profile.unionFeeRate,
      amount: toEur(dec(input.unionFeeBase ?? input.grossPay).times(profile.unionFeeRate)),
    });
  } else if (profile.unionFeeFixedEur !== undefined && profile.unionFeeFixedEur > 0) {
    lines.push({
      key: 'union',
      labelKey: DEDUCTION_LABEL_KEYS.union,
      amount: toEur(profile.unionFeeFixedEur),
    });
  }

  const total = sumEur(lines.map((l) => l.amount));
  const netPay = profile.taxCard ? toEur(gross.minus(total)) : null;
  return { lines, total, netPay };
}
