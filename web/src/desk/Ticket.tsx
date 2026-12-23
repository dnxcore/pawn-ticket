import type { ReactNode } from 'react';
import { formatAmount, formatDollars } from '../chain/amount.ts';
import type { Loan, Pawn } from '../chain/contracts.ts';
import type { Deployment } from '../chain/network.ts';
import { send } from '../chain/send.ts';
import { Address } from '../ui/Address.tsx';
import { formatDate, formatDuration } from '../ui/time.ts';
import type { Act } from './DeskPage.tsx';
import { AskForm, OfferForm } from './Forms.tsx';
import { actionsFor, isPastDue, isStale, loanOf, type Listing } from './rules.ts';

interface Props {
  listing: Listing;
  deployment: Deployment;
  me: string;
  now: number;
  busy: boolean;
  act: Act;
}

export function Ticket({ listing, deployment, me, now, busy, act }: Props) {
  const { id, pawn } = listing;
  const loan = loanOf(pawn);
  const can = actionsFor(listing, me, now);
  const known = pawn.token === deployment.fundToken;
  const who = (address: string) =>
    address === me ? 'you' : <Address value={address} network={deployment.network} />;

  return (
    <article className="ticket" data-testid={`ticket-${id}`}>
      <header>
        <span className="number">No. {String(id).padStart(5, '0')}</span>
        <span className={`state ${pawn.state.tag.toLowerCase()}`}>{stateName(pawn, now)}</span>
      </header>
      <h3>
        {formatAmount(pawn.amount)} {known ? 'FUND' : 'of an unknown token'}
      </h3>
      {!known && (
        <p className="error">
          This page doesn't know this token:{' '}
          <Address value={pawn.token} network={deployment.network} />. Check it before you lend.
        </p>
      )}
      <dl>
        <Row name="Borrower">{who(pawn.borrower)}</Row>
        {loan && <LoanRows loan={loan} active={pawn.state.tag === 'Active'} now={now} who={who} />}
      </dl>

      <Offers listing={listing} me={me} now={now} busy={busy} act={act} />

      <div className="actions">
        {can.has('offer') && known && <OfferForm id={id} busy={busy} act={act} />}
        {can.has('cancel') && (
          <button
            disabled={busy}
            onClick={() =>
              act('Take the token back', ({ shop }) => send(() => shop.cancel({ id })))
            }
          >
            Take the token back
          </button>
        )}
        {can.has('repay') && loan && (
          <button
            className="primary"
            disabled={busy}
            onClick={() => act('Repay the loan', ({ shop }) => send(() => shop.repay({ id })))}
          >
            Repay {formatDollars(loan.principal + loan.fee)}
          </button>
        )}
        {can.has('claim') && (
          <button
            className="primary"
            disabled={busy}
            onClick={() => act('Claim the token', ({ shop }) => send(() => shop.claim({ id })))}
          >
            Claim the token
          </button>
        )}
        {can.has('collect') && loan && (
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              act('Collect the repayment', ({ shop }) => send(() => shop.collect({ id })))
            }
          >
            Collect {formatDollars(loan.uncollected)}
          </button>
        )}
        {can.has('buy-ticket') && loan?.ask && (
          <BuyButton id={id} loan={loan} ask={loan.ask} now={now} busy={busy} act={act} />
        )}
        {can.has('price-ticket') && loan && (
          <AskForm id={id} ask={loan.ask} busy={busy} act={act} />
        )}
      </div>
    </article>
  );
}

interface LoanRowsProps {
  loan: Loan;
  active: boolean;
  now: number;
  who: (address: string) => ReactNode;
}

function LoanRows({ loan, active, now, who }: LoanRowsProps) {
  const late = isPastDue(loan, now);
  return (
    <>
      <Row name="Ticket holder">{who(loan.holder)}</Row>
      <Row name="Borrowed">{formatDollars(loan.principal)}</Row>
      <Row name="To repay">{formatDollars(loan.principal + loan.fee)}</Row>
      <Row name="Due">
        {formatDate(Number(loan.due))}
        {active && (late ? ' (passed)' : ` (${formatDuration(Number(loan.due) - now)} left)`)}
      </Row>
      {loan.ask !== null && <Row name="Ticket price">{formatDollars(loan.ask)}</Row>}
    </>
  );
}

type BuyProps = Pick<Props, 'now' | 'busy' | 'act'> & { id: number; loan: Loan; ask: bigint };

function BuyButton({ id, loan, ask, now, busy, act }: BuyProps) {
  const back = loan.principal + loan.fee;
  return (
    <>
      <p className="hint">
        Pay {formatDollars(ask)} now.{' '}
        {isPastDue(loan, now)
          ? 'Nobody repaid in time, so you can claim the token straight away.'
          : `Get ${formatDollars(back)} if the borrower repays, or the token if they don't.`}
      </p>
      <button
        className="primary"
        disabled={busy}
        onClick={() =>
          act('Buy the ticket', ({ shop }, buyer) =>
            send(() => shop.buy_ticket({ buyer, id, price: ask })),
          )
        }
      >
        Buy the ticket for {formatDollars(ask)}
      </button>
    </>
  );
}

function Offers({ listing, me, now, busy, act }: Omit<Props, 'deployment'>) {
  const { id, pawn, offers } = listing;
  const open = pawn.state.tag === 'Open';
  const shown = [...offers].filter(([, offer]) => open || offer.lender === me);
  if (shown.length === 0) return open ? <p className="hint">No offers yet.</p> : null;
  return (
    <ul className="offers">
      {shown.map(([n, offer]) => {
        const { principal, fee, term, good_until } = offer.terms;
        const stale = isStale(offer, now);
        return (
          <li key={n}>
            <div>
              <strong>{formatDollars(principal)}</strong> for {formatDuration(Number(term))}, fee{' '}
              {formatDollars(fee)}
              <span className="hint">
                {stale
                  ? 'No longer good'
                  : `Good for another ${formatDuration(Number(good_until) - now)}`}
              </span>
            </div>
            {open && pawn.borrower === me && !stale && (
              <button
                className="primary"
                disabled={busy}
                onClick={() =>
                  act('Accept the offer', ({ shop }) => send(() => shop.accept({ id, n })))
                }
              >
                Accept
              </button>
            )}
            {offer.lender === me && (
              <button
                disabled={busy}
                onClick={() =>
                  act('Withdraw the offer', ({ shop }) =>
                    send(() => shop.withdraw_offer({ id, n })),
                  )
                }
              >
                Withdraw
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function stateName(pawn: Pawn, now: number): string {
  const loan = loanOf(pawn);
  switch (pawn.state.tag) {
    case 'Open':
      return 'Wants offers';
    case 'Active':
      return loan && isPastDue(loan, now) ? 'Past due' : 'Running';
    case 'Repaid':
      return 'Repaid';
    case 'Forfeited':
      return 'Token claimed';
    case 'Cancelled':
      return 'Taken back';
  }
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}
