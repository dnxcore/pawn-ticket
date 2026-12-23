import { contract, Keypair } from '@stellar/stellar-sdk';
import type { Network } from './network.ts';

/** Anyone who can sign: a throwaway test account, or a person's own wallet. */
export interface Account {
  address: string;
  signTransaction: contract.SignTransaction;
}

export function testAccount(keypair: Keypair, network: Network): Account {
  return {
    address: keypair.publicKey(),
    signTransaction: contract.basicNodeSigner(keypair, network.passphrase).signTransaction,
  };
}

/** Creates the account on the test network, with XLM for fees. Does nothing if it already exists. */
export async function fundAccount(address: string, network: Network): Promise<void> {
  const response = await fetch(`${network.friendbotUrl}?addr=${address}`);
  if (response.ok) return;
  const body = await response.text();
  if (/already|op_already_exists/i.test(body)) return;
  throw new Error(`The network's faucet refused to create an account (${response.status}).`);
}
