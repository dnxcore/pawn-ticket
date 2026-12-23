import type { Token } from './contracts.ts';
import { read } from './send.ts';

/** Stellar's asset contract refuses to answer for an account that can't hold the asset yet. */
const NO_ACCOUNT_OR_TRUSTLINE = /Error\(Contract, #(6|13)\)/;

/** How much of a token someone has. Zero if they have never been able to hold it. */
export async function balanceOf(token: Token, id: string): Promise<bigint> {
  try {
    return await read(token.balance({ id }));
  } catch (error) {
    if (NO_ACCOUNT_OR_TRUSTLINE.test(String(error))) return 0n;
    throw error;
  }
}
