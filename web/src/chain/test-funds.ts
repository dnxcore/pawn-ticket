import { fundAccount, type Account } from './account.ts';
import { UNIT } from './amount.ts';
import { balanceOf } from './balance.ts';
import { connect, type Contracts } from './contracts.ts';
import type { Deployment } from './network.ts';
import { send } from './send.ts';

/** Connects as a test account, creating it and handing it test tokens first if it needs them. */
export async function connectFunded(deployment: Deployment, account: Account): Promise<Contracts> {
  await fundAccount(account.address, deployment.network);
  const contracts = await connect(deployment, account);
  const id = account.address;
  const [fund, cash] = await Promise.all([
    balanceOf(contracts.fund, id),
    balanceOf(contracts.cash, id),
  ]);
  if (fund < 2n * UNIT || cash < 500n * UNIT) await send(() => contracts.faucet.drip({ to: id }));
  return contracts;
}
