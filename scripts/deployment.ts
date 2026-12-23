import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { NETWORKS, type Deployment, type Network } from '../web/src/chain/network.ts';

const file = (name: string) => new URL(`../deployments/${name}`, import.meta.url);

/** `npm run deploy testnet` picks testnet. Without a name it is the local network. */
export function chosenNetwork(): Network {
  const name = process.argv[2] ?? 'local';
  if (name === 'local' || name === 'testnet') return NETWORKS[name];
  throw new Error(`Unknown network "${name}". Use "local" or "testnet".`);
}

export function loadDeployment(network: Network): Deployment {
  const path = file(`${network.name}.json`);
  if (!existsSync(path))
    throw new Error(`Nothing deployed yet. Run: npm run deploy ${network.name}`);
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function saveJson(name: string, value: unknown): void {
  mkdirSync(file('.'), { recursive: true });
  writeFileSync(file(name), JSON.stringify(value, null, 2) + '\n');
}
