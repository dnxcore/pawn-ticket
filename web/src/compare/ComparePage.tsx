import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDollars } from '../chain/amount.ts';
import { connect, type Contracts } from '../chain/contracts.ts';
import type { Deployment } from '../chain/network.ts';
import { forget, load, save, testAccounts } from '../session.ts';
import { Transaction } from '../ui/Address.tsx';
import { useTask } from '../ui/useTask.ts';
import { OrdinaryCard, PawnCard } from './LoanCards.tsx';
import {
  BAD_PRICE,
  closeOrdinaryLoan,
  connectCast,
  FAIR_PRICE,
  isClosed,
  look,
  openBothLoans,
  postPrice,
  repayPawn,
  type Cast,
  type Run,
  type Snapshot,
} from './scenario.ts';

interface Entry {
  what: string;
  hash: string;
}

interface SavedRun {
  run: Run;
  log: Entry[];
}

export function ComparePage({ deployment }: { deployment: Deployment }) {
  const accounts = useRef(testAccounts(deployment)).current;
  const [saved, setSaved] = useState(() => load<SavedRun>(deployment, 'run'));
  const [log, setLog] = useState<Entry[]>(saved?.log ?? []);
  const [seen, setSeen] = useState<Snapshot>();
  const { busy, error, run: start } = useTask();
  const cast = useRef<Promise<Cast<Contracts>>>(undefined);
  const run = saved?.run;

  const connected = useCallback(() => {
    cast.current ??= connectCast(deployment, accounts);
    cast.current.catch(() => (cast.current = undefined)); // so that the next try starts over
    return cast.current;
  }, [deployment, accounts]);

  // What the cards show always comes from the network, never from what a button was meant to do.
  const refresh = useCallback(
    async (run: Run) => setSeen(await look(await connect(deployment), run)),
    [deployment],
  );

  useEffect(() => {
    if (run && !seen) void start('Reading both loans', () => refresh(run));
  }, [run, seen, start, refresh]);

  const note = (what: string, hash: string) => setLog((entries) => [...entries, { what, hash }]);
  useEffect(() => {
    if (run) save(deployment, 'run', { run, log } satisfies SavedRun);
  }, [deployment, run, log]);

  const setUp = () =>
    start('Making three test accounts and getting test tokens', async (say) => {
      setLog([]);
      const as = await connected();
      say('Opening both loans');
      const opened = await openBothLoans(deployment, accounts, as, (what, hash) => {
        note(what, hash);
        say(what);
      });
      await refresh(opened);
      setSaved({ run: opened, log: [] });
    });

  const crash = (run: Run, price: bigint) =>
    start('Posting a wrong price of $60', async (say) => {
      const as = await connected();
      if (price !== BAD_PRICE) {
        note('Price feed posts $60', (await postPrice(accounts, as, BAD_PRICE)).hash);
        await refresh(run);
      }
      say('A bot closes the ordinary loan');
      note('Ordinary loan is closed out', (await closeOrdinaryLoan(accounts, as, run)).hash);
      await refresh(run);
    });

  const correct = (run: Run) =>
    start('Posting the right price again', async () => {
      const as = await connected();
      note('Price feed posts $100 again', (await postPrice(accounts, as, FAIR_PRICE)).hash);
      await refresh(run);
    });

  const repay = (run: Run) =>
    start('Repaying the pawn loan', async () => {
      const as = await connected();
      note('Borrower repays $62 and gets the token back', (await repayPawn(as, run)).hash);
      await refresh(run);
    });

  const startOver = () => {
    forget(deployment, 'run');
    cast.current = undefined; // connecting again tops the test accounts up for another run
    setSaved(undefined);
    setSeen(undefined);
    setLog([]);
  };

  const closed = seen && isClosed(seen);
  const repaid = seen?.pawn.state.tag === 'Repaid';
  return (
    <>
      <section className="intro">
        <h1>One wrong price. Two loans.</h1>
        <p>
          The same token backs an ordinary loan and a pawn loan. Post a wrong price and see which
          one the borrower still has afterwards. Every button sends real transactions.
        </p>
      </section>

      <section className="board" aria-label="Price and actions">
        <Price value={seen?.price} />
        <div className="controls">
          {!run && (
            <button className="primary" disabled={!!busy} onClick={setUp}>
              Set up both loans
            </button>
          )}
          {run && seen && !closed && (
            <button className="danger" disabled={!!busy} onClick={() => crash(run, seen.price)}>
              Bad price: minus 40%
            </button>
          )}
          {run && closed && seen.price !== FAIR_PRICE && (
            <button disabled={!!busy} onClick={() => correct(run)}>
              Price corrects itself
            </button>
          )}
          {run && closed && !repaid && (
            <button className="primary" disabled={!!busy} onClick={() => repay(run)}>
              Repay the pawn loan
            </button>
          )}
          {run && closed && repaid && (
            <button disabled={!!busy} onClick={startOver}>
              Run it again
            </button>
          )}
          <p className="status" role="status">
            {busy ? `${busy}…` : hint(seen)}
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
      </section>

      <section className="pair">
        <OrdinaryCard position={seen?.position} price={seen?.price} />
        <PawnCard pawn={seen?.pawn} />
      </section>

      {closed && repaid && <Outcome />}
      {log.length > 0 && (
        <section className="log">
          <h2>What happened on the network</h2>
          <ol>
            {log.map(({ what, hash }) => (
              <li key={hash}>
                <span>{what}</span>
                <Transaction value={hash} network={deployment.network} />
              </li>
            ))}
          </ol>
        </section>
      )}
      <Catch />
    </>
  );
}

function hint(seen: Snapshot | undefined): string {
  if (!seen)
    return 'Takes about a minute. You need no wallet: the page makes its own test accounts.';
  if (!isClosed(seen)) return 'Both loans are healthy. The page plays the price feed and the bot.';
  if (seen.pawn.state.tag !== 'Repaid') return 'The pawn loan is exactly as it was.';
  return 'Done. The ordinary loan cost the borrower the token. The pawn loan gave it back.';
}

function Price({ value }: { value: bigint | undefined }) {
  const wrong = value !== undefined && value < FAIR_PRICE;
  return (
    <div className={wrong ? 'price wrong' : 'price'}>
      <span className="label">Posted price of 1 FUND (mock feed)</span>
      <strong data-testid="price">{value === undefined ? '$ –' : formatDollars(value)}</strong>
      <span className="label">
        {wrong ? 'Wrong. The token is still worth $100.' : 'Only the ordinary loan reads this.'}
      </span>
    </div>
  );
}

function Outcome() {
  return (
    <section className="outcome">
      <h2>What the borrower is left with</h2>
      <dl>
        <div>
          <dt>Ordinary loan</dt>
          <dd>
            Kept the $60. Lost a token worth $100. <strong>$40 worse off</strong>, because of a
            price that was wrong for a moment.
          </dd>
        </div>
        <div>
          <dt>Pawn loan</dt>
          <dd>
            Paid the $2 fee. <strong>Has the token back.</strong>
          </dd>
        </div>
      </dl>
    </section>
  );
}

function Catch() {
  return (
    <section className="catch">
      <h2>What a pawn loan asks in return</h2>
      <ul>
        <li>
          <strong>The due date is final.</strong> Miss it and the whole token goes to the ticket
          holder, even if it is worth far more than the loan.
        </li>
        <li>
          <strong>Expect smaller loans and a fee.</strong> If the price falls for real, the lender
          can't get out by closing the loan, so they charge for that risk.
        </li>
        <li>
          <strong>Someone has to want the deal.</strong> There is no pool. A loan happens only if a
          lender makes an offer. They can leave early by <a href="#desk">selling the ticket</a>.
        </li>
      </ul>
    </section>
  );
}
