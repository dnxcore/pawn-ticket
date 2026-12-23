// Who can do what, and when. The contract is the one that enforces these rules; the page follows
// them so that it only shows buttons that will work.

import type { Loan, Offer, Pawn } from '../chain/contracts.ts';

export type Action =
  | 'cancel'
  | 'offer'
  | 'accept'
  | 'withdraw'
  | 'repay'
  | 'claim'
  | 'collect'
  | 'price-ticket'
  | 'buy-ticket';

export interface Listing {
  id: number;
  pawn: Pawn;
  /** Offers still standing, by number. */
  offers: Map<number, Offer>;
}

export function loanOf(pawn: Pawn): Loan | undefined {
  return 'values' in pawn.state ? pawn.state.values[0] : undefined;
}

export function isPastDue(loan: Loan, now: number): boolean {
  return now > Number(loan.due);
}

export function isStale(offer: Offer, now: number): boolean {
  return now > Number(offer.terms.good_until);
}

/** What `me` can do with this pawn at `now` (unix seconds). */
export function actionsFor({ pawn, offers }: Listing, me: string, now: number): Set<Action> {
  const actions = new Set<Action>();
  const mine = pawn.borrower === me;
  const all = [...offers.values()];
  if (all.some((offer) => offer.lender === me)) actions.add('withdraw');

  if (pawn.state.tag === 'Open') {
    if (mine) actions.add('cancel');
    else actions.add('offer');
    if (mine && all.some((offer) => !isStale(offer, now))) actions.add('accept');
  }

  const loan = loanOf(pawn);
  if (!loan) return actions;
  const holding = loan.holder === me;
  if (pawn.state.tag === 'Active') {
    const late = isPastDue(loan, now);
    if (mine && !late) actions.add('repay');
    if (holding && late) actions.add('claim');
    if (holding) actions.add('price-ticket');
    if (!holding && loan.ask !== null) actions.add('buy-ticket');
  }
  if (pawn.state.tag === 'Repaid' && holding && loan.uncollected > 0n) actions.add('collect');
  return actions;
}

export type Shelf = 'offers-wanted' | 'tickets-for-sale' | 'mine' | 'finished';

export function isOn(shelf: Shelf, { pawn, offers }: Listing, me: string): boolean {
  const loan = loanOf(pawn);
  const live = pawn.state.tag === 'Open' || pawn.state.tag === 'Active';
  switch (shelf) {
    case 'offers-wanted':
      return pawn.state.tag === 'Open';
    case 'tickets-for-sale':
      return pawn.state.tag === 'Active' && !!loan?.ask;
    case 'mine': {
      const lending = [...offers.values()].some((offer) => offer.lender === me);
      const waiting = loan?.holder === me && loan.uncollected > 0n;
      return lending || waiting || (live && (pawn.borrower === me || loan?.holder === me));
    }
    case 'finished':
      return !live;
  }
}
