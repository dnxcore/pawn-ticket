import type { ReactNode } from 'react';
import { formatAmount, formatDollars } from '../chain/amount.ts';
import { PositionStatus, type Pawn, type Position } from '../chain/contracts.ts';
import { formatDate } from '../ui/time.ts';
import { FEE, LOAN, TOKENS } from './scenario.ts';

/** From contracts/price-loan-mock: anyone may close the loan at 80% of the collateral's value. */
const CLOSE_AT = 0.8;

export function OrdinaryCard(props: { position: Position | undefined; price: bigint | undefined }) {
  const { position, price } = props;
  const closed = position?.status === PositionStatus.Liquidated;
  const debt = position?.debt ?? LOAN;
  const collateral = position?.collateral ?? TOKENS;
  const share = price && position ? Number(debt) / (Number(collateral) * (Number(price) / 1e7)) : 0;
  const closingPrice = Number(debt) / Number(collateral) / CLOSE_AT;
  return (
    <article className="card ordinary" data-testid="ordinary">
      <header>
        <h2>Ordinary loan</h2>
        <span className="tag">Mock, for comparison</span>
      </header>
      <dl>
        <Row name="Token held">{closed ? 'None. A bot took it.' : fund(collateral)}</Row>
        <Row name="Borrowed">{formatDollars(debt)}</Row>
        <Row name="Can be closed early">Yes, at a posted ${closingPrice.toFixed(0)} or less</Row>
      </dl>
      <div className="meter" aria-label="Debt as a share of the token's posted value">
        <span style={{ width: `${Math.min(100, closed ? 100 : share * 100)}%` }} />
        <i style={{ left: `${CLOSE_AT * 100}%` }} />
      </div>
      <p className="meter-label">
        {closed
          ? 'Debt reached the limit at the posted price'
          : `Debt is ${position ? `${Math.round(share * 100)}%` : '–'} of the posted value. The limit is 80%.`}
      </p>
      {closed && <Stamp tone="bad">Closed out</Stamp>}
    </article>
  );
}

export function PawnCard({ pawn }: { pawn: Pawn | undefined }) {
  const loan = pawn && 'values' in pawn.state ? pawn.state.values[0] : undefined;
  const repaid = pawn?.state.tag === 'Repaid';
  return (
    <article className="card pawn" data-testid="pawn">
      <header>
        <h2>Pawn loan</h2>
        <span className="tag">The product</span>
      </header>
      <dl>
        <Row name="Token held">
          {repaid ? 'None. It is back with the borrower.' : fund(pawn?.amount ?? TOKENS)}
        </Row>
        <Row name="Borrowed">{formatDollars(loan?.principal ?? LOAN)}</Row>
        <Row name="Can be closed early">No, it never reads a price</Row>
        <Row name="To repay">
          {formatDollars((loan?.principal ?? LOAN) + (loan?.fee ?? FEE))}
          {loan ? ` by ${formatDate(Number(loan.due))}` : ' within 7 days'}
        </Row>
      </dl>
      {repaid && <Stamp tone="good">Repaid</Stamp>}
      {pawn?.state.tag === 'Forfeited' && <Stamp tone="bad">Forfeited</Stamp>}
    </article>
  );
}

const fund = (amount: bigint) => `${formatAmount(amount)} FUND`;

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Stamp({ tone, children }: { tone: 'good' | 'bad'; children: string }) {
  return <span className={`stamp ${tone}`}>{children}</span>;
}
