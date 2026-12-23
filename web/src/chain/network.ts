import { Networks } from '@stellar/stellar-sdk';

export interface Network {
  name: 'testnet' | 'local';
  rpcUrl: string;
  passphrase: string;
  /** Gives new test accounts some XLM for fees. Only test networks have one. */
  friendbotUrl: string;
  /** Where to look a transaction or contract up. The local network has no public explorer. */
  explorerUrl?: string;
}

/** Written by `npm run deploy` to `deployments/<network>.json`. */
export interface Deployment {
  network: Network;
  /** The product. */
  pawnShop: string;
  /** Mocks: an ordinary price-based loan, and the faucet for the two test tokens. */
  priceLoanMock: string;
  faucetMock: string;
  fundToken: string;
  cashToken: string;
}

export const NETWORKS: Record<Network['name'], Network> = {
  testnet: {
    name: 'testnet',
    rpcUrl: 'https://soroban-testnet.stellar.org',
    passphrase: Networks.TESTNET,
    friendbotUrl: 'https://friendbot.stellar.org',
    explorerUrl: 'https://stellar.expert/explorer/testnet',
  },
  local: {
    name: 'local',
    rpcUrl: 'http://localhost:8000/rpc',
    passphrase: Networks.STANDALONE,
    friendbotUrl: 'http://localhost:8000/friendbot',
  },
};
