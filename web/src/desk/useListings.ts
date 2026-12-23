import { useCallback, useEffect, useState } from 'react';
import { balanceOf } from '../chain/balance.ts';
import { connect, type Contracts } from '../chain/contracts.ts';
import type { Deployment } from '../chain/network.ts';
import { read } from '../chain/send.ts';
import type { Listing } from './rules.ts';

/** How many pawns the desk shows, newest first. Older ones stay in the contract. */
const PAGE = 24;
const OFFERS = 20;
const EVERY = 6_000;

export interface Balances {
  fund: bigint;
  cash: bigint;
}

interface Desk {
  listings: Listing[] | undefined;
  balances: Balances | undefined;
  /** True if the last look at the network failed, so what is shown may be old. */
  stale: boolean;
  refresh: () => Promise<void>;
}

/** Reads the newest pawns and one account's balances, and keeps them fresh. */
export function useListings(deployment: Deployment, me: string): Desk {
  const [listings, setListings] = useState<Listing[]>();
  const [balances, setBalances] = useState<Balances>();
  const [stale, setStale] = useState(false);

  const refresh = useCallback(async () => {
    const contracts = await connected(deployment);
    const [listings, fund, cash] = await Promise.all([
      readListings(contracts),
      balanceOf(contracts.fund, me),
      balanceOf(contracts.cash, me),
    ]);
    setListings(listings);
    setBalances({ fund, cash });
  }, [deployment, me]);

  useEffect(() => {
    let current = true;
    const look = () =>
      refresh().then(
        () => current && setStale(false),
        () => current && setStale(true),
      );
    setBalances(undefined);
    void look();
    const timer = setInterval(look, EVERY);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [refresh]);

  return { listings, balances, stale, refresh };
}

let reader: Promise<Contracts> | undefined;
function connected(deployment: Deployment): Promise<Contracts> {
  reader ??= connect(deployment);
  reader.catch(() => (reader = undefined));
  return reader;
}

async function readListings({ shop }: Contracts): Promise<Listing[]> {
  const count = await read(shop.count());
  const from = Math.max(0, count - PAGE);
  const pawns = await read(shop.pawns({ from, limit: PAGE }));
  const listings = await Promise.all(
    pawns.map(async (pawn, index) => {
      const id = from + index;
      if (pawn.offers === 0) return { id, pawn, offers: new Map() };
      const newest = Math.max(0, pawn.offers - OFFERS);
      const offers = await read(shop.offers({ id, from: newest, limit: OFFERS }));
      return { id, pawn, offers: new Map(offers) };
    }),
  );
  return listings.reverse();
}
