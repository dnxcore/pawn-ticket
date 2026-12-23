// Runs the whole product on a real network and checks every outcome. Each transaction is written to
// deployments/<network>-evidence.json, so anyone can look it up. Takes a few minutes, because one
// loan has to pass its due date.
//
//   npm run smoke            the local network
//   npm run smoke testnet    Stellar testnet

import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { Asset, Keypair, Operation, rpc, TransactionBuilder } from '@stellar/stellar-sdk';
import { testAccount } from '../web/src/chain/account.ts';
import { UNIT } from '../web/src/chain/amount.ts';
import { balanceOf } from '../web/src/chain/balance.ts';
import type { Contracts, Loan, Pawn } from '../web/src/chain/contracts.ts';
import { read, send } from '../web/src/chain/send.ts';
import { connectFunded } from '../web/src/chain/test-funds.ts';
import * as compare from '../web/src/compare/scenario.ts';
import { chosenNetwork, loadDeployment, saveJson } from './deployment.ts';

const network = chosenNetwork();
const deployment = loadDeployment(network);
const evidence: { story: string; what: string; hash: string }[] = [];

const person = () => {
  const key = Keypair.random();
  return { key, ...testAccount(key, network) };
};
const [borrower, lender, buyer, bot] = [person(), person(), person(), person()];
const accounts = { borrower, lender, bot };
const [as, asBuyer] = await Promise.all([
  compare.connectCast(deployment, accounts),
  connectFunded(deployment, buyer),
]);

const forfeited = await lendForOneMinute();
await sideBySide();
await soldTicket();
await holderWhoCannotBePaid();
await rushHour();
await forfeit(forfeited);

saveJson(`${network.name}-evidence.json`, evidence);
console.log(`\nAll checks passed. ${evidence.length} transactions saved to deployments/.`);

/** One bad price closes the ordinary loan and leaves the pawn loan alone. */
async function sideBySide() {
  const log = story('Side by side');
  const run = await compare.openBothLoans(deployment, accounts, as, log);
  const before = await compare.look(as.borrower, run);
  const tokens = await tokensOf(as.borrower, borrower.address);

  const refused = await compare.closeOrdinaryLoan(accounts, as, run).catch((error) => error);
  assert.match(String(refused), /still covers the debt/, 'a healthy loan must not be closable');
  log('Price feed posts $60', (await compare.postPrice(accounts, as, compare.BAD_PRICE)).hash);
  log('Ordinary loan is closed out', (await compare.closeOrdinaryLoan(accounts, as, run)).hash);

  const after = await compare.look(as.borrower, run);
  assert.ok(compare.isClosed(after));
  assert.deepEqual(after.pawn, before.pawn, 'the pawn loan must be exactly as it was');
  log('Price feed posts $100 again', (await compare.postPrice(accounts, as, 100n * UNIT)).hash);
  log('Borrower repays the pawn loan', (await compare.repayPawn(as, run)).hash);
  assert.equal(await tokensOf(as.borrower, borrower.address), tokens + UNIT);
}

/** The lender sells the ticket, and the buyer is the one who gets repaid. */
async function soldTicket() {
  const log = story('Sold ticket');
  const id = await lend(log, 7n * 24n * 3600n);
  const price = 61n * UNIT;
  log(
    'Lender asks $61',
    (await send(() => as.lender.shop.set_ticket_price({ id, ask: price }))).hash,
  );

  const [seller, holder] = [lender.address, buyer.address];
  const sellerBefore = await dollarsOf(as.lender, seller);
  const buyerBefore = await dollarsOf(as.lender, holder);
  const sale = await send(() => asBuyer.shop.buy_ticket({ buyer: holder, id, price }));
  log('Buyer pays $61 and becomes the holder, in one transaction', sale.hash);
  assert.equal(loanOf(await pawn(id)).holder, holder);
  assert.equal(await dollarsOf(as.lender, seller), sellerBefore + price);

  log('Borrower repays $62 to the buyer', (await send(() => as.borrower.shop.repay({ id }))).hash);
  assert.equal(await dollarsOf(as.lender, holder), buyerBefore + 1n * UNIT);
  assert.equal(await dollarsOf(as.lender, seller), sellerBefore + price);
}

/** A holder drops their trustline to dodge the repayment and keep the token. It doesn't work. */
async function holderWhoCannotBePaid() {
  const log = story('Holder who refuses the money');
  const id = await lend(log, 7n * 24n * 3600n);
  const amount = await dollarsOf(as.lender, lender.address);
  const away = () => as.lender.cash.transfer({ from: lender.address, to: buyer.address, amount });
  log('Lender empties their account', (await send(away)).hash);
  log('Lender removes their dollar trustline', await removeTrustline());

  const repaid = await send(() => as.borrower.shop.repay({ id }));
  log('Borrower repays anyway and gets the token back', repaid.hash);
  const { state } = await pawn(id);
  assert.equal(state.tag, 'Repaid');
  assert.equal(loanOf(await pawn(id)).uncollected, 62n * UNIT);

  log('Lender adds the trustline again', (await drip()).hash);
  const before = await dollarsOf(as.lender, lender.address);
  log('Lender collects the waiting $62', (await send(() => as.lender.shop.collect({ id }))).hash);
  assert.equal(await dollarsOf(as.lender, lender.address), before + 62n * UNIT);
}

/** Four people pawn at the same moment and want the same next number. Each still gets their own. */
async function rushHour() {
  const log = story('Everyone at once');
  const everyone = [
    { who: borrower, on: as.borrower },
    { who: lender, on: as.lender },
    { who: buyer, on: asBuyer },
    { who: bot, on: as.bot },
  ];
  const opened = await Promise.all(
    everyone.map(({ who, on }) =>
      send(() =>
        on.shop.open({ borrower: who.address, token: deployment.fundToken, amount: UNIT }),
      ),
    ),
  );
  for (const { hash, value } of opened) log(`Pawn number ${value} opened`, hash);
  assert.equal(new Set(opened.map(({ value }) => value)).size, everyone.length);
}

async function lendForOneMinute() {
  return lend(story('Forfeited loan'), 60n);
}

/** Nobody repays, so the holder takes the token, and not a moment before the due date. */
async function forfeit(id: number) {
  const log = story('Forfeited loan');
  const { due } = loanOf(await pawn(id));
  const tokens = await tokensOf(as.lender, lender.address);
  while (BigInt(await ledgerTime()) <= due) await sleep(2000);

  const late = await send(() => as.borrower.shop.repay({ id })).catch((error) => error);
  assert.match(String(late), /due date has passed/, 'repaying late must be refused');
  log('Lender claims the token', (await send(() => as.lender.shop.claim({ id }))).hash);
  assert.equal(await tokensOf(as.lender, lender.address), tokens + UNIT);
  assert.equal((await pawn(id)).state.tag, 'Forfeited');
}

/** The borrower pawns 1 token and takes $60 from the lender, for a $2 fee. */
async function lend(log: compare.Log, term: bigint): Promise<number> {
  const opened = await send(() =>
    as.borrower.shop.open({
      borrower: borrower.address,
      token: deployment.fundToken,
      amount: UNIT,
    }),
  );
  log('Borrower pawns 1 token', opened.hash);
  const id = opened.value;
  const good_until = BigInt(Math.floor(Date.now() / 1000) + 3600);
  const terms = { principal: 60n * UNIT, fee: 2n * UNIT, term, good_until };
  const offer = await send(() => as.lender.shop.make_offer({ lender: lender.address, id, terms }));
  log(`Lender offers $60 for ${term} seconds, for a $2 fee`, offer.hash);
  const accepted = await send(() => as.borrower.shop.accept({ id, n: offer.value }));
  log('Borrower accepts', accepted.hash);
  return id;
}

async function removeTrustline(): Promise<string> {
  const server = new rpc.Server(network.rpcUrl, { allowHttp: network.name === 'local' });
  const name = await read(as.lender.cash.name());
  const [code = '', issuer = ''] = name.split(':');
  const source = await server.getAccount(lender.address);
  const transaction = new TransactionBuilder(source, {
    fee: '1000',
    networkPassphrase: network.passphrase,
  })
    .addOperation(Operation.changeTrust({ asset: new Asset(code, issuer), limit: '0' }))
    .setTimeout(60)
    .build();
  transaction.sign(lender.key);
  const { hash } = await server.sendTransaction(transaction);
  const settled = await server.pollTransaction(hash, { attempts: 60 });
  assert.equal(settled.status, 'SUCCESS');
  return hash;
}

function drip() {
  return send(() => as.lender.faucet.drip({ to: lender.address }));
}

async function ledgerTime(): Promise<string> {
  const server = new rpc.Server(network.rpcUrl, { allowHttp: network.name === 'local' });
  return (await server.getLatestLedger()).closeTime;
}

function pawn(id: number): Promise<Pawn> {
  return read(as.borrower.shop.pawn({ id }));
}

function loanOf({ state }: Pawn): Loan {
  assert.ok('values' in state, 'expected a loan');
  return state.values[0];
}

function tokensOf(contracts: Contracts, id: string): Promise<bigint> {
  return balanceOf(contracts.fund, id);
}

function dollarsOf(contracts: Contracts, id: string): Promise<bigint> {
  return balanceOf(contracts.cash, id);
}

function story(name: string): compare.Log {
  console.log(`\n${name}`);
  return (what, hash) => {
    evidence.push({ story: name, what, hash });
    console.log(`  ${hash.slice(0, 10)}  ${what}`);
  };
}
