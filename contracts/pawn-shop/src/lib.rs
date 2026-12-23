#![no_std]
//! Pawn shop: borrow against a token until a fixed date, with no price anywhere in the contract.
//!
//! A borrower deposits a token. Lenders make offers and pay the loan in with the offer. The borrower
//! accepts one, and then either repays by the due second and gets the token back, or doesn't and the
//! ticket holder takes it. The lender starts as the ticket holder and can sell the ticket.
//!
//! For Solidity readers: `x.require_auth()` is `require(msg.sender == x)`, except that several
//! accounts can approve one call. There is no reentrancy: the network refuses it. Returning an error
//! undoes everything, like `revert`.

mod events;
mod storage;
mod types;

#[cfg(test)]
mod test;

use soroban_sdk::{contract, contractimpl, token::TokenClient, Address, Env, Map, Vec};

pub use types::{Error, Loan, Offer, Pawn, State, Terms, MAX_TERM, MIN_TERM};

#[contract]
pub struct PawnShop;

#[contractimpl]
impl PawnShop {
    /// `cash` is the one token this shop lends in. It can never change, and there is no admin.
    pub fn __constructor(env: Env, cash: Address) {
        storage::set_cash(&env, &cash);
    }

    /// The borrower deposits `amount` of `token` and asks for offers. Returns the pawn's number.
    pub fn open(env: Env, borrower: Address, token: Address, amount: i128) -> Result<u32, Error> {
        borrower.require_auth();
        if amount <= 0 {
            return Err(Error::BadAmount);
        }
        if token == storage::cash(&env) {
            return Err(Error::CashNotAccepted);
        }
        take(&env, &token, &borrower, amount);

        let pawn = Pawn {
            borrower: borrower.clone(),
            token: token.clone(),
            amount,
            offers: 0,
            state: State::Open,
        };
        let id = storage::add_pawn(&env, &pawn);
        events::Opened {
            id,
            borrower,
            token,
            amount,
        }
        .publish(&env);
        Ok(id)
    }

    /// The borrower takes the token back. Only before accepting an offer.
    pub fn cancel(env: Env, id: u32) -> Result<(), Error> {
        let mut pawn = open_pawn(&env, id)?;
        pawn.borrower.require_auth();

        pawn.state = State::Cancelled;
        storage::set_pawn(&env, id, &pawn);
        give(&env, &pawn.token, &pawn.borrower, pawn.amount);
        events::Cancelled { id }.publish(&env);
        Ok(())
    }

    /// A lender names the loan, the fee and the length, and pays the loan in. Returns the offer's
    /// number. An offer can't be edited, so what the borrower accepts is what the lender wrote.
    pub fn make_offer(env: Env, lender: Address, id: u32, terms: Terms) -> Result<u32, Error> {
        lender.require_auth();
        let mut pawn = open_pawn(&env, id)?;
        if terms.principal <= 0 || terms.fee < 0 {
            return Err(Error::BadAmount);
        }
        // Checked here so that repaying can never overflow.
        terms
            .principal
            .checked_add(terms.fee)
            .ok_or(Error::BadAmount)?;
        if terms.term < MIN_TERM || terms.term > MAX_TERM {
            return Err(Error::BadTerm);
        }
        if terms.good_until < env.ledger().timestamp() {
            return Err(Error::OfferExpired);
        }
        take(&env, &storage::cash(&env), &lender, terms.principal);

        let n = pawn.offers;
        pawn.offers += 1;
        storage::set_pawn(&env, id, &pawn);
        let offer = Offer {
            lender: lender.clone(),
            terms: terms.clone(),
        };
        storage::set_offer(&env, id, n, &offer);
        events::OfferMade {
            id,
            lender,
            offer: n,
            terms,
        }
        .publish(&env);
        Ok(n)
    }

    /// The lender takes an offer back, at any time before it is accepted.
    pub fn withdraw_offer(env: Env, id: u32, n: u32) -> Result<(), Error> {
        let offer = storage::offer(&env, id, n)?;
        offer.lender.require_auth();

        storage::remove_offer(&env, id, n);
        let cash = storage::cash(&env);
        give(&env, &cash, &offer.lender, offer.terms.principal);
        events::OfferWithdrawn { id, offer: n }.publish(&env);
        Ok(())
    }

    /// The borrower accepts an offer and gets the cash. The clock starts now.
    pub fn accept(env: Env, id: u32, n: u32) -> Result<(), Error> {
        let mut pawn = open_pawn(&env, id)?;
        pawn.borrower.require_auth();
        let Offer { lender, terms } = storage::offer(&env, id, n)?;
        let now = env.ledger().timestamp();
        if now > terms.good_until {
            return Err(Error::OfferExpired);
        }

        let due = now + terms.term;
        pawn.state = State::Active(Loan {
            principal: terms.principal,
            fee: terms.fee,
            due,
            holder: lender.clone(),
            ask: None,
            uncollected: 0,
        });
        storage::set_pawn(&env, id, &pawn);
        storage::remove_offer(&env, id, n);
        let cash = storage::cash(&env);
        give(&env, &cash, &pawn.borrower, terms.principal);
        events::Accepted {
            id,
            holder: lender,
            offer: n,
            due,
        }
        .publish(&env);
        Ok(())
    }

    /// The borrower pays the loan and the fee, up to and including the due second, and gets the
    /// token back. The money goes to whoever holds the ticket now.
    pub fn repay(env: Env, id: u32) -> Result<(), Error> {
        let (mut pawn, mut loan) = active_loan(&env, id)?;
        pawn.borrower.require_auth();
        if env.ledger().timestamp() > loan.due {
            return Err(Error::PastDue);
        }
        let paid = loan.principal + loan.fee;
        let cash = storage::cash(&env);
        take(&env, &cash, &pawn.borrower, paid);

        // A holder who can't receive cash (no trustline, or frozen by the issuer) must not be able to
        // stop the borrower repaying. If the payment bounces, it waits here for `collect`.
        let delivered = TokenClient::new(&env, &cash)
            .try_transfer(&env.current_contract_address(), &loan.holder, &paid)
            .is_ok_and(|inner| inner.is_ok());
        loan.uncollected = if delivered { 0 } else { paid };
        loan.ask = None;
        let holder = loan.holder.clone();

        pawn.state = State::Repaid(loan);
        storage::set_pawn(&env, id, &pawn);
        give(&env, &pawn.token, &pawn.borrower, pawn.amount);
        events::Repaid {
            id,
            holder,
            paid,
            delivered,
        }
        .publish(&env);
        Ok(())
    }

    /// The ticket holder takes the token, once the due second has passed without a repayment.
    pub fn claim(env: Env, id: u32) -> Result<(), Error> {
        let (mut pawn, mut loan) = active_loan(&env, id)?;
        loan.holder.require_auth();
        if env.ledger().timestamp() <= loan.due {
            return Err(Error::NotYetDue);
        }

        loan.ask = None;
        let holder = loan.holder.clone();
        pawn.state = State::Forfeited(loan);
        storage::set_pawn(&env, id, &pawn);
        give(&env, &pawn.token, &holder, pawn.amount);
        events::Claimed { id, holder }.publish(&env);
        Ok(())
    }

    /// The ticket holder picks up a repayment that couldn't be delivered.
    pub fn collect(env: Env, id: u32) -> Result<(), Error> {
        let mut pawn = storage::pawn(&env, id)?;
        let State::Repaid(mut loan) = pawn.state else {
            return Err(Error::WrongState);
        };
        loan.holder.require_auth();
        let paid = loan.uncollected;
        if paid == 0 {
            return Err(Error::NothingToCollect);
        }

        loan.uncollected = 0;
        let holder = loan.holder.clone();
        pawn.state = State::Repaid(loan);
        storage::set_pawn(&env, id, &pawn);
        give(&env, &storage::cash(&env), &holder, paid);
        events::Collected { id, holder, paid }.publish(&env);
        Ok(())
    }

    /// The ticket holder puts the ticket up for sale, changes the price, or takes it off with `None`.
    pub fn set_ticket_price(env: Env, id: u32, ask: Option<i128>) -> Result<(), Error> {
        let (mut pawn, mut loan) = active_loan(&env, id)?;
        loan.holder.require_auth();
        if ask.is_some_and(|price| price <= 0) {
            return Err(Error::BadAmount);
        }

        loan.ask = ask;
        pawn.state = State::Active(loan);
        storage::set_pawn(&env, id, &pawn);
        events::TicketPriced { id, ask }.publish(&env);
        Ok(())
    }

    /// Buys the ticket. The payment and the change of owner happen together or not at all. `price`
    /// is what the buyer agreed to, so a seller can't raise it at the last moment.
    pub fn buy_ticket(env: Env, buyer: Address, id: u32, price: i128) -> Result<(), Error> {
        buyer.require_auth();
        let (mut pawn, mut loan) = active_loan(&env, id)?;
        let ask = loan.ask.ok_or(Error::NotForSale)?;
        if ask != price {
            return Err(Error::PriceChanged);
        }

        let seller = loan.holder.clone();
        loan.holder = buyer.clone();
        loan.ask = None;
        pawn.state = State::Active(loan);
        storage::set_pawn(&env, id, &pawn);
        TokenClient::new(&env, &storage::cash(&env)).transfer(&buyer, &seller, &price);
        events::TicketSold {
            id,
            seller,
            buyer,
            price,
        }
        .publish(&env);
        Ok(())
    }

    // Reading. These need no signature and change nothing.

    /// The token this shop lends in.
    pub fn cash(env: Env) -> Address {
        storage::cash(&env)
    }

    /// How many pawns were ever opened. Their numbers run from 0 to `count - 1`.
    pub fn count(env: Env) -> u32 {
        storage::count(&env)
    }

    pub fn pawn(env: Env, id: u32) -> Result<Pawn, Error> {
        storage::pawn(&env, id)
    }

    /// Up to `limit` pawns, starting at number `from`.
    pub fn pawns(env: Env, from: u32, limit: u32) -> Result<Vec<Pawn>, Error> {
        let end = from.saturating_add(limit).min(storage::count(&env));
        let mut page = Vec::new(&env);
        for id in from..end {
            page.push_back(storage::pawn(&env, id)?);
        }
        Ok(page)
    }

    /// The offers still standing among the `limit` that start at number `from`, by number.
    pub fn offers(env: Env, id: u32, from: u32, limit: u32) -> Result<Map<u32, Offer>, Error> {
        let end = from
            .saturating_add(limit)
            .min(storage::pawn(&env, id)?.offers);
        let mut page = Map::new(&env);
        for n in from..end {
            if let Ok(offer) = storage::offer(&env, id, n) {
                page.set(n, offer);
            }
        }
        Ok(page)
    }
}

fn open_pawn(env: &Env, id: u32) -> Result<Pawn, Error> {
    let pawn = storage::pawn(env, id)?;
    match pawn.state {
        State::Open => Ok(pawn),
        _ => Err(Error::WrongState),
    }
}

/// An active pawn and its loan. Changes to the loan count only once the caller stores it back.
fn active_loan(env: &Env, id: u32) -> Result<(Pawn, Loan), Error> {
    let pawn = storage::pawn(env, id)?;
    match pawn.state.clone() {
        State::Active(loan) => Ok((pawn, loan)),
        _ => Err(Error::WrongState),
    }
}

/// Moves tokens from someone who signed this call into the shop.
fn take(env: &Env, token: &Address, from: &Address, amount: i128) {
    TokenClient::new(env, token).transfer(from, env.current_contract_address(), &amount);
}

/// Pays tokens out of the shop.
fn give(env: &Env, token: &Address, to: &Address, amount: i128) {
    TokenClient::new(env, token).transfer(&env.current_contract_address(), to, &amount);
}
