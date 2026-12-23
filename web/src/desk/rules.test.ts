import { describe, expect, it } from 'vitest';
import type { Loan, Offer, Pawn, PawnState } from '../chain/contracts.ts';
import { actionsFor, isOn, type Listing } from './rules.ts';

const DUE = 1_000;
const loan: Loan = {
  principal: 60n,
  fee: 2n,
  due: BigInt(DUE),
  holder: 'lender',
  ask: null,
  uncollected: 0n,
};
const offer: Offer = {
  lender: 'lender',
  terms: { principal: 60n, fee: 2n, term: 60n, good_until: 500n },
};
function listing(state: PawnState, offers: Offer[] = []): Listing {
  const pawn: Pawn = { borrower: 'borrower', token: 'FUND', amount: 1n, offers: 0, state };
  return { id: 0, pawn, offers: new Map(offers.map((offer, n) => [n, offer])) };
}
const active = (change: Partial<Loan> = {}) =>
  listing({ tag: 'Active', values: [{ ...loan, ...change }] });
const can = (listing: Listing, who: string, now = 0) => [...actionsFor(listing, who, now)].sort();

describe('an open pawn', () => {
  const open = listing({ tag: 'Open' }, [offer]);
  it('lets the borrower accept or cancel, and anyone else offer', () => {
    expect(can(open, 'borrower')).toEqual(['accept', 'cancel']);
    expect(can(open, 'stranger')).toEqual(['offer']);
    expect(can(open, 'lender')).toEqual(['offer', 'withdraw']);
  });
  it('has nothing to accept once every offer is stale', () => {
    expect(can(open, 'borrower', 500)).toContain('accept');
    expect(can(open, 'borrower', 501)).toEqual(['cancel']);
  });
});

describe('an active loan', () => {
  it('belongs to the borrower up to the due second and to the holder after it', () => {
    expect(can(active(), 'borrower', DUE)).toEqual(['repay']);
    expect(can(active(), 'lender', DUE)).toEqual(['price-ticket']);
    expect(can(active(), 'borrower', DUE + 1)).toEqual([]);
    expect(can(active(), 'lender', DUE + 1)).toEqual(['claim', 'price-ticket']);
  });
  it('offers the ticket to everyone but its holder when it is for sale', () => {
    const forSale = active({ ask: 61n });
    expect(can(forSale, 'stranger')).toEqual(['buy-ticket']);
    expect(can(forSale, 'borrower')).toEqual(['buy-ticket', 'repay']);
    expect(can(forSale, 'lender')).toEqual(['price-ticket']);
  });
});

describe('a finished loan', () => {
  it('leaves only an undelivered repayment to collect', () => {
    const repaid = (uncollected: bigint) =>
      listing({ tag: 'Repaid', values: [{ ...loan, uncollected }] });
    expect(can(repaid(0n), 'lender')).toEqual([]);
    expect(can(repaid(62n), 'lender')).toEqual(['collect']);
    expect(can(repaid(62n), 'borrower')).toEqual([]);
  });
  it('still lets other lenders take their offers back', () => {
    const cancelled = listing({ tag: 'Cancelled' }, [offer]);
    expect(can(cancelled, 'lender')).toEqual(['withdraw']);
    expect(isOn('mine', cancelled, 'lender')).toBe(true);
    expect(isOn('mine', cancelled, 'borrower')).toBe(false);
  });
});
