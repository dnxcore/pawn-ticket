import { useEffect, useRef, useState } from 'react';
import { fundAccount, type Account } from '../chain/account.ts';
import { formatAmount, formatDollars } from '../chain/amount.ts';
import { connect, type Contracts } from '../chain/contracts.ts';
import type { Deployment } from '../chain/network.ts';
import { send, type Sent } from '../chain/send.ts';
import { connectFunded } from '../chain/test-funds.ts';
import { connectWallet } from '../chain/wallet.ts';
import { testAccounts } from '../session.ts';
import { Address, Transaction } from '../ui/Address.tsx';
import { useTask } from '../ui/useTask.ts';
import { PawnForm } from './Forms.tsx';
import { isOn, type Shelf } from './rules.ts';
import { Ticket } from './Ticket.tsx';
import { useListings } from './useListings.ts';

const PEOPLE = [
  { role: 'borrower', name: 'Borrower', does: 'Pawns a token, picks an offer, repays' },
  { role: 'lender', name: 'Lender', does: 'Makes offers, can sell the ticket' },
  { role: 'buyer', name: 'Ticket buyer', does: 'Buys tickets from lenders' },
] as const;

type Person = (typeof PEOPLE)[number]['role'] | 'wallet';

const SHELVES: { shelf: Shelf; name: string; empty: string }[] = [
  {
    shelf: 'offers-wanted',
    name: 'Offers wanted',
    empty: 'Nobody is asking for a loan. As the borrower, pawn a token to start.',
  },
  {
    shelf: 'tickets-for-sale',
    name: 'Tickets for sale',
    empty: 'No tickets for sale. A lender can put one up once a loan is running.',
  },
  { shelf: 'mine', name: 'Mine', empty: 'This account has nothing open.' },
  { shelf: 'finished', name: 'Finished', empty: 'Nothing has finished yet.' },
];

/** Does one thing on the network as the current account. */
export type Act = (
  label: string,
  work: (contracts: Contracts, me: string) => Promise<Sent<unknown>>,
) => Promise<void>;

export function DeskPage({ deployment }: { deployment: Deployment }) {
  const accounts = useRef(testAccounts(deployment)).current;
  const [role, setRole] = useState<Person>('borrower');
  const [wallet, setWallet] = useState<Account>();
  const [shelf, setShelf] = useState<Shelf>('offers-wanted');
  const [last, setLast] = useState<{ label: string; hash: string }>();
  const own = role === 'wallet' ? wallet : undefined;
  const me = own ?? accounts[role === 'wallet' ? 'borrower' : role];
  const { listings, balances, stale, refresh } = useListings(deployment, me.address);
  const { busy, error, run } = useTask();
  const now = useClock();

  const act: Act = (label, work) =>
    run(label, async () => {
      // Test accounts are topped up as needed. A person's own wallet is only used for what they asked.
      const contracts = await (own ? connect : connectFunded)(deployment, me);
      const { hash } = await work(contracts, me.address);
      setLast({ label, hash });
      await refresh();
    });

  const pickWallet = () =>
    run('Asking your wallet', async () => {
      setWallet(await connectWallet(deployment.network));
      setRole('wallet');
    });

  const getTokens = () =>
    act('Get test tokens', async ({ faucet }, to) => {
      await fundAccount(to, deployment.network);
      return send(() => faucet.drip({ to }));
    });

  const shown = listings?.filter((listing) => isOn(shelf, listing, me.address));
  return (
    <>
      <section className="intro">
        <h1>Pawn desk</h1>
        <p>
          The whole product. Switch between the test accounts to play each side of a loan, or use
          your own wallet. Pick a two-minute loan to watch one run out.
        </p>
      </section>

      <section className="people" aria-label="Who you are">
        {PEOPLE.map((person) => (
          <button
            key={person.role}
            aria-pressed={role === person.role}
            onClick={() => setRole(person.role)}
          >
            <strong>{person.name}</strong>
            <span>{person.does}</span>
          </button>
        ))}
        <button aria-pressed={role === 'wallet'} disabled={!!busy} onClick={pickWallet}>
          <strong>My own wallet</strong>
          <span>Do any of it with Freighter</span>
        </button>
      </section>

      <section className="wallet">
        <div>
          <span className="label">You are</span>
          <Address value={me.address} network={deployment.network} />
        </div>
        <div>
          <span className="label">Fund tokens</span>
          <strong data-testid="fund-balance">{balances ? formatAmount(balances.fund) : '–'}</strong>
        </div>
        <div>
          <span className="label">Test dollars</span>
          <strong data-testid="cash-balance">
            {balances ? formatDollars(balances.cash) : '–'}
          </strong>
        </div>
        <button disabled={!!busy} onClick={getTokens}>
          Get test tokens
        </button>
      </section>

      <div className="desk-status">
        <p className="status" role="status">
          {busy && `${busy}…`}
          {!busy && last && (
            <>
              Done: {last.label.toLowerCase()}.{' '}
              <Transaction value={last.hash} network={deployment.network} />
            </>
          )}
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {stale && <p className="error">The network isn't answering. What you see may be old.</p>}
      </div>

      {(role === 'borrower' || own) && <PawnForm deployment={deployment} busy={!!busy} act={act} />}

      <div className="shelves" role="tablist">
        {SHELVES.map(({ shelf: name, name: title }) => (
          <button
            key={name}
            role="tab"
            aria-selected={shelf === name}
            onClick={() => setShelf(name)}
          >
            {title}{' '}
            <span className="count">
              {listings?.filter((listing) => isOn(name, listing, me.address)).length ?? ''}
            </span>
          </button>
        ))}
      </div>
      {!shown && <p className="empty">Reading the desk…</p>}
      {shown?.length === 0 && (
        <p className="empty">{SHELVES.find(({ shelf: name }) => name === shelf)?.empty}</p>
      )}
      <section className="tickets">
        {shown?.map((listing) => (
          <Ticket
            key={listing.id}
            listing={listing}
            deployment={deployment}
            me={me.address}
            now={now}
            busy={!!busy}
            act={act}
          />
        ))}
      </section>
    </>
  );
}

/** The time in unix seconds, ticking. */
function useClock(): number {
  const read = () => Math.floor(Date.now() / 1000);
  const [now, setNow] = useState(read);
  useEffect(() => {
    const timer = setInterval(() => setNow(read()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
