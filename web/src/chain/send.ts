import type { contract } from '@stellar/stellar-sdk';

export interface Sent<T> {
  hash: string;
  value: T;
}

/**
 * Signs and sends a transaction, waits until the network has settled it, and returns its hash and
 * result. Throws a readable error if the contract refused or the network failed it.
 */
export async function send<T>(
  pending: Promise<contract.AssembledTransaction<contract.Result<T> | T>>,
): Promise<Sent<T>> {
  const transaction = await pending;
  unwrap(transaction.result); // the dry run: a refusal shows up here, before anything is signed
  const sent = await transaction.signAndSend();
  const hash = sent.sendTransactionResponse?.hash;
  if (!hash) throw new Error('The network did not accept the transaction.');
  return { hash, value: unwrap(sent.result) };
}

/** Reads from a contract. Nothing is signed or sent. */
export async function read<T>(
  pending: Promise<contract.AssembledTransaction<contract.Result<T> | T>>,
): Promise<T> {
  return unwrap((await pending).result);
}

function unwrap<T>(result: contract.Result<T> | T): T {
  return isResult(result) ? result.unwrap() : result;
}

function isResult<T>(value: contract.Result<T> | T): value is contract.Result<T> {
  return typeof value === 'object' && value !== null && 'unwrap' in value && 'isErr' in value;
}
