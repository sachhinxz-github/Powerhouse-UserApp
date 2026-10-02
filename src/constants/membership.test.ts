import {
  MEMBERSHIP_PLANS,
  NO_PLAN_LABEL,
  PLAN_CATEGORIES,
  findPlan,
  findPlanByName,
  firstPaymentInr,
  formatInr,
  perMonthInr,
  planLabel,
  plansForCategory,
} from './membership';

describe('membership pricing', () => {
  it('matches the studio price posters exactly', () => {
    const priced = Object.fromEntries(
      MEMBERSHIP_PLANS.map(plan => [plan.id, plan.priceInr]),
    );

    // Gym membership poster
    expect(priced['gym-monthly']).toBe(1000);
    expect(priced['gym-3m']).toBe(2500);
    expect(priced['gym-6m']).toBe(4500);
    expect(priced['gym-yearly']).toBe(8000);

    // Personal Advanced Training poster
    expect(priced['pt-monthly']).toBe(3500);
    expect(priced['pt-3m']).toBe(9000);
    expect(priced['pt-6m']).toBe(12000);
    expect(priced['pt-yearly']).toBe(15000);
  });

  it('charges the advance only on the monthly gym plan', () => {
    const monthly = findPlan('gym-monthly')!;
    expect(monthly.advanceInr).toBe(1000);
    expect(firstPaymentInr(monthly)).toBe(2000);

    // Every other plan is paid up front with no advance.
    for (const plan of MEMBERSHIP_PLANS.filter(p => p.id !== 'gym-monthly')) {
      expect(plan.advanceInr).toBeUndefined();
      expect(firstPaymentInr(plan)).toBe(plan.priceInr);
    }
  });

  it('shows the savings the studio advertises rather than deriving them', () => {
    // The poster prices PT at 12,000 for 6 months and advertises a 3,000
    // saving, even though 6 x 3,500 would imply 9,000. The app must not
    // silently disagree with printed material.
    const sixMonth = findPlan('pt-6m')!;
    expect(sixMonth.savingsInr).toBe(3000);

    const derived = 3500 * sixMonth.months - sixMonth.priceInr;
    expect(derived).toBe(9000);
    expect(sixMonth.savingsInr).not.toBe(derived);
  });

  it('derives per-month cost by plain division', () => {
    expect(perMonthInr(findPlan('gym-3m')!)).toBe(833);
    expect(perMonthInr(findPlan('gym-6m')!)).toBe(750);
    expect(perMonthInr(findPlan('gym-yearly')!)).toBe(667);
    expect(perMonthInr(findPlan('pt-yearly')!)).toBe(1250);
  });

  it('makes longer commitments cheaper per month within each category', () => {
    for (const category of PLAN_CATEGORIES) {
      const rates = plansForCategory(category.id)
        .sort((a, b) => a.months - b.months)
        .map(perMonthInr);

      for (let i = 1; i < rates.length; i += 1) {
        expect(rates[i]).toBeLessThan(rates[i - 1]);
      }
    }
  });
});

describe('plan lookup', () => {
  it('round-trips a plan through its stored label', () => {
    for (const plan of MEMBERSHIP_PLANS) {
      expect(findPlanByName(planLabel(plan))?.id).toBe(plan.id);
    }
  });

  it('gives every plan a distinct label across categories', () => {
    const labels = MEMBERSHIP_PLANS.map(planLabel);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('returns null for an unknown or missing plan', () => {
    expect(findPlanByName(NO_PLAN_LABEL)).toBeNull();
    expect(findPlanByName('Basic Membership')).toBeNull();
    expect(findPlanByName(undefined)).toBeNull();
    expect(findPlanByName('')).toBeNull();
  });
});

describe('formatInr', () => {
  it('groups rupees in the Indian numbering system', () => {
    expect(formatInr(1000)).toBe('₹1,000');
    expect(formatInr(15000)).toBe('₹15,000');
    expect(formatInr(100000)).toBe('₹1,00,000');
  });
});
