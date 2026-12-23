use soroban_sdk::{contractevent, Address};

use crate::types::Terms;

#[contractevent]
pub struct Opened {
    #[topic]
    pub id: u32,
    #[topic]
    pub borrower: Address,
    pub token: Address,
    pub amount: i128,
}

#[contractevent]
pub struct Cancelled {
    #[topic]
    pub id: u32,
}

#[contractevent]
pub struct OfferMade {
    #[topic]
    pub id: u32,
    #[topic]
    pub lender: Address,
    pub offer: u32,
    pub terms: Terms,
}

#[contractevent]
pub struct OfferWithdrawn {
    #[topic]
    pub id: u32,
    pub offer: u32,
}

#[contractevent]
pub struct Accepted {
    #[topic]
    pub id: u32,
    #[topic]
    pub holder: Address,
    pub offer: u32,
    pub due: u64,
}

#[contractevent]
pub struct Repaid {
    #[topic]
    pub id: u32,
    #[topic]
    pub holder: Address,
    pub paid: i128,
    /// False if the holder couldn't receive it and has to call `collect`.
    pub delivered: bool,
}

#[contractevent]
pub struct Claimed {
    #[topic]
    pub id: u32,
    #[topic]
    pub holder: Address,
}

#[contractevent]
pub struct Collected {
    #[topic]
    pub id: u32,
    #[topic]
    pub holder: Address,
    pub paid: i128,
}

#[contractevent]
pub struct TicketPriced {
    #[topic]
    pub id: u32,
    pub ask: Option<i128>,
}

#[contractevent]
pub struct TicketSold {
    #[topic]
    pub id: u32,
    #[topic]
    pub seller: Address,
    #[topic]
    pub buyer: Address,
    pub price: i128,
}
