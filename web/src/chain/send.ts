import { rpc, type contract } from '@stellar/stellar-sdk';

type Pending<T> = Promise<contract.AssembledTransaction<contract.Result<T> | T>>;

export interface Sent<T> {
  hash: string;
  value: T;
}

const ATTEMPTS = 4;

/**
 * Prepares, signs and sends a transaction, waits until the network has settled it, and returns its
 * hash and result. Throws a readable error if the contract refuses.
 *
 * Every transaction is tried out first, and lists in advance what it will touch. If someone else gets
 * in between, say by opening the pawn number this one was about to use, the network undoes it. That
 * costs a tiny fee and changes nothing, so it is prepared again from the new state, which either
 * works or says why it can't.
 */
export async function send<T>(prepare: () => Pending<T>): Promise<Sent<T>> {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const transaction = await prepare();
    unwrap(transaction.result); // a refusal shows up here, before anything is signed
    const sent = await transaction.signAndSend();
    const hash = sent.sendTransactionResponse?.hash;
    const status = sent.getTransactionResponse?.status;
    if (hash && status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return { hash, value: unwrap(sent.result) };
    }
  }
  throw new Error(
    'The network is busy and undid the transaction each time. Try again in a minute.',
  );
}

/** Reads from a contract. Nothing is signed or sent. */
export async function read<T>(pending: Pending<T>): Promise<T> {
  return unwrap((await pending).result);
}

function unwrap<T>(result: contract.Result<T> | T): T {
  return isResult(result) ? result.unwrap() : result;
}

function isResult<T>(value: contract.Result<T> | T): value is contract.Result<T> {
  return typeof value === 'object' && value !== null && 'unwrap' in value && 'isErr' in value;
}
