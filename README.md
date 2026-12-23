<!-- readme-schema: R1-web-app v1 -->
# Pawn Ticket

Borrow against a fund token until a fixed date. No price can take the token early, and the lender can sell the claim.

## Demo

TBD-post-build:demo-video
TBD-post-build:live-link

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

- **Bad prices do close healthy loans.** In March 2026 a price feed read about 2.85% low and
  [34 Aave accounts were liquidated](https://cryptonews.net/news/defi/32544311/), about $26 to 27 million.
  In September 2026 two minutes of wrong prices
  [closed 47 positions on Vesu](https://bitcoinsnews.com/a-two-minute-bad-price-feed-wiped-out-3-million-usd-in-defi-loans-inside-the-vesu-oracle-incident-on-starknet-93805),
  about $3 million.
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

TBD-post-build:testnet-addresses

## Roadmap

- Ask a few holders and lenders of tokenized funds whether they would use this, and at what fee.
- An audit.
- Work with one issuer to approve the contract for a restricted fund.

## License

[MIT](LICENSE)
