#![no_std]
//! MOCK. Hands out the two test assets the demo runs on: a made-up fund token and a made-up dollar.
//! Neither is worth anything. Both are classic Stellar assets, the same kind of token real tokenized
//! funds use on Stellar. This contract is their admin, so no secret key is needed to get some.

use soroban_sdk::{contract, contractimpl, contracttype, token::StellarAssetClient, Address, Env};

/// What one call hands out, with 7 decimals: 10 fund tokens and 2,000 dollars.
pub const FUND_AMOUNT: i128 = 10 * 10_000_000;
pub const CASH_AMOUNT: i128 = 2_000 * 10_000_000;

#[contracttype]
enum Key {
    Fund,
    Cash,
}

#[contract]
pub struct FaucetMock;

#[contractimpl]
impl FaucetMock {
    pub fn __constructor(env: Env, fund: Address, cash: Address) {
        env.storage().instance().set(&Key::Fund, &fund);
        env.storage().instance().set(&Key::Cash, &cash);
    }

    /// Gives `to` some of each token, adding the trustlines a new account needs to hold them.
    pub fn drip(env: Env, to: Address) {
        to.require_auth();
        for (key, amount) in [(Key::Fund, FUND_AMOUNT), (Key::Cash, CASH_AMOUNT)] {
            let token: Address = env.storage().instance().get(&key).unwrap();
            let token = StellarAssetClient::new(&env, &token);
            token.trust(&to);
            token.mint(&to, &amount);
        }
    }

    pub fn fund(env: Env) -> Address {
        env.storage().instance().get(&Key::Fund).unwrap()
    }

    pub fn cash(env: Env) -> Address {
        env.storage().instance().get(&Key::Cash).unwrap()
    }
}

#[cfg(test)]
mod test;
