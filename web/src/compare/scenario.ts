// The side-by-side comparison: one borrower puts the same token into an ordinary price-based loan
// and into a pawn loan, and then one bad price arrives. Everything here is a real transaction. The
// page and the smoke test both run this code.

import type { Account } from '../chain/account.ts';
import { UNIT } from '../chain/amount.ts';
import { PositionStatus, type Contracts, type Pawn, type Position } from '../chain/contracts.ts';
import type { Deployment } from '../chain/network.ts';
import { read, send } from '../chain/send.ts';
import { connectFunded } from '../chain/test-funds.ts';

export const TOKENS = UNIT;
export const LOAN = 60n * UNIT;
export const FEE = 2n * UNIT;
export const FAIR_PRICE = 100n * UNIT;
export const BAD_PRICE = 60n * UNIT;
const WEEK = 7n * 24n * 60n * 60n;
const HOUR = 60n * 60n;

export interface Cast<T> {
  borrower: T;
  lender: T;
  /** Posts the price and closes ordinary loans. In real life: an oracle and a liquidation bot. */
  bot: T;
}

/** The two loans of one run. */
export interface Run {
  loanId: number;
  pawnId: number;
}

/** Called after each transaction, for the page's list. */
export type Log = (what: string, hash: string) => void;

export interface Snapshot {
  price: bigint;
  position: Position;
  pawn: Pawn;
}

export async function connectCast(
  deployment: Deployment,
  accounts: Cast<Account>,
): Promise<Cast<Contracts>> {
  const [borrower, lender, bot] = await Promise.all(
    [accounts.borrower, accounts.lender, accounts.bot].map((a) => connectFunded(deployment, a)),
  );
  return { borrower: borrower!, lender: lender!, bot: bot! };
}

/** Opens both loans: 1 fund token posted at $100, and $60 borrowed, in each. */
export async function openBothLoans(
  deployment: Deployment,
  accounts: Cast<Account>,
  as: Cast<Contracts>,
  log: Log,
): Promise<Run> {
  const borrower = accounts.borrower.address;
  const lender = accounts.lender.address;
  const bot = accounts.bot.address;
  const token = deployment.fundToken;

  const [price, pool] = await Promise.all([
    send(() => as.bot.loans.post_price({ feed: bot, price: FAIR_PRICE })),
    send(() =>
      as.lender.cash.transfer({ from: lender, to: deployment.priceLoanMock, amount: LOAN }),
    ),
  ]);
  log('Price feed posts $100', price.hash);
  log('Lender puts $60 into the ordinary loan contract', pool.hash);

  const loan = await send(() =>
    as.borrower.loans.open({ borrower, feed: bot, token, collateral: TOKENS, debt: LOAN }),
  );
  log('Borrower takes the ordinary loan', loan.hash);

  const pawn = await send(() => as.borrower.shop.open({ borrower, token, amount: TOKENS }));
  log('Borrower pawns the same amount of the token', pawn.hash);
  const good_until = BigInt(Math.floor(Date.now() / 1000)) + HOUR;
  const terms = { principal: LOAN, fee: FEE, term: WEEK, good_until };
  const offer = await send(() => as.lender.shop.make_offer({ lender, id: pawn.value, terms }));
  log('Lender offers $60 for 7 days, for a $2 fee', offer.hash);
  const accepted = await send(() => as.borrower.shop.accept({ id: pawn.value, n: offer.value }));
  log('Borrower accepts and gets the $60', accepted.hash);
  return { loanId: loan.value, pawnId: pawn.value };
}

export async function postPrice(accounts: Cast<Account>, as: Cast<Contracts>, price: bigint) {
  return send(() => as.bot.loans.post_price({ feed: accounts.bot.address, price }));
}

/** Closes the ordinary loan, which the contract allows only because of the posted price. */
export async function closeOrdinaryLoan(accounts: Cast<Account>, as: Cast<Contracts>, run: Run) {
  return send(() => as.bot.loans.liquidate({ liquidator: accounts.bot.address, id: run.loanId }));
}

export async function repayPawn(as: Cast<Contracts>, run: Run) {
  return send(() => as.borrower.shop.repay({ id: run.pawnId }));
}

export async function look(contracts: Contracts, run: Run): Promise<Snapshot> {
  const [position, pawn] = await Promise.all([
    read(contracts.loans.position({ id: run.loanId })),
    read(contracts.shop.pawn({ id: run.pawnId })),
  ]);
  return { position, pawn, price: await read(contracts.loans.price({ feed: position.feed })) };
}

export const isClosed = (snapshot: Snapshot) =>
  snapshot.position.status === PositionStatus.Liquidated;
