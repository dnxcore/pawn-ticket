use soroban_sdk::{contracttype, Address, Env, IntoVal, Val};

use crate::types::{Error, Offer, Pawn};

#[contracttype]
enum Key {
    /// The one currency this shop lends in.
    Cash,
    /// How many pawns were ever opened.
    Count,
    Pawn(u32),
    Offer(u32, u32),
}

// Storage on Stellar is rented. Every write tops the rent up to 90 days once less than 60 are left.
// An entry that outlives its rent is archived, not deleted, and the next transaction that uses it
// brings it back, so a loan longer than 90 days is still safe.
const DAY: u32 = 24 * 60 * 60 / 5; // ledgers, at 5 seconds each
const TOP_UP_BELOW: u32 = 60 * DAY;
const TOP_UP_TO: u32 = 90 * DAY;

pub fn set_cash(env: &Env, cash: &Address) {
    env.storage().instance().set(&Key::Cash, cash);
}

pub fn cash(env: &Env) -> Address {
    env.storage().instance().get(&Key::Cash).unwrap()
}

pub fn count(env: &Env) -> u32 {
    env.storage().instance().get(&Key::Count).unwrap_or(0)
}

/// Stores a new pawn and returns its number.
pub fn add_pawn(env: &Env, pawn: &Pawn) -> u32 {
    let id = count(env);
    env.storage().instance().set(&Key::Count, &(id + 1));
    set_pawn(env, id, pawn);
    id
}

pub fn set_pawn(env: &Env, id: u32, pawn: &Pawn) {
    save(env, &Key::Pawn(id), pawn);
}

pub fn pawn(env: &Env, id: u32) -> Result<Pawn, Error> {
    let found = env.storage().persistent().get(&Key::Pawn(id));
    found.ok_or(Error::PawnNotFound)
}

pub fn set_offer(env: &Env, id: u32, n: u32, offer: &Offer) {
    save(env, &Key::Offer(id, n), offer);
}

pub fn offer(env: &Env, id: u32, n: u32) -> Result<Offer, Error> {
    let found = env.storage().persistent().get(&Key::Offer(id, n));
    found.ok_or(Error::OfferNotFound)
}

pub fn remove_offer(env: &Env, id: u32, n: u32) {
    env.storage().persistent().remove(&Key::Offer(id, n));
}

fn save<V: IntoVal<Env, Val>>(env: &Env, key: &Key, value: &V) {
    env.storage().persistent().set(key, value);
    env.storage()
        .persistent()
        .extend_ttl(key, TOP_UP_BELOW, TOP_UP_TO);
    env.storage().instance().extend_ttl(TOP_UP_BELOW, TOP_UP_TO);
}
