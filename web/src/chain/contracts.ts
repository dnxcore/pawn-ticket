import { contract } from '@stellar/stellar-sdk';
import type { Account } from './account.ts';
import type { Deployment } from './network.ts';

// These types mirror contracts/*/src. Amounts are bigints with 7 decimals, times are unix seconds.

export interface Terms {
  principal: bigint;
  fee: bigint;
  term: bigint;
  good_until: bigint;
}

export interface Offer {
  lender: string;
  terms: Terms;
}

export interface Loan {
  principal: bigint;
  fee: bigint;
  due: bigint;
  holder: string;
  ask: bigint | null;
  uncollected: bigint;
}

export type PawnState =
  { tag: 'Open' | 'Cancelled' } | { tag: 'Active' | 'Repaid' | 'Forfeited'; values: [Loan] };

export interface Pawn {
  borrower: string;
  token: string;
  amount: bigint;
  offers: number;
  state: PawnState;
}

export interface Position {
  borrower: string;
  feed: string;
  token: string;
  collateral: bigint;
  debt: bigint;
  status: PositionStatus;
}

export const PositionStatus = { Open: 0, Repaid: 1, Liquidated: 2 } as const;
export type PositionStatus = (typeof PositionStatus)[keyof typeof PositionStatus];

/** A contract method: takes named arguments and gives back a transaction, already simulated. */
type Method<Args, Out> = (args: Args) => Promise<contract.AssembledTransaction<Out>>;
type Getter<Out> = () => Promise<contract.AssembledTransaction<Out>>;
type Result<T> = contract.Result<T>;

export interface PawnShop {
  open: Method<{ borrower: string; token: string; amount: bigint }, Result<number>>;
  cancel: Method<{ id: number }, Result<void>>;
  make_offer: Method<{ lender: string; id: number; terms: Terms }, Result<number>>;
  withdraw_offer: Method<{ id: number; n: number }, Result<void>>;
  accept: Method<{ id: number; n: number }, Result<void>>;
  repay: Method<{ id: number }, Result<void>>;
  claim: Method<{ id: number }, Result<void>>;
  collect: Method<{ id: number }, Result<void>>;
  set_ticket_price: Method<{ id: number; ask: bigint | null }, Result<void>>;
  buy_ticket: Method<{ buyer: string; id: number; price: bigint }, Result<void>>;
  count: Getter<number>;
  pawn: Method<{ id: number }, Result<Pawn>>;
  pawns: Method<{ from: number; limit: number }, Result<Pawn[]>>;
  offers: Method<{ id: number; from: number; limit: number }, Result<Map<number, Offer>>>;
}

export interface PriceLoanMock {
  post_price: Method<{ feed: string; price: bigint }, Result<void>>;
  open: Method<
    { borrower: string; feed: string; token: string; collateral: bigint; debt: bigint },
    Result<number>
  >;
  repay: Method<{ id: number }, Result<void>>;
  liquidate: Method<{ liquidator: string; id: number }, Result<void>>;
  price: Method<{ feed: string }, Result<bigint>>;
  position: Method<{ id: number }, Result<Position>>;
}

export interface FaucetMock {
  drip: Method<{ to: string }, null>;
}

export interface Token {
  name: Getter<string>;
  balance: Method<{ id: string }, bigint>;
  transfer: Method<{ from: string; to: string; amount: bigint }, null>;
}

export interface Contracts {
  shop: PawnShop;
  loans: PriceLoanMock;
  faucet: FaucetMock;
  fund: Token;
  cash: Token;
}

/**
 * Connects to every contract of a deployment. The descriptions of their methods are read from the
 * network, so they always match what is deployed. Without an account you can only read.
 */
export async function connect(deployment: Deployment, account?: Account): Promise<Contracts> {
  const { rpcUrl, passphrase } = deployment.network;
  const at = <T>(contractId: string) =>
    contract.Client.from<T>({
      contractId,
      rpcUrl,
      networkPassphrase: passphrase,
      allowHttp: rpcUrl.startsWith('http://'),
      ...(account && { publicKey: account.address, signTransaction: account.signTransaction }),
    });
  const [shop, loans, faucet, fund, cash] = await Promise.all([
    at<PawnShop>(deployment.pawnShop),
    at<PriceLoanMock>(deployment.priceLoanMock),
    at<FaucetMock>(deployment.faucetMock),
    at<Token>(deployment.fundToken),
    at<Token>(deployment.cashToken),
  ]);
  return { shop, loans, faucet, fund, cash };
}
