use soroban_sdk::{contracterror, contracttype, Address};

/// Shortest loan. One minute is only useful for demos, but it is safe.
pub const MIN_TERM: u64 = 60;
/// Longest loan: 366 days.
pub const MAX_TERM: u64 = 366 * 24 * 60 * 60;

/// Everything about one deposited token. Solidity: the struct behind `mapping(uint32 => Pawn)`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Pawn {
    pub borrower: Address,
    /// The token held as security, and how much of it.
    pub token: Address,
    pub amount: i128,
    /// How many offers were ever made. Offer numbers run from 0 to `offers - 1`.
    pub offers: u32,
    pub state: State,
}

/// Where a pawn stands. Unlike a Solidity enum, each case can carry data, so there is no way to have
/// a loan without a holder or a holder without a loan.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum State {
    /// Token deposited, waiting for the borrower to accept an offer.
    Open,
    /// Loan paid out, not yet repaid or claimed.
    Active(Loan),
    /// Repaid in time. The borrower has the token back.
    Repaid(Loan),
    /// Not repaid in time. The ticket holder took the token.
    Forfeited(Loan),
    /// The borrower took the token back before accepting an offer.
    Cancelled,
}

/// An accepted loan. `holder` and `ask` together are the ticket.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Loan {
    pub principal: i128,
    pub fee: i128,
    /// Ledger time in seconds. Repaying is allowed up to and including this second.
    pub due: u64,
    /// Whoever holds the ticket: gets the repayment, or the token if there is none.
    pub holder: Address,
    /// Asking price for the ticket, if it is for sale.
    pub ask: Option<i128>,
    /// A repayment the holder couldn't receive at the time. They can `collect` it.
    pub uncollected: i128,
}

/// What a lender proposes. All amounts are in the shop's cash token.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Terms {
    pub principal: i128,
    pub fee: i128,
    /// Length of the loan in seconds, counted from the moment it is accepted.
    pub term: u64,
    /// The borrower can accept up to and including this second.
    pub good_until: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Offer {
    pub lender: Address,
    pub terms: Terms,
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// No pawn has this number.
    PawnNotFound = 1,
    /// No such offer, or it was withdrawn or accepted.
    OfferNotFound = 2,
    /// The pawn isn't in the state this action needs.
    WrongState = 3,
    /// Amounts must be above zero, and a fee can't be negative.
    BadAmount = 4,
    /// The loan must last between one minute and 366 days.
    BadTerm = 5,
    /// The offer's good-until time has passed.
    OfferExpired = 6,
    /// The due date has passed, so the loan can't be repaid.
    PastDue = 7,
    /// The due date hasn't passed, so the token can't be claimed.
    NotYetDue = 8,
    /// The ticket isn't for sale.
    NotForSale = 9,
    /// The asking price is not the price the buyer agreed to.
    PriceChanged = 10,
    /// There is no repayment waiting.
    NothingToCollect = 11,
    /// The shop's own cash token can't be pawned.
    CashNotAccepted = 12,
}
