# The contracts, for Solidity readers

There are three contracts, about 900 lines of Rust with comments. Only one is the product.

| Contract | Lines that matter | Status |
|---|---|---|
| [`pawn-shop`](../contracts/pawn-shop/src/lib.rs) | The product | Unaudited |
| [`price-loan-mock`](../contracts/price-loan-mock/src/lib.rs) | Only for the comparison | Mock |
| [`faucet-mock`](../contracts/faucet-mock/src/lib.rs) | Hands out test tokens | Mock |

## Translating

| Here | Solidity |
|---|---|
| `borrower.require_auth()` | `require(msg.sender == borrower)`. The caller passes the address in, and the network checks its signature |
| `Result<(), Error>` with `return Err(Error::PastDue)` | `revert PastDue()`. Everything done so far is undone |
| `env.storage().persistent()` with `Key::Pawn(id)` | `mapping(uint32 => Pawn)` |
| `env.storage().instance()` | Plain contract variables |
| `enum State { Open, Active(Loan), .. }` | An enum plus a struct that is only filled in some states. Here the compiler won't let you read a loan that isn't there |
| `TokenClient::transfer(from, to, amount)` | `transferFrom`, without an approval first: the signature on this call covers the transfer inside it |
| `try_transfer` | `try token.transfer(..) {} catch {}` |
| `__constructor` | `constructor` |
| Reentrancy guard | Not needed. The network refuses to re-enter a contract that is already running |
| `i128` amounts with 7 decimals | `uint256` with 18 |

One thing has no Solidity twin: **storage is rented.** Each write tops the rent up to 90 days. An entry
that runs out is archived, not deleted, and a transaction that needs it brings it back. The page's
library adds that step by itself.

## One pawn, start to finish

```
                 cancel
        Open ─────────────▶ Cancelled      token back to the borrower
          │
          │ accept(offer)                  cash to the borrower, lender holds the ticket
          ▼
        Active ◀──┐ set_ticket_price, buy_ticket
          │  │ └──┘                        cash to the seller, ticket to the buyer
          │  │
   repay  │  │  claim
 (≤ due)  │  │  (> due)
          ▼  ▼
     Repaid  Forfeited
     token to the borrower,                token to the ticket holder
     cash to the ticket holder
```

Offers live beside this. A lender pays the loan in when they make an offer, so accepting always pays
out. They can take an offer back at any time until it is accepted, even after the pawn is finished.

## What always holds

1. **No price.** No function takes, stores or reads a market price of the pawned token. The only calls
   out of the contract are `transfer` on the pawned token and on the cash token.
2. **Nobody can take the token early.** While a loan is active and not past due, only the borrower's own
   `repay` moves it.
3. **One party at a time.** At any second exactly one of `repay` and `claim` is possible. The due second
   itself belongs to the borrower.
4. **A holder can't block a repayment.** `repay` tries to pay the holder. If they can't receive the money,
   because they dropped their trustline or were frozen, the contract keeps it for them and the borrower
   still gets the token. Without this, a holder could make repayment fail and then claim the token.
5. **A ticket never moves without its payment.** Both happen in one transaction, at the exact price the
   buyer signed for.
6. **The books balance.** The contract holds exactly the tokens of live pawns, and exactly the cash of open
   offers and uncollected repayments. A test checks this after each of 2,000 random actions.
7. **No owner.** There is no admin, pause, fee switch or upgrade.

## Error numbers

They start at 101. Stellar's own asset contract uses 1 to 13, and when a payment inside the shop fails, the
asset contract's number comes through. Overlapping numbers would show "price changed" to someone who
simply has too little money.
