// Deploys the pawn shop, the mock loan, the mock faucet and the two test tokens.
//
//   npm run deploy            the local network
//   npm run deploy testnet    Stellar testnet
//
// It creates throwaway accounts for the job, so it needs no key and saves none. That is safe because
// no contract here has an owner: once deployed, the deployer can't do anything special with them.

import { readFileSync } from 'node:fs';
import {
  Asset,
  BASE_FEE,
  contract,
  Keypair,
  Operation,
  rpc,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import { fundAccount, testAccount, type Account } from '../web/src/chain/account.ts';
import type { Deployment } from '../web/src/chain/network.ts';
import { send } from '../web/src/chain/send.ts';
import { chosenNetwork, saveJson } from './deployment.ts';

const network = chosenNetwork();
const server = new rpc.Server(network.rpcUrl, {
  allowHttp: network.rpcUrl.startsWith('http://'),
});
const wasm = (name: string) =>
  readFileSync(new URL(`../target/wasm32v1-none/release/${name}.wasm`, import.meta.url));

const deployer = Keypair.random();
const issuer = Keypair.random();
await Promise.all([deployer, issuer].map((key) => fundAccount(key.publicKey(), network)));
const account = testAccount(deployer, network);
console.log(`Deploying to ${network.name}`);

const fund = new Asset('FUND', issuer.publicKey());
const cash = new Asset('TESTUSD', issuer.publicKey());
const fundToken = await deployAsset(fund);
const cashToken = await deployAsset(cash);
const pawnShop = await deployWasm('pawn_shop', { cash: cashToken });
const priceLoanMock = await deployWasm('price_loan_mock', { cash: cashToken });
const faucetMock = await deployWasm('faucet_mock', { fund: fundToken, cash: cashToken });

// From here on only the faucet contract can create the test tokens.
for (const token of [fundToken, cashToken]) {
  const client = await contract.Client.from<TokenAdmin>(
    options(token, testAccount(issuer, network)),
  );
  await send(() => client.set_admin({ new_admin: faucetMock }));
}

const deployment: Deployment = {
  network,
  pawnShop,
  priceLoanMock,
  faucetMock,
  fundToken,
  cashToken,
};
saveJson(`${network.name}.json`, deployment);
console.log(`Saved deployments/${network.name}.json`);

interface TokenAdmin {
  set_admin: (args: { new_admin: string }) => Promise<contract.AssembledTransaction<null>>;
}

function options(contractId: string, signer: Account) {
  return {
    contractId,
    rpcUrl: network.rpcUrl,
    networkPassphrase: network.passphrase,
    allowHttp: network.rpcUrl.startsWith('http://'),
    publicKey: signer.address,
    signTransaction: signer.signTransaction,
  };
}

/** Gives a classic Stellar asset its contract address. */
async function deployAsset(asset: Asset): Promise<string> {
  await submit(Operation.createStellarAssetContract({ asset }));
  const address = asset.contractId(network.passphrase);
  console.log(`  ${asset.getCode().padEnd(16)} ${address}`);
  return address;
}

async function deployWasm(name: string, args: Record<string, string>): Promise<string> {
  const code = wasm(name);
  await submit(Operation.uploadContractWasm({ wasm: code }));
  const wasmHash = await crypto.subtle.digest('SHA-256', code);
  const { contractId: _, ...common } = options('', account);
  const transaction = await contract.Client.deploy(args, {
    ...common,
    wasmHash: new Uint8Array(wasmHash),
  });
  const { result } = await transaction.signAndSend();
  const address = result.options.contractId;
  console.log(`  ${name.padEnd(16)} ${address}`);
  return address;
}

async function submit(operation: ReturnType<typeof Operation.uploadContractWasm>): Promise<void> {
  const source = await server.getAccount(deployer.publicKey());
  const draft = new TransactionBuilder(source, {
    fee: BASE_FEE,
    networkPassphrase: network.passphrase,
  })
    .addOperation(operation)
    .setTimeout(60)
    .build();
  const transaction = await server.prepareTransaction(draft);
  transaction.sign(deployer);
  const { hash, status } = await server.sendTransaction(transaction);
  if (status !== 'PENDING') throw new Error(`The network refused the transaction: ${status}`);
  const settled = await server.pollTransaction(hash, { attempts: 60 });
  if (settled.status !== 'SUCCESS')
    throw new Error(`Transaction ${hash} ended as ${settled.status}`);
}
