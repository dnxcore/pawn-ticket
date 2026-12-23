#![no_std]
//! MOCK. An ordinary price-based loan, cut down to what the side-by-side comparison needs. It is not
//! a product: the price is whatever the feed's owner posts, there is no interest, and the cash comes
//! from whatever the contract happens to hold.
//!
//! The part it does show faithfully is the rule price-based lenders use: once the posted price makes
//! the debt too large a share of the collateral, anyone may pay the debt and take the collateral.

#[cfg(test)]
mod test;

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token::TokenClient,
    Address, Env,
};

/// Shares are in basis points: 10,000 is 100%.
const FULL: i128 = 10_000;
/// The most that can be borrowed: 70% of the collateral's value.
pub const MAX_BORROW: i128 = 7_000;
/// The loan can be closed by anyone once the debt reaches 80% of the collateral's value.
pub const CLOSE_AT: i128 = 8_000;
/// Whoever closes the loan takes collateral worth the debt plus 5%.
pub const BONUS: i128 = 500;
/// Prices are cash units per one whole token, and tokens have 7 decimals, as on Stellar.
const ONE: i128 = 10_000_000;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Position {
    pub borrower: Address,
    /// The account whose posted price this loan trusts.
    pub feed: Address,
    pub token: Address,
    pub collateral: i128,
    pub debt: i128,
    pub status: Status,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Status {
    Open = 0,
    Repaid = 1,
    Liquidated = 2,
}

#[contracttype]
enum Key {
    Cash,
    Count,
    /// Each feed belongs to one account, so visitors can't move each other's price.
    Price(Address),
    Position(u32),
}

/// Numbered from 101 to stay clear of the asset contract's own error numbers.
#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NotFound = 101,
    NotOpen = 102,
    BadAmount = 103,
    NoPrice = 104,
    BorrowsTooMuch = 105,
    /// The posted price still covers the debt, so the loan can't be closed.
    Healthy = 106,
}

#[contractevent]
pub struct PricePosted {
    #[topic]
    pub feed: Address,
    pub price: i128,
}

#[contractevent]
pub struct Liquidated {
    #[topic]
    pub id: u32,
    #[topic]
    pub liquidator: Address,
    pub debt_paid: i128,
    pub collateral_taken: i128,
}

#[contract]
pub struct PriceLoanMock;

#[contractimpl]
impl PriceLoanMock {
    pub fn __constructor(env: Env, cash: Address) {
        env.storage().instance().set(&Key::Cash, &cash);
    }

    /// Posts a price on the caller's own feed. A real feed would be an oracle.
    pub fn post_price(env: Env, feed: Address, price: i128) -> Result<(), Error> {
        feed.require_auth();
        if price <= 0 {
            return Err(Error::BadAmount);
        }
        env.storage()
            .persistent()
            .set(&Key::Price(feed.clone()), &price);
        PricePosted { feed, price }.publish(&env);
        Ok(())
    }

    /// Deposits collateral and borrows against its posted price. Returns the loan's number.
    pub fn open(
        env: Env,
        borrower: Address,
        feed: Address,
        token: Address,
        collateral: i128,
        debt: i128,
    ) -> Result<u32, Error> {
        borrower.require_auth();
        if collateral <= 0 || debt <= 0 {
            return Err(Error::BadAmount);
        }
        let position = Position {
            borrower: borrower.clone(),
            feed,
            token: token.clone(),
            collateral,
            debt,
            status: Status::Open,
        };
        if share(&env, &position)? > MAX_BORROW {
            return Err(Error::BorrowsTooMuch);
        }

        let id = Self::count(env.clone());
        env.storage().instance().set(&Key::Count, &(id + 1));
        save(&env, id, &position);
        let shop = env.current_contract_address();
        TokenClient::new(&env, &token).transfer(&borrower, &shop, &collateral);
        cash(&env).transfer(&shop, &borrower, &debt);
        Ok(id)
    }

    /// Pays the debt and gets the collateral back.
    pub fn repay(env: Env, id: u32) -> Result<(), Error> {
        let mut position = open_position(&env, id)?;
        position.borrower.require_auth();

        position.status = Status::Repaid;
        save(&env, id, &position);
        let shop = env.current_contract_address();
        cash(&env).transfer(&position.borrower, &shop, &position.debt);
        TokenClient::new(&env, &position.token).transfer(
            &shop,
            &position.borrower,
            &position.collateral,
        );
        Ok(())
    }

    /// Anyone can close a loan whose debt is too large at the posted price. They pay the debt and
    /// take collateral worth the debt plus the bonus, or all of it if that isn't enough. Anything
    /// left goes back to the borrower.
    pub fn liquidate(env: Env, liquidator: Address, id: u32) -> Result<(), Error> {
        liquidator.require_auth();
        let mut position = open_position(&env, id)?;
        if share(&env, &position)? < CLOSE_AT {
            return Err(Error::Healthy);
        }

        let price = Self::price(env.clone(), position.feed.clone())?;
        let owed = position.debt * (FULL + BONUS) / FULL;
        let taken = (owed * ONE / price).min(position.collateral);
        let left = position.collateral - taken;

        position.status = Status::Liquidated;
        save(&env, id, &position);
        let shop = env.current_contract_address();
        cash(&env).transfer(&liquidator, &shop, &position.debt);
        let token = TokenClient::new(&env, &position.token);
        token.transfer(&shop, &liquidator, &taken);
        if left > 0 {
            token.transfer(&shop, &position.borrower, &left);
        }
        Liquidated {
            id,
            liquidator,
            debt_paid: position.debt,
            collateral_taken: taken,
        }
        .publish(&env);
        Ok(())
    }

    pub fn price(env: Env, feed: Address) -> Result<i128, Error> {
        let price = env.storage().persistent().get(&Key::Price(feed));
        price.ok_or(Error::NoPrice)
    }

    pub fn count(env: Env) -> u32 {
        env.storage().instance().get(&Key::Count).unwrap_or(0)
    }

    pub fn position(env: Env, id: u32) -> Result<Position, Error> {
        let position = env.storage().persistent().get(&Key::Position(id));
        position.ok_or(Error::NotFound)
    }

    /// The debt as a share of the collateral's value at the posted price, in basis points.
    pub fn debt_share(env: Env, id: u32) -> Result<i128, Error> {
        share(&env, &Self::position(env.clone(), id)?)
    }
}

fn share(env: &Env, position: &Position) -> Result<i128, Error> {
    let price = PriceLoanMock::price(env.clone(), position.feed.clone())?;
    let value = position.collateral * price / ONE;
    if value == 0 {
        return Ok(i128::MAX);
    }
    Ok(position.debt * FULL / value)
}

fn open_position(env: &Env, id: u32) -> Result<Position, Error> {
    let position = PriceLoanMock::position(env.clone(), id)?;
    if position.status != Status::Open {
        return Err(Error::NotOpen);
    }
    Ok(position)
}

fn save(env: &Env, id: u32, position: &Position) {
    env.storage().persistent().set(&Key::Position(id), position);
}

fn cash(env: &Env) -> TokenClient<'_> {
    let cash: Address = env.storage().instance().get(&Key::Cash).unwrap();
    TokenClient::new(env, &cash)
}
