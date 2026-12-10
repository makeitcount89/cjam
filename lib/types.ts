// Shared types for the rate model. Rates are decimals (0.055 = 5.50% p.a.).

export type Kind = "base" | "bonus" | "intro";
export type IntroMode = "additive" | "replaces_base";

/** One rate that applies to one balance band. Built from the bank's raw data. */
export interface Component {
  kind: Kind;
  rate: number;
  min: number;
  max: number | null;
  introMonths?: number | null;
  introMode?: IntroMode;
  /** Intro rate is only paid in months where the bonus conditions are met. */
  introNeedsBonus?: boolean;
}

export interface Conditions {
  /** Minimum deposit each month to earn the bonus ($). */
  monthlyDepositMin: number | null;
  /** Balance must grow by at least this much each month, excluding interest ($). */
  balanceGrowthMin: number | null;
  /** Minimum card purchases per month (usually on a linked transaction account). */
  cardPurchasesMin: number | null;
  /** No withdrawals allowed in the month. */
  noWithdrawals: boolean;
  /** Conditions we could not turn into a rule; shown to the user as "check". */
  other: string[];
}

export interface Eligibility {
  ageMin: number | null;
  ageMax: number | null;
  business: boolean;
  /** Intro rate only for customers new to the bank / product. */
  introNewCustomersOnly: boolean;
  /** e.g. "Staff only", "Students only", "Members of the defence community". */
  restricted: string | null;
}

/** How each raw depositRates[] entry should be treated. */
export interface RateDecision {
  index: number;
  include: boolean;
  kind: Kind;
  excludeReason?: string | null;
  introMonths?: number | null;
  introMode?: IntroMode;
  introNeedsBonus?: boolean;
  /** The published rate is the TOTAL rate (already includes the base rate). */
  isTotal?: boolean;
}

export interface Interpretation {
  source: "rules" | "gemini";
  decisions: RateDecision[];
  conditions: Conditions;
  eligibility: Eligibility;
  summary: string | null;
  warnings: string[];
}

export interface ProductModel {
  source: "rules" | "gemini";
  components: Component[];
  conditions: Conditions;
  eligibility: Eligibility;
  summary: string | null;
  warnings: string[];
  excluded: { rate: number; reason: string }[];
}

/** Compact product shape used by pages and the calculator. */
export interface ProductCard {
  id: string;
  bankId: string;
  bank: string;
  bankSlug: string;
  logo: string | null;
  name: string;
  slug: string;
  description: string | null;
  url: string | null;
  lastUpdated: string | null;
  model: ProductModel;
}

export interface Profile {
  balance: number;
  monthlyDeposit: number;
  age: number | null;
  cardPurchases: number;
  withdraws: boolean;
  newCustomer: boolean;
  business: boolean;
  months: number;
}

/** Minimal subset of the CDR BankingProductDetail we rely on. */
export interface RawRate {
  depositRateType: string;
  rate: string;
  applicationFrequency?: string;
  calculationFrequency?: string;
  additionalValue?: string;
  additionalInfo?: string;
  additionalInfoUri?: string;
  tiers?: {
    name?: string;
    unitOfMeasure?: string;
    minimumValue?: string | number;
    maximumValue?: string | number | null;
    additionalInfo?: string;
  }[];
}

export interface RawProduct {
  productId: string;
  name: string;
  description?: string;
  brand?: string;
  brandName?: string;
  productCategory?: string;
  lastUpdated?: string;
  isTailored?: boolean;
  applicationUri?: string;
  additionalInformation?: { overviewUri?: string; termsUri?: string; eligibilityUri?: string };
  depositRates?: RawRate[];
  eligibility?: { eligibilityType: string; additionalValue?: string; additionalInfo?: string }[];
  features?: { featureType: string; additionalValue?: string; additionalInfo?: string }[];
  constraints?: { constraintType: string; additionalValue?: string; additionalInfo?: string }[];
  fees?: { name: string; feeType: string; amount?: string; additionalInfo?: string }[];
}
