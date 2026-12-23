import { describe, expect, it } from 'vitest';
import {
  computeBalances,
  dashboardCopyFor,
  normalizeCustomShares,
  percentagesAddUp,
  periodKeyForDate,
  splitByWeights,
  splitEqually,
  suggestSettlements,
} from './tricount-math.js';

describe('splitEqually', () => {
  it('splits to the cent, leftover cents to the first participants', () => {
    expect(splitEqually(10, ['a', 'b', 'c'])).toEqual([
      { memberId: 'a', amount: 3.34 },
      { memberId: 'b', amount: 3.33 },
      { memberId: 'c', amount: 3.33 },
    ]);
    expect(splitEqually(8.93, ['a', 'b'])).toEqual([
      { memberId: 'a', amount: 4.47 },
      { memberId: 'b', amount: 4.46 },
    ]);
  });

  it('ignores duplicate participants', () => {
    expect(splitEqually(20, ['a', 'a', 'b'])).toEqual([
      { memberId: 'a', amount: 10 },
      { memberId: 'b', amount: 10 },
    ]);
  });
});

describe('normalizeCustomShares', () => {
  it('accepts shares that add up to the total and drops zero shares', () => {
    expect(
      normalizeCustomShares(30, [
        { memberId: 'a', amount: 20 },
        { memberId: 'b', amount: 10 },
        { memberId: 'c', amount: 0 },
      ])
    ).toEqual([
      { memberId: 'a', amount: 20 },
      { memberId: 'b', amount: 10 },
    ]);
  });

  it('rejects shares that do not cover the total', () => {
    expect(normalizeCustomShares(30, [{ memberId: 'a', amount: 29.99 }])).toBeNull();
  });
});

describe('balances and settlements', () => {
  it('nets expenses and transfers', () => {
    const entries = [
      // Daniele pays 60 for both
      { amount: 60, paidByMemberId: 'd', shares: splitEqually(60, ['d', 'f']) },
      // Fra pays 20 for both
      { amount: 20, paidByMemberId: 'f', shares: splitEqually(20, ['d', 'f']) },
    ];
    const balances = computeBalances(['d', 'f'], entries);
    expect(balances).toEqual([
      { memberId: 'd', paid: 60, owed: 40, balance: 20 },
      { memberId: 'f', paid: 20, owed: 40, balance: -20 },
    ]);
    expect(suggestSettlements(balances)).toEqual([{ fromMemberId: 'f', toMemberId: 'd', amount: 20 }]);

    // Fra gives the 20 back: everyone is even
    const settled = computeBalances(['d', 'f'], [
      ...entries,
      { amount: 20, paidByMemberId: 'f', shares: [{ memberId: 'd', amount: 20 }] },
    ]);
    expect(settled.map((b) => b.balance)).toEqual([0, 0]);
    expect(suggestSettlements(settled)).toEqual([]);
  });

  it('settles three people with at most two transfers', () => {
    const balances = computeBalances(['a', 'b', 'c'], [
      { amount: 90, paidByMemberId: 'a', shares: splitEqually(90, ['a', 'b', 'c']) },
    ]);
    expect(suggestSettlements(balances)).toEqual([
      { fromMemberId: 'b', toMemberId: 'a', amount: 30 },
      { fromMemberId: 'c', toMemberId: 'a', amount: 30 },
    ]);
  });
});

describe('periodKeyForDate', () => {
  it('moves days after payday into the next pay cycle', () => {
    expect(periodKeyForDate('2026-12-03', 27)).toBe('2026-12');
    expect(periodKeyForDate('2026-12-28', 27)).toBe('2027-01');
  });
});

describe('dashboardCopyFor', () => {
  it('mirrors the manual Tricount flag', () => {
    expect(dashboardCopyFor('Cena', true, 'Daniele')).toEqual({ label: 'Tricount Io: Cena', tricountType: 'IO' });
    expect(dashboardCopyFor('Cena', false, 'Fra')).toEqual({ label: 'Tricount Fra: Cena', tricountType: 'FRA' });
  });
});

describe('splitByWeights', () => {
  it('splits by shares, 2 + 1', () => {
    expect(splitByWeights(30, [{ memberId: 'a', weight: 2 }, { memberId: 'b', weight: 1 }])).toEqual([
      { memberId: 'a', amount: 20, weight: 2 },
      { memberId: 'b', amount: 10, weight: 1 },
    ]);
  });

  it('always adds up to the cent, leftover cents to the largest remainders', () => {
    const shares = splitByWeights(10, [
      { memberId: 'a', weight: 1 },
      { memberId: 'b', weight: 1 },
      { memberId: 'c', weight: 1 },
    ])!;
    expect(shares.map((s) => s.amount)).toEqual([3.34, 3.33, 3.33]);

    const pct = splitByWeights(99.99, [
      { memberId: 'a', weight: 60 },
      { memberId: 'b', weight: 25 },
      { memberId: 'c', weight: 15 },
    ])!;
    expect(pct.map((s) => s.amount)).toEqual([59.99, 25, 15]);
    expect(Math.round(pct.reduce((sum, s) => sum + s.amount * 100, 0))).toBe(9999);
  });

  it('leaves out members with weight 0 and returns null with no positive weight', () => {
    expect(splitByWeights(12, [{ memberId: 'a', weight: 3 }, { memberId: 'b', weight: 0 }])).toEqual([
      { memberId: 'a', amount: 12, weight: 3 },
    ]);
    expect(splitByWeights(12, [{ memberId: 'a', weight: 0 }])).toBeNull();
  });

  it('accepts fractional shares', () => {
    expect(splitByWeights(25, [{ memberId: 'a', weight: 1.5 }, { memberId: 'b', weight: 1 }])).toEqual([
      { memberId: 'a', amount: 15, weight: 1.5 },
      { memberId: 'b', amount: 10, weight: 1 },
    ]);
  });
});

describe('percentagesAddUp', () => {
  it('requires exactly 100%', () => {
    expect(percentagesAddUp([{ memberId: 'a', weight: 33.33 }, { memberId: 'b', weight: 66.67 }])).toBe(true);
    expect(percentagesAddUp([{ memberId: 'a', weight: 50 }, { memberId: 'b', weight: 40 }])).toBe(false);
  });
});
