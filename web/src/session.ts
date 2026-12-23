import { Keypair } from '@stellar/stellar-sdk';
import { testAccount, type Account } from './chain/account.ts';
import type { Deployment } from './chain/network.ts';

const deployments = import.meta.glob<Deployment>('../../deployments/{testnet,local}.json', {
  eager: true,
  import: 'default',
});

/** The deployment this page talks to: testnet, unless it was started with VITE_NETWORK=local. */
export const deployment: Deployment | undefined =
  deployments[`../../deployments/${import.meta.env.VITE_NETWORK ?? 'testnet'}.json`];

export const ROLES = ['borrower', 'lender', 'buyer', 'bot'] as const;
export type Role = (typeof ROLES)[number];

/**
 * The page's own test accounts. Their keys live in this browser only and hold nothing of value,
 * which is what lets someone try everything without a wallet.
 */
export function testAccounts(deployment: Deployment): Record<Role, Account> {
  const saved = load<Partial<Record<Role, string>>>(deployment, 'accounts') ?? {};
  const secrets = Object.fromEntries(
    ROLES.map((role) => [role, saved[role] ?? Keypair.random().secret()]),
  ) as Record<Role, string>;
  save(deployment, 'accounts', secrets);
  return Object.fromEntries(
    ROLES.map((role) => [role, testAccount(Keypair.fromSecret(secrets[role]), deployment.network)]),
  ) as Record<Role, Account>;
}

// Saved per deployment, so a new deployment starts clean.
const key = (deployment: Deployment, name: string) =>
  `pawn-ticket:${deployment.pawnShop.slice(0, 12)}:${name}`;

export function load<T>(deployment: Deployment, name: string): T | undefined {
  const text = localStorage.getItem(key(deployment, name));
  return text ? (JSON.parse(text) as T) : undefined;
}

export function save(deployment: Deployment, name: string, value: unknown): void {
  localStorage.setItem(key(deployment, name), JSON.stringify(value));
}

export function forget(deployment: Deployment, name: string): void {
  localStorage.removeItem(key(deployment, name));
}
