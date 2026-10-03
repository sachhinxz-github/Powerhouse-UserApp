/**
 * PowerHouse Fitness Studio pricing.
 *
 * Taken from the studio's own price posters. Two separate product lines:
 *   - `membership`        gym access ("Choose your plan")
 *   - `personal-training` 1-on-1 coaching ("Personal Advanced Training")
 *
 * NOTE ON SAVINGS: the studio advertises specific savings figures that do not
 * all follow arithmetically from the monthly rate (the personal-training
 * poster prices 6 months at 12,000 and advertises "SAVE 3,000", where 6 x 3,500
 * would imply 9,000). We therefore display the studio's stated figure verbatim
 * rather than deriving one, so the app never contradicts the printed posters.
 * `perMonthInr` IS derived - that is plain division and cannot disagree.
 */

export type PlanCategory = 'membership' | 'personal-training';

export interface MembershipPlan {
  id: string;
  category: PlanCategory;
  name: string;
  months: number;
  /** Headline price for the whole term, in rupees. */
  priceInr: number;
  /** One-off advance charged with the first payment only. */
  advanceInr?: number;
  /** Saving as advertised by the studio. Not derived - see note above. */
  savingsInr?: number;
  tagline?: string;
  highlighted?: boolean;
}

export interface PlanCategoryInfo {
  id: PlanCategory;
  name: string;
  blurb: string;
  /** Applies to every plan in the category, as listed on the poster. */
  perks: string[];
}

export const PLAN_CATEGORIES: PlanCategoryInfo[] = [
  {
    id: 'membership',
    name: 'Gym membership',
    blurb: 'Full access to the floor, equipment and facilities.',
    perks: [
      'Premium equipment',
      'Expert trainers',
      'Personalised guidance',
      'Fitness assessment',
      'Locker facility',
      'Shower facility',
    ],
  },
  {
    id: 'personal-training',
    name: 'Personal training',
    blurb: 'Personal Advanced Training - train smarter, get stronger.',
    perks: [
      '1-on-1 personal training',
      'Custom workout plan',
      'Diet & nutrition guidance',
      'Body transformation support',
      'Performance tracking',
      'Motivation & lifestyle coaching',
    ],
  },
];

export const MEMBERSHIP_PLANS: MembershipPlan[] = [
  // --- Gym membership -------------------------------------------------------
  {
    id: 'gym-monthly',
    category: 'membership',
    name: 'Monthly',
    months: 1,
    priceInr: 1000,
    advanceInr: 1000, // 1,000 / month + 1,000 advance = 2,000 on the first payment
    tagline: 'Pay month to month',
  },
  {
    id: 'gym-3m',
    category: 'membership',
    name: '3 Months',
    months: 3,
    priceInr: 2500,
    tagline: 'Best for getting started',
  },
  {
    id: 'gym-6m',
    category: 'membership',
    name: '6 Months',
    months: 6,
    priceInr: 4500,
    tagline: 'Stay consistent, see results',
    highlighted: true,
  },
  {
    id: 'gym-yearly',
    category: 'membership',
    name: 'Yearly',
    months: 12,
    priceInr: 8000,
    tagline: 'Best value, max results',
  },

  // --- Personal Advanced Training ------------------------------------------
  {
    id: 'pt-monthly',
    category: 'personal-training',
    name: 'Monthly',
    months: 1,
    priceInr: 3500,
    tagline: 'Train smarter, get stronger',
  },
  {
    id: 'pt-3m',
    category: 'personal-training',
    name: '3 Months',
    months: 3,
    priceInr: 9000,
    savingsInr: 1500,
  },
  {
    id: 'pt-6m',
    category: 'personal-training',
    name: '6 Months',
    months: 6,
    priceInr: 12000,
    savingsInr: 3000,
    highlighted: true,
  },
  {
    id: 'pt-yearly',
    category: 'personal-training',
    name: 'Yearly',
    months: 12,
    priceInr: 15000,
    savingsInr: 6000,
    tagline: 'Invest in yourself',
  },
];

/** Plan name stored on a profile that has not chosen a plan yet. */
export const NO_PLAN_LABEL = 'No active plan';

// Each lookup takes the plan list, defaulting to the built-in prices; screens
// pass the live list the admin app publishes (see store/contentStore.ts).
export const plansForCategory = (category: PlanCategory, plans: MembershipPlan[] = MEMBERSHIP_PLANS) =>
  plans.filter(plan => plan.category === category);

export const findPlan = (id?: string | null, plans: MembershipPlan[] = MEMBERSHIP_PLANS) =>
  plans.find(plan => plan.id === id) ?? null;

/**
 * Matches a stored `membershipPlan` string back onto a plan. Profiles store a
 * display label like "Gym membership - 6 Months", so match on that first and
 * fall back to a bare plan name.
 */
export const findPlanByName = (label?: string | null, plans: MembershipPlan[] = MEMBERSHIP_PLANS) => {
  if (!label) return null;
  return (
    plans.find(plan => planLabel(plan) === label) ??
    plans.find(plan => plan.name === label) ??
    null
  );
};

export const categoryOf = (plan: MembershipPlan) =>
  PLAN_CATEGORIES.find(category => category.id === plan.category)!;

/** Stable display label, also what gets written to the member's profile. */
export const planLabel = (plan: MembershipPlan) =>
  `${categoryOf(plan).name} - ${plan.name}`;

/** Plain division, safe to derive. */
export const perMonthInr = (plan: MembershipPlan) =>
  Math.round(plan.priceInr / plan.months);

/** What the member actually pays on their first payment. */
export const firstPaymentInr = (plan: MembershipPlan) =>
  plan.priceInr + (plan.advanceInr ?? 0);

/** ₹1,000 style formatting, without pulling in a currency library. */
export const formatInr = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;
