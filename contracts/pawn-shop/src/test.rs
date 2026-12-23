extern crate std;

use std::vec::Vec;

use soroban_sdk::{
    testutils::{Address as _, IssuerFlags, Ledger as _, StellarAssetIssuer},
    token::{StellarAssetClient, TokenClient},
    Address, Env,
};

use crate::{Error, Loan, PawnShop, PawnShopClient, State, Terms, MAX_TERM, MIN_TERM};

const START: u64 = 1_800_000_000;
const WEEK: u64 = 7 * 24 * 60 * 60;
const DOLLAR: i128 = 10_000_000;
const TOKEN: i128 = 10_000_000;

struct Setup<'a> {
    env: Env,
    shop: PawnShopClient<'a>,
    fund: TokenClient<'a>,
    cash: TokenClient<'a>,
    fund_issuer: StellarAssetIssuer,
    cash_issuer: StellarAssetIssuer,
    borrower: Address,
    lender: Address,
    buyer: Address,
}

/// A shop, two test assets, and three people: each has 10 fund tokens and 1,000 dollars.
fn setup<'a>() -> Setup<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(START);
    let fund = env.register_stellar_asset_contract_v2(Address::generate(&env));
    let cash = env.register_stellar_asset_contract_v2(Address::generate(&env));
    let shop = env.register(PawnShop, (cash.address(),));
    let people = [0; 3].map(|_| Address::generate(&env));
    for person in &people {
        StellarAssetClient::new(&env, &fund.address()).mint(person, &(10 * TOKEN));
        StellarAssetClient::new(&env, &cash.address()).mint(person, &(1_000 * DOLLAR));
    }
    let [borrower, lender, buyer] = people;
    Setup {
        shop: PawnShopClient::new(&env, &shop),
        fund: TokenClient::new(&env, &fund.address()),
        cash: TokenClient::new(&env, &cash.address()),
        fund_issuer: fund.issuer(),
        cash_issuer: cash.issuer(),
        env,
        borrower,
        lender,
        buyer,
    }
}

impl Setup<'_> {
    fn terms(&self) -> Terms {
        Terms {
            principal: 60 * DOLLAR,
            fee: 2 * DOLLAR,
            term: WEEK,
            good_until: START + 3_600,
        }
    }

    fn open(&self) -> u32 {
        self.shop.open(&self.borrower, &self.fund.address, &TOKEN)
    }

    /// A pawn of 1 token for a week: $60 lent, $62 to repay.
    fn active(&self) -> u32 {
        let id = self.open();
        let n = self.shop.make_offer(&self.lender, &id, &self.terms());
        self.shop.accept(&id, &n);
        id
    }

    fn loan(&self, id: &u32) -> Loan {
        match self.shop.pawn(id).state {
            State::Active(loan) | State::Repaid(loan) | State::Forfeited(loan) => loan,
            state => panic!("no loan yet: {state:?}"),
        }
    }

    fn at(&self, time: u64) {
        self.env.ledger().set_timestamp(time);
    }

    fn dollars(&self, who: &Address) -> i128 {
        self.cash.balance(who)
    }

    fn tokens(&self, who: &Address) -> i128 {
        self.fund.balance(who)
    }
}

// Borrowing and repaying

#[test]
fn repaying_in_time_returns_the_token_and_pays_the_lender() {
    let s = setup();
    let id = s.active();
    assert_eq!(s.dollars(&s.borrower), 1_060 * DOLLAR);
    assert_eq!(s.tokens(&s.borrower), 9 * TOKEN);
    assert_eq!(s.tokens(&s.shop.address), TOKEN);

    s.shop.repay(&id);

    assert_eq!(s.dollars(&s.borrower), 998 * DOLLAR);
    assert_eq!(s.dollars(&s.lender), 1_002 * DOLLAR);
    assert_eq!(s.tokens(&s.borrower), 10 * TOKEN);
    assert!(matches!(s.shop.pawn(&id).state, State::Repaid(_)));
}

#[test]
fn the_due_second_belongs_to_the_borrower_and_the_next_to_the_holder() {
    let s = setup();
    let on_time = s.active();
    let late = s.active();

    s.at(START + WEEK);
    assert_eq!(s.shop.try_claim(&on_time), Err(Ok(Error::NotYetDue)));
    s.shop.repay(&on_time);

    s.at(START + WEEK + 1);
    assert_eq!(s.shop.try_repay(&late), Err(Ok(Error::PastDue)));
    s.shop.claim(&late);
    assert_eq!(s.tokens(&s.lender), 11 * TOKEN);
    assert!(matches!(s.shop.pawn(&late).state, State::Forfeited(_)));
}

#[test]
fn the_clock_starts_when_the_borrower_accepts() {
    let s = setup();
    let id = s.open();
    let n = s.shop.make_offer(&s.lender, &id, &s.terms());
    s.at(START + 1_000);
    s.shop.accept(&id, &n);
    assert_eq!(s.loan(&id).due, START + 1_000 + WEEK);
}

#[test]
fn a_finished_loan_stays_finished() {
    let s = setup();
    let id = s.active();
    s.shop.repay(&id);
    s.at(START + WEEK + 1);
    let wrong = Err(Ok(Error::WrongState));
    assert_eq!(s.shop.try_repay(&id), wrong);
    assert_eq!(s.shop.try_claim(&id), wrong);
    assert_eq!(s.shop.try_cancel(&id), wrong);
    assert_eq!(s.shop.try_accept(&id, &0), wrong);
    assert_eq!(s.shop.try_set_ticket_price(&id, &Some(1)), wrong);
    assert_eq!(s.shop.try_buy_ticket(&s.buyer, &id, &1), wrong);
    assert_eq!(s.shop.try_collect(&id), Err(Ok(Error::NothingToCollect)));
}

// Offers

#[test]
fn the_borrower_picks_one_offer_and_the_others_get_their_money_back() {
    let s = setup();
    let id = s.open();
    let first = s.shop.make_offer(&s.lender, &id, &s.terms());
    let better = Terms {
        fee: DOLLAR,
        ..s.terms()
    };
    let second = s.shop.make_offer(&s.buyer, &id, &better);
    assert_eq!(s.shop.offers(&id, &0, &10).len(), 2);

    s.shop.accept(&id, &second);
    s.shop.withdraw_offer(&id, &first);

    assert_eq!(s.dollars(&s.lender), 1_000 * DOLLAR);
    assert_eq!(s.loan(&id).holder, s.buyer);
    assert_eq!(s.shop.offers(&id, &0, &10).len(), 0);
    assert_eq!(s.dollars(&s.shop.address), 0);
}

#[test]
fn a_withdrawn_offer_cannot_be_accepted_or_withdrawn_again() {
    let s = setup();
    let id = s.open();
    let n = s.shop.make_offer(&s.lender, &id, &s.terms());
    s.shop.withdraw_offer(&id, &n);
    let gone = Err(Ok(Error::OfferNotFound));
    assert_eq!(s.shop.try_accept(&id, &n), gone);
    assert_eq!(s.shop.try_withdraw_offer(&id, &n), gone);
}

#[test]
fn an_offer_ends_at_its_good_until_time() {
    let s = setup();
    let id = s.open();
    let n = s.shop.make_offer(&s.lender, &id, &s.terms());
    s.at(START + 3_601);
    let expired = Err(Ok(Error::OfferExpired));
    assert_eq!(s.shop.try_accept(&id, &n), expired);
    let late = s.shop.try_make_offer(&s.lender, &id, &s.terms());
    assert_eq!(late, Err(Ok(Error::OfferExpired)));

    s.at(START + 3_600);
    s.shop.accept(&id, &n);
}

#[test]
fn a_cancelled_pawn_returns_the_token_and_frees_the_offers() {
    let s = setup();
    let id = s.open();
    let n = s.shop.make_offer(&s.lender, &id, &s.terms());
    s.shop.cancel(&id);
    assert_eq!(s.tokens(&s.borrower), 10 * TOKEN);
    assert_eq!(s.shop.try_accept(&id, &n), Err(Ok(Error::WrongState)));
    s.shop.withdraw_offer(&id, &n);
    assert_eq!(s.dollars(&s.lender), 1_000 * DOLLAR);
}

#[test]
fn bad_input_is_refused() {
    let s = setup();
    let open = |token: &Address, amount| s.shop.try_open(&s.borrower, token, &amount);
    assert_eq!(open(&s.fund.address, 0), Err(Ok(Error::BadAmount)));
    let dollars = open(&s.cash.address, DOLLAR);
    assert_eq!(dollars, Err(Ok(Error::CashNotAccepted)));

    let id = s.open();
    let base = s.terms();
    let cases = [
        (0, 1, WEEK, Error::BadAmount),
        (1, -1, WEEK, Error::BadAmount),
        (i128::MAX, 1, WEEK, Error::BadAmount),
        (1, 1, MIN_TERM - 1, Error::BadTerm),
        (1, 1, MAX_TERM + 1, Error::BadTerm),
    ];
    for (principal, fee, term, error) in cases {
        let good_until = base.good_until;
        let terms = Terms {
            principal,
            fee,
            term,
            good_until,
        };
        let result = s.shop.try_make_offer(&s.lender, &id, &terms);
        assert_eq!(result, Err(Ok(error)));
    }
    assert_eq!(s.shop.try_pawn(&99), Err(Ok(Error::PawnNotFound)));
}

// The ticket

#[test]
fn a_sold_ticket_pays_the_seller_now_and_the_buyer_at_repayment() {
    let s = setup();
    let id = s.active();
    s.shop.set_ticket_price(&id, &Some(61 * DOLLAR));
    s.shop.buy_ticket(&s.buyer, &id, &(61 * DOLLAR));

    let loan = s.loan(&id);
    assert_eq!((loan.holder, loan.ask), (s.buyer.clone(), None));
    assert_eq!(s.dollars(&s.lender), 1_001 * DOLLAR);
    assert_eq!(s.dollars(&s.buyer), 939 * DOLLAR);

    s.shop.repay(&id);
    assert_eq!(s.dollars(&s.buyer), 1_001 * DOLLAR);
    assert_eq!(s.dollars(&s.lender), 1_001 * DOLLAR);
}

#[test]
fn a_sold_ticket_gives_the_buyer_the_token_if_nobody_repays() {
    let s = setup();
    let id = s.active();
    s.shop.set_ticket_price(&id, &Some(50 * DOLLAR));
    s.shop.buy_ticket(&s.buyer, &id, &(50 * DOLLAR));
    s.at(START + WEEK + 1);
    s.shop.claim(&id);
    assert_eq!(s.tokens(&s.buyer), 11 * TOKEN);
    assert_eq!(s.tokens(&s.lender), 10 * TOKEN);
}

#[test]
fn if_the_payment_fails_the_ticket_does_not_move() {
    let s = setup();
    let id = s.active();
    let price = 5_000 * DOLLAR; // more than the buyer has
    s.shop.set_ticket_price(&id, &Some(price));
    assert!(s.shop.try_buy_ticket(&s.buyer, &id, &price).is_err());
    let loan = s.loan(&id);
    assert_eq!((loan.holder, loan.ask), (s.lender.clone(), Some(price)));
}

#[test]
fn a_ticket_sells_only_at_the_price_the_buyer_agreed_to() {
    let s = setup();
    let id = s.active();
    let buy = |price: i128| s.shop.try_buy_ticket(&s.buyer, &id, &price);
    assert_eq!(buy(DOLLAR), Err(Ok(Error::NotForSale)));

    s.shop.set_ticket_price(&id, &Some(61 * DOLLAR));
    s.shop.set_ticket_price(&id, &Some(90 * DOLLAR));
    assert_eq!(buy(61 * DOLLAR), Err(Ok(Error::PriceChanged)));
    assert_eq!(buy(91 * DOLLAR), Err(Ok(Error::PriceChanged)));

    s.shop.set_ticket_price(&id, &None);
    assert_eq!(buy(90 * DOLLAR), Err(Ok(Error::NotForSale)));
    let zero = s.shop.try_set_ticket_price(&id, &Some(0));
    assert_eq!(zero, Err(Ok(Error::BadAmount)));
}

#[test]
fn a_borrower_can_buy_back_their_own_ticket() {
    let s = setup();
    let id = s.active();
    s.shop.set_ticket_price(&id, &Some(55 * DOLLAR));
    s.shop.buy_ticket(&s.borrower, &id, &(55 * DOLLAR));
    s.shop.repay(&id);
    // Borrowed $60, paid $55 for the ticket, then repaid themselves.
    assert_eq!(s.dollars(&s.borrower), 1_005 * DOLLAR);
    assert_eq!(s.tokens(&s.borrower), 10 * TOKEN);
}

// Things that go wrong outside the shop

#[test]
fn a_holder_who_cannot_receive_money_cannot_block_repayment() {
    let s = setup();
    let id = s.active();
    // The dollar's issuer freezes the lender: every payment to them now fails.
    let cash = StellarAssetClient::new(&s.env, &s.cash.address);
    s.cash_issuer.set_flag(IssuerFlags::RevocableFlag);
    cash.set_authorized(&s.lender, &false);
    assert!(s.cash.try_transfer(&s.buyer, &s.lender, &1).is_err());

    s.shop.repay(&id);
    assert_eq!(s.tokens(&s.borrower), 10 * TOKEN);
    let waiting = s.loan(&id).uncollected;
    assert_eq!(waiting, 62 * DOLLAR);
    assert!(s.shop.try_collect(&id).is_err());

    cash.set_authorized(&s.lender, &true);
    s.shop.collect(&id);
    assert_eq!(s.dollars(&s.lender), 1_002 * DOLLAR);
    let again = s.shop.try_collect(&id);
    assert_eq!(again, Err(Ok(Error::NothingToCollect)));
}

#[test]
fn a_restricted_fund_needs_its_issuer_to_approve_the_shop_first() {
    let s = setup();
    s.fund_issuer.set_flag(IssuerFlags::RequiredFlag);
    let refused = s.shop.try_open(&s.borrower, &s.fund.address, &TOKEN);
    assert!(refused.is_err());

    let fund = StellarAssetClient::new(&s.env, &s.fund.address);
    fund.set_authorized(&s.shop.address, &true);
    s.open();
    assert_eq!(s.tokens(&s.shop.address), TOKEN);
}

// Who has to sign

#[test]
fn each_action_needs_the_right_signature() {
    let s = setup();
    let signer = || {
        let signers: Vec<Address> = s.env.auths().into_iter().map(|(who, _)| who).collect();
        assert_eq!(signers.len(), 1, "one signature per action");
        signers[0].clone()
    };
    let id = s.open();
    assert_eq!(signer(), s.borrower);
    let n = s.shop.make_offer(&s.lender, &id, &s.terms());
    assert_eq!(signer(), s.lender);
    s.shop.withdraw_offer(&id, &n);
    assert_eq!(signer(), s.lender);
    let n = s.shop.make_offer(&s.lender, &id, &s.terms());
    s.shop.accept(&id, &n);
    assert_eq!(signer(), s.borrower);
    s.shop.set_ticket_price(&id, &Some(DOLLAR));
    assert_eq!(signer(), s.lender);
    s.shop.buy_ticket(&s.buyer, &id, &DOLLAR);
    assert_eq!(signer(), s.buyer);
    s.shop.repay(&id);
    assert_eq!(signer(), s.borrower);

    let cancelled = s.open();
    s.shop.cancel(&cancelled);
    assert_eq!(signer(), s.borrower);
    let forfeited = s.active();
    s.at(START + WEEK + 1);
    s.shop.claim(&forfeited);
    assert_eq!(signer(), s.lender);
}

#[test]
fn without_a_signature_nothing_moves() {
    let s = setup();
    let open = s.open();
    let n = s.shop.make_offer(&s.lender, &open, &s.terms());
    let active = s.active();
    s.shop.set_ticket_price(&active, &Some(DOLLAR));

    s.env.set_auths(&[]);
    assert!(s.shop.try_cancel(&open).is_err());
    assert!(s.shop.try_withdraw_offer(&open, &n).is_err());
    assert!(s.shop.try_accept(&open, &n).is_err());
    assert!(s.shop.try_repay(&active).is_err());
    assert!(s.shop.try_set_ticket_price(&active, &None).is_err());
    assert!(s.shop.try_buy_ticket(&s.buyer, &active, &DOLLAR).is_err());
    s.at(START + WEEK + 1);
    assert!(s.shop.try_claim(&active).is_err());
    assert_eq!(s.tokens(&s.shop.address), 2 * TOKEN);
}

// The books always balance

/// Runs 2,000 random actions, valid and invalid, and checks after each one that the shop holds
/// exactly the tokens of its live pawns and exactly the cash of its open offers and uncollected
/// repayments. The tally at the end proves that every action really did succeed.
#[test]
fn the_shop_always_holds_exactly_what_it_owes() {
    let mut succeeded = [0; 11];
    for seed in 1..=25 {
        let s = setup();
        let mut random = Random(seed);
        let people = [&s.borrower, &s.lender, &s.buyer];
        s.cash_issuer.set_flag(IssuerFlags::RevocableFlag);
        let cash = StellarAssetClient::new(&s.env, &s.cash.address);
        let mut now = START;
        s.open();
        for _ in 0..80 {
            let who = people[random.below(3)];
            let id = s.shop.count() - 1; // one live pawn at a time, the next opens when it ends
            let made = s.shop.pawn(&id).offers;
            let n = made.saturating_sub(1 + random.below(2) as u32);
            let price = 20 * DOLLAR;
            let terms = Terms {
                principal: price,
                fee: random.below(3) as i128 * DOLLAR,
                term: MIN_TERM + random.below(60) as u64,
                good_until: now + 200,
            };
            // Accepting and collecting are the hardest to hit by chance, so they are tried more often.
            let action = [0, 1, 2, 2, 3, 4, 4, 5, 6, 7, 7, 8, 8, 9, 9, 10][random.below(16)];
            // The holder is frozen by the dollar's issuer about half the time a loan is repaid.
            if let (5, State::Active(loan)) = (action, s.shop.pawn(&id).state) {
                cash.set_authorized(&loan.holder, &(random.below(2) == 0));
            }
            let worked = match action {
                0 => is_over(&s, id) && ok(s.shop.try_open(who, &s.fund.address, &(TOKEN / 2))),
                1 => random.below(3) == 0 && ok(s.shop.try_cancel(&id)),
                2 => ok(s.shop.try_make_offer(who, &id, &terms)),
                3 => ok(s.shop.try_withdraw_offer(&id, &n)),
                4 => ok(s.shop.try_accept(&id, &n)),
                5 => random.below(2) == 0 && ok(s.shop.try_repay(&id)),
                6 => ok(s.shop.try_claim(&id)),
                7 => ok(s.shop.try_set_ticket_price(&id, &Some(price))),
                8 => ok(s.shop.try_buy_ticket(who, &id, &price)),
                9 => ok(s.shop.try_collect(&id)),
                _ => {
                    cash.set_authorized(who, &true);
                    true
                }
            };
            succeeded[action] += worked as u32;
            now += random.below(9) as u64;
            s.at(now);
            check_books(&s);
        }
    }
    assert!(succeeded.iter().all(|times| *times >= 2), "{succeeded:?}");
}

/// Finished, with nothing left to collect.
fn is_over(s: &Setup, id: u32) -> bool {
    match s.shop.pawn(&id).state {
        State::Open | State::Active(_) => false,
        State::Repaid(loan) => loan.uncollected == 0,
        State::Forfeited(_) | State::Cancelled => true,
    }
}

fn ok<T, E, F, G>(result: Result<Result<T, E>, Result<F, G>>) -> bool {
    matches!(result, Ok(Ok(_)))
}

fn check_books(s: &Setup) {
    let (mut tokens, mut dollars) = (0, 0);
    for (id, pawn) in s.shop.pawns(&0, &100).iter().enumerate() {
        match pawn.state {
            State::Open | State::Active(_) => tokens += pawn.amount,
            State::Repaid(loan) => dollars += loan.uncollected,
            State::Forfeited(_) | State::Cancelled => {}
        }
        let offers = s.shop.offers(&(id as u32), &0, &100);
        dollars += offers
            .values()
            .iter()
            .map(|offer| offer.terms.principal)
            .sum::<i128>();
    }
    assert_eq!(s.tokens(&s.shop.address), tokens);
    assert_eq!(s.dollars(&s.shop.address), dollars);
}

/// A tiny repeatable random number generator (xorshift), so a failure can be replayed by its seed.
struct Random(u64);

impl Random {
    fn below(&mut self, limit: u64) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % limit) as usize
    }
}
