import type {
  TricountBalanceDTO,
  TricountSettlementDTO,
  TricountShareDTO,
  TricountType,
} from '@budget/shared';
import { adjustCutoffDayForWeekend } from '../lib/utils.js';

/** All split math runs in integer cents so shares always add up to the total */
export const toCents = (amount: number): number => Math.round(amount * 100);
export const fromCents = (cents: number): number => cents / 100;

/**
 * Equal split. Leftover cents go one each to the first participants, so
 * 10 € over 3 people is 3.34 + 3.33 + 3.33.
 */
export function splitEqually(amount: number, memberIds: string[]): TricountShareDTO[] {
  const unique = [...new Set(memberIds)];
  if (unique.length === 0) throw new Error('At least one participant is required');
  const total = toCents(amount);
  const base = Math.floor(total / unique.length);
  const remainder = total - base * unique.length;
  return unique.map((memberId, index) => ({
    memberId,
    amount: fromCents(base + (index < remainder ? 1 : 0)),
  }));
}

/** Custom amounts must cover the whole expense, to the cent */
export function normalizeCustomShares(amount: number, shares: TricountShareDTO[]): TricountShareDTO[] | null {
  const byMember = new Map<string, number>();
  for (const share of shares) {
    byMember.set(share.memberId, (byMember.get(share.memberId) ?? 0) + toCents(share.amount));
  }
  const total = [...byMember.values()].reduce((sum, cents) => sum + cents, 0);
  if (total !== toCents(amount)) return null;
  return [...byMember.entries()]
    .filter(([, cents]) => cents > 0)
    .map(([memberId, cents]) => ({ memberId, amount: fromCents(cents) }));
}

export interface BalanceEntry {
  amount: number;
  paidByMemberId: string;
  shares: TricountShareDTO[];
}

/**
 * Paid minus owed for every member. A transfer is an entry paid by the debtor
 * whose single share belongs to the creditor, so it reduces both balances.
 */
export function computeBalances(memberIds: string[], entries: BalanceEntry[]): TricountBalanceDTO[] {
  const paid = new Map(memberIds.map((id) => [id, 0]));
  const owed = new Map(memberIds.map((id) => [id, 0]));
  for (const entry of entries) {
    paid.set(entry.paidByMemberId, (paid.get(entry.paidByMemberId) ?? 0) + toCents(entry.amount));
    for (const share of entry.shares) {
      owed.set(share.memberId, (owed.get(share.memberId) ?? 0) + toCents(share.amount));
    }
  }
  return memberIds.map((memberId) => {
    const p = paid.get(memberId) ?? 0;
    const o = owed.get(memberId) ?? 0;
    return { memberId, paid: fromCents(p), owed: fromCents(o), balance: fromCents(p - o) };
  });
}

/** Fewest-transfers-ish plan: the biggest debtor pays the biggest creditor, repeat */
export function suggestSettlements(balances: TricountBalanceDTO[]): TricountSettlementDTO[] {
  const debtors = balances
    .filter((b) => toCents(b.balance) < 0)
    .map((b) => ({ id: b.memberId, cents: -toCents(b.balance) }));
  const creditors = balances
    .filter((b) => toCents(b.balance) > 0)
    .map((b) => ({ id: b.memberId, cents: toCents(b.balance) }));
  const result: TricountSettlementDTO[] = [];

  while (debtors.length && creditors.length) {
    debtors.sort((a, b) => b.cents - a.cents);
    creditors.sort((a, b) => b.cents - a.cents);
    const debtor = debtors[0];
    const creditor = creditors[0];
    const cents = Math.min(debtor.cents, creditor.cents);
    result.push({ fromMemberId: debtor.id, toMemberId: creditor.id, amount: fromCents(cents) });
    debtor.cents -= cents;
    creditor.cents -= cents;
    if (debtor.cents === 0) debtors.shift();
    if (creditor.cents === 0) creditors.shift();
  }
  return result;
}

/** Pay cycle (YYYY-MM) that contains a calendar day, as the Dashboard counts it */
export function periodKeyForDate(date: string, nominalCutoffDay: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const adjusted = adjustCutoffDayForWeekend(year, month, nominalCutoffDay);
  if (day > adjusted) {
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    return `${nextYear}-${String(nextMonth).padStart(2, '0')}`;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

/**
 * How a member's share appears in their Dashboard, matching the manual flag:
 * "Tricount Io: …" (IO) when they paid, "Tricount <payer>: …" (FRA) otherwise.
 */
export function dashboardCopyFor(
  label: string,
  paidByMe: boolean,
  payerName: string
): { label: string; tricountType: TricountType } {
  return paidByMe
    ? { label: `Tricount Io: ${label}`, tricountType: 'IO' }
    : { label: `Tricount ${payerName}: ${label}`, tricountType: 'FRA' };
}
