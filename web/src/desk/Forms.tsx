import { useState, type ReactNode, type SubmitEvent } from 'react';
import { formatDollars, parseAmount } from '../chain/amount.ts';
import type { Deployment } from '../chain/network.ts';
import { send } from '../chain/send.ts';
import { formatDuration } from '../ui/time.ts';
import type { Act } from './DeskPage.tsx';

const LENGTHS = [2 * 60, 24 * 3600, 7 * 24 * 3600, 30 * 24 * 3600, 90 * 24 * 3600];
const GOOD_FOR = [10 * 60, 3600, 24 * 3600];

interface FormProps {
  busy: boolean;
  act: Act;
}

export function PawnForm({ deployment, busy, act }: FormProps & { deployment: Deployment }) {
  const [text, setText] = useState('1');
  const amount = parseAmount(text);
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (!amount) return;
    void act('Pawn your token', ({ shop }, borrower) =>
      send(() => shop.open({ borrower, token: deployment.fundToken, amount })),
    );
  };
  return (
    <form className="form" onSubmit={submit}>
      <Field label="Pawn this many fund tokens">
        <input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <button className="primary" disabled={busy || !amount}>
        Pawn and ask for offers
      </button>
      <p className="hint">You can take it back at any time until you accept an offer.</p>
    </form>
  );
}

export function OfferForm({ id, busy, act }: FormProps & { id: number }) {
  const [loan, setLoan] = useState('60');
  const [charge, setCharge] = useState('2');
  const [term, setTerm] = useState(LENGTHS[2]!);
  const [goodFor, setGoodFor] = useState(GOOD_FOR[1]!);
  const principal = parseAmount(loan);
  const fee = parseAmount(charge);
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (!principal || fee === undefined) return;
    const good_until = BigInt(Math.floor(Date.now() / 1000) + goodFor);
    const terms = { principal, fee, term: BigInt(term), good_until };
    void act('Make an offer', ({ shop }, lender) =>
      send(() => shop.make_offer({ lender, id, terms })),
    );
  };
  return (
    <form className="form offer" onSubmit={submit}>
      <Field label="Loan, $">
        <input inputMode="decimal" value={loan} onChange={(e) => setLoan(e.target.value)} />
      </Field>
      <Field label="Fee, $">
        <input inputMode="decimal" value={charge} onChange={(e) => setCharge(e.target.value)} />
      </Field>
      <Field label="For">
        <Lengths value={term} choices={LENGTHS} onChange={setTerm} />
      </Field>
      <Field label="Offer good for">
        <Lengths value={goodFor} choices={GOOD_FOR} onChange={setGoodFor} />
      </Field>
      <button className="primary" disabled={busy || !principal || fee === undefined}>
        Make offer
      </button>
      {!!principal && fee !== undefined && (
        <p className="hint">
          You pay {formatDollars(principal)} in now. You get {formatDollars(principal + fee)} back
          by the due date, or the token.
        </p>
      )}
    </form>
  );
}

export function AskForm({ id, ask, busy, act }: FormProps & { id: number; ask: bigint | null }) {
  const [text, setText] = useState('61');
  const price = parseAmount(text);
  if (ask !== null) {
    return (
      <button
        disabled={busy}
        onClick={() =>
          act('Take the ticket off sale', ({ shop }) =>
            send(() => shop.set_ticket_price({ id, ask: null })),
          )
        }
      >
        Take off sale
      </button>
    );
  }
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (!price) return;
    void act('Put the ticket up for sale', ({ shop }) =>
      send(() => shop.set_ticket_price({ id, ask: price })),
    );
  };
  return (
    <form className="form ask" onSubmit={submit}>
      <Field label="Sell the ticket for, $">
        <input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <button disabled={busy || !price}>Put up for sale</button>
    </form>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label>
      <span>{label}</span>
      {children}
    </label>
  );
}

interface LengthsProps {
  value: number;
  choices: number[];
  onChange: (seconds: number) => void;
}

function Lengths({ value, choices, onChange }: LengthsProps) {
  return (
    <select value={value} onChange={(event) => onChange(Number(event.target.value))}>
      {choices.map((seconds) => (
        <option key={seconds} value={seconds}>
          {formatDuration(seconds)}
        </option>
      ))}
    </select>
  );
}
