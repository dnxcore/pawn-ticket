import freighter from '@stellar/freighter-api';
import type { Account } from './account.ts';
import type { Network } from './network.ts';

const GET_FREIGHTER = 'Install the Freighter wallet (now called Varial) to use your own account.';

/** Asks the person's Freighter browser wallet for their address, and signs with it from then on. */
export async function connectWallet(network: Network): Promise<Account> {
  const { isConnected } = await freighter.isConnected();
  if (!isConnected) throw new Error(GET_FREIGHTER);
  const { address } = check(await freighter.requestAccess());
  const { networkPassphrase } = check(await freighter.getNetworkDetails());
  if (networkPassphrase !== network.passphrase) {
    throw new Error(
      `Your wallet is on another network. Switch it to ${network.name} and try again.`,
    );
  }
  return {
    address,
    signTransaction: async (transaction) =>
      check(
        await freighter.signTransaction(transaction, {
          networkPassphrase: network.passphrase,
          address,
        }),
      ),
  };
}

function check<T extends { error?: { message: string } }>(answer: T): T {
  if (answer.error) throw new Error(`Your wallet said: ${answer.error.message}`);
  return answer;
}
