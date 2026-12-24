<!-- readme-schema: R1-web-app v1 -->
# Pawn Ticket

Borrow against a fund token until a fixed date. No price can take the token early, and the lender can sell the claim.

## Demo

https://github.com/user-attachments/assets/e1413be1-9e4d-446a-a490-583b8ae4b8a2

Narrated by a synthetic voice; the waiting between testnet steps is cut out.

**Live:** https://dnxcore.github.io/pawn-ticket/ (Stellar testnet, no wallet needed to try it)

![One wrong price: the ordinary loan is closed out, the pawn loan is untouched](docs/side-by-side.png)

## What it does

You hold a tokenized fund and need cash for a week. Selling gives up the position. An ordinary crypto
loan keeps it, until one wrong price in the middle of the night lets a bot close the loan and take the
token.

Pawn Ticket works like a pawnbroker. You deposit the token, lenders name a loan, a fee and a length, and
you accept one. Repay by the due date and the token comes back. Don't, and it goes to the lender. The
contract never reads a price, so there is nothing to get wrong.

The lender isn't stuck either. Their claim on the loan is a **ticket** with an owner. They can sell it at
any time, and the payment and the ticket change hands in one transaction. Whoever holds the ticket gets
the repayment, or the token.

**Who it is for.** Someone who holds a freely transferable fund token and needs cash for days or weeks.
On the other side, a lender who would be content to own that token at the price of the loan.

### Why this is worth building

- **Bad prices do close healthy loans.** In March 2026 a misconfigured Aave oracle put an exchange rate
  about 2.85% low. 34 accounts that were close to their limit, but inside it, were pushed over and
  liquidated, about $26 million in all
  ([post-mortem by Chaos Labs, which ran the oracle](https://governance.aave.com/t/post-mortem-exchange-rate-misallignment-on-wsteth-core-and-prime-instances/24269)).
  Aave's DAO was then asked to [refund those users](https://governance.aave.com/t/direct-to-aip-wsteth-capo-oracle-incident-user-reimbursement/24275),
  and replies there report that the money was paid.
  In September 2026 a faulty price feed set off 47 liquidations on Vesu in under two minutes, hitting
  42 borrower wallets and seizing about $3.1 million of collateral. The
  [oracle provider's own post-mortem](https://www.pragma.build/updates/vesu-incident) says those positions
  would not have been liquidatable at the correct prices. Vesu later reported recovering 95% of what was
  claimed, but the liquidations were not reversed.
- **Fund tokens suit price-based lending badly.** A
  [2026 report by RedStone](https://www.redstone.finance/research/next-phase-rwa-stellar-2026/) puts tokenized
  assets on Stellar at $3.56 billion and says about 0.1% of that backs loans, while 83% of the value has no
  on-chain market. A price-based lender has to sell seized collateral on such a market. A pawn lender
  doesn't: they agreed to keep the token.
- **What we don't know.** We haven't interviewed borrowers or lenders. The evidence shows the danger and
  the gap, not proven demand.

### What is new here

Loans without a price feed exist. [PWN](https://docs.pwn.xyz/faq/) offers them on Ethereum and other
chains, and [PawnLoan](https://github.com/guptakumarranjeet150/PawnLoan) describes a basic version on
Stellar. This project adds, on Stellar:

- a claim the lender can **sell**, with payment and ownership in one transaction;
- lenders who **compete**, with the cash already paid in, so accepting an offer always pays out;
- a repayment that a lender **can't block**, even by making themselves unable to receive it;
- a page that puts both kinds of loan under the same wrong price, with real transactions.

## Quickstart

You need [Node](https://nodejs.org) 22.18 or later. No wallet: the page makes its own test accounts.

```bash
npm ci
npm start
```

On **Side by side**, press **Set up both loans**, then **Bad price: minus 40%**.

## Built at Stellar Hacks: Full Orbit

Built from scratch by [dnxcore](https://github.com/dnxcore) during the event, in December 2026, with an AI
agent pipeline (Claude Code). There are no tracks. The closest area is tokenized assets and DeFi.

## How it works

| You press | What happens on the network |
|---|---|
| **Set up both loans** | One borrower puts 1 token into each loan and gets $60 from each |
| **Bad price: minus 40%** | The feed posts $60. A bot closes the ordinary loan and takes the token |
| **Price corrects itself** | The feed posts $100 again. The ordinary loan stays closed |
| **Repay the pawn loan** | The borrower pays $62 and gets the token back |

**Pawn desk** is the whole product: pawn, make offers, accept, repay, claim, and sell or buy tickets, as any
of three test accounts or with your own Freighter wallet. Choose a two-minute loan to watch one run out.

The contracts are explained for Solidity readers in [docs/contracts.md](docs/contracts.md).

### What is mocked

| Part | What it really is |
|---|---|
| The fund token and the dollar | Test assets we issue. A contract hands them out to anyone |
| The price | A number the page posts. No real feed is used |
| The ordinary loan | A small contract of ours that follows the usual rule: once debt reaches 80% of the posted value, anyone may close the loan and take collateral worth the debt plus 5% |
| The price feed and the bot | One test account, driven by the page |
| Borrower, lender, ticket buyer | Test accounts in your browser |

The pawn shop, its ticket sales and every transaction are real, on a test network.

### Limits

- **Unaudited.** Don't use it with real money.
- **The due date is final.** Miss it by a second and the whole token goes to the ticket holder, even if it
  is worth far more than the loan.
- **The lender carries the price risk.** If the price really falls, the borrower can walk away. So expect
  smaller loans and a fee. Early repayment costs the full fee.
- **Nobody promises a lender.** There is no pool. A loan happens only if someone makes an offer.
- **Restricted funds need their issuer.** Many tokenized funds only let approved accounts hold them. The
  issuer would have to approve the contract first. A test covers both cases.
- **Issuers keep their powers.** If a token's issuer can freeze or claw back, it can do that to a pawned
  token too.
- **Lenders must check the token.** The contract takes any token. The page only lets you lend against the
  test fund token and warns about others.
- **The page lists the newest 24 pawns.** Older ones stay in the contract.

## Tech stack

Rust and soroban-sdk 30.0.0 on Stellar Protocol 30. React 19, TypeScript and Vite. `@stellar/stellar-sdk`
17.4.0. Playwright and Vitest for tests.

## Run locally

This runs everything on your own machine, including a private Stellar network. You also need
[Docker](https://www.docker.com), [Rust](https://rustup.rs) and
[Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30.0.1.

```bash
npm ci
npm run demo:local
```

| Command | What it does |
|---|---|
| `npm run contracts:test` | Contract tests |
| `npm test` | Tests of the page's rules |
| `npm run smoke` | Every ending of a loan, with real transactions on the local network |
| `npm run test:browser` | Both pages in a real browser, on the local network |
| `npm run deploy testnet` | Deploys a fresh copy to testnet, with throwaway accounts |

For the last three, start the network first with `npm run demo:local -- --no-page`. The browser tests also
need `npx playwright install chromium` once.

There are no secrets to set. One optional variable: `VITE_NETWORK` picks `testnet` (default) or `local`.

## Contract addresses

On Stellar testnet, deployed on 24 December 2026.

| Contract | Address |
|---|---|
| Pawn shop (the product) | [`CDSGXUPWROCIFIPMOXJF5WUQNST3J545EGN6LXLYSLFCZTZG4U2CG533`](https://stellar.expert/explorer/testnet/contract/CDSGXUPWROCIFIPMOXJF5WUQNST3J545EGN6LXLYSLFCZTZG4U2CG533) |
| Ordinary price-based loan (mock) | [`CCJYCL3X2VVL6CHUHRQAAEJOPAD422P5HUI3RM3XTFK4VF33PAG22OE6`](https://stellar.expert/explorer/testnet/contract/CCJYCL3X2VVL6CHUHRQAAEJOPAD422P5HUI3RM3XTFK4VF33PAG22OE6) |
| Faucet (mock) | [`CD5J36QK5RLVXE7VYNZXXLE6AWFMRNPDG5UHOKOX2TCXEEYLJ7NCSXP2`](https://stellar.expert/explorer/testnet/contract/CD5J36QK5RLVXE7VYNZXXLE6AWFMRNPDG5UHOKOX2TCXEEYLJ7NCSXP2) |
| FUND token (test asset) | [`CA3EL45B44ODDXIWUAF2H3N36EVNSFB2E7CF5J6TPDKWJAYQDFJ47WH5`](https://stellar.expert/explorer/testnet/contract/CA3EL45B44ODDXIWUAF2H3N36EVNSFB2E7CF5J6TPDKWJAYQDFJ47WH5) |
| TESTUSD token (test asset) | [`CCLVGET5T33OE2FFT75Q2JFMNEAIGJAAAQKSV32YBLYYFGTNK5XAXXHW`](https://stellar.expert/explorer/testnet/contract/CCLVGET5T33OE2FFT75Q2JFMNEAIGJAAAQKSV32YBLYYFGTNK5XAXXHW) |

Real transactions to look up:

| What happened | Transaction |
|---|---|
| A price of $60 is posted | [`29960ec96f`](https://stellar.expert/explorer/testnet/tx/29960ec96fff2b70ee3705e5c4fd62f49c4f62ea21ee4f7badc61fa8806ca072) |
| The ordinary loan is closed out | [`9ca3b2d682`](https://stellar.expert/explorer/testnet/tx/9ca3b2d6821bdffc87eebd1ee4a893336815e1dea764f8ad696ab2a1b67988ac) |
| The pawn loan is repaid afterwards | [`355473c561`](https://stellar.expert/explorer/testnet/tx/355473c561d343fed33a8fb8e2d769d2b254f205c1b71fa84021ee6dd6f01ca0) |
| A ticket is sold: payment and owner change together | [`50dae8c88c`](https://stellar.expert/explorer/testnet/tx/50dae8c88c92c23ed40b6e4ff42d78b592b27fcaac8686a811bf1b2eec82192d) |
| The borrower repays the new owner | [`27eddceba7`](https://stellar.expert/explorer/testnet/tx/27eddceba77b1fe86086e4c198d46b58f13f931570509eae1b7567135ecb4ffc) |
| Repayment goes through although the holder can't receive it | [`bcc438aa89`](https://stellar.expert/explorer/testnet/tx/bcc438aa895847393c1e231df42235a6b2d405be99b162fe24908942b8080d6e) |
| The holder collects it later | [`2827a5ad9a`](https://stellar.expert/explorer/testnet/tx/2827a5ad9ad778633518837f15bb56b0e731f8999b02759ec004bb9e43a9e0c8) |
| Nobody repays: the holder takes the token | [`454e155c84`](https://stellar.expert/explorer/testnet/tx/454e155c84c9416d683e77ceabda722e87a94e4ada6cc42355a8cc8ea70028dd) |

All 32 transactions of that run are in [`deployments/testnet-evidence.json`](deployments/testnet-evidence.json). Calls the contract refuses, such as repaying late, are stopped before they reach the ledger, so they have no transaction.

## Roadmap

- Ask a few holders and lenders of tokenized funds whether they would use this, and at what fee.
- An audit.
- Work with one issuer to approve the contract for a restricted fund.

## License

[MIT](LICENSE)
