use soroban_sdk::{
    testutils::Address as _,
    token::{StellarAssetClient, TokenClient},
    Address, Env,
};

use crate::{Error, PriceLoanMock, PriceLoanMockClient, Status};

const UNIT: i128 = 10_000_000;

struct Setup<'a> {
    env: Env,
    loans: PriceLoanMockClient<'a>,
    fund: TokenClient<'a>,
    cash: TokenClient<'a>,
    borrower: Address,
    feed: Address,
    liquidator: Address,
}

/// The fund token is posted at $100. The borrower has 10 of them, the liquidator has $1,000.
fn setup<'a>() -> Setup<'a> {
    let env = Env::default();
    env.mock_all_auths();
    let token = |env: &Env| {
        env.register_stellar_asset_contract_v2(Address::generate(env))
            .address()
    };
    let (fund, cash) = (token(&env), token(&env));
    let loans = env.register(PriceLoanMock, (&cash,));
    let [borrower, feed, liquidator] = [0; 3].map(|_| Address::generate(&env));
    StellarAssetClient::new(&env, &fund).mint(&borrower, &(10 * UNIT));
    StellarAssetClient::new(&env, &cash).mint(&liquidator, &(1_000 * UNIT));
    StellarAssetClient::new(&env, &cash).mint(&loans, &(1_000 * UNIT));
    let loans = PriceLoanMockClient::new(&env, &loans);
    loans.post_price(&feed, &(100 * UNIT));
    Setup {
        loans,
        fund: TokenClient::new(&env, &fund),
        cash: TokenClient::new(&env, &cash),
        env,
        borrower,
        feed,
        liquidator,
    }
}

impl Setup<'_> {
    /// 1 fund token against $60.
    fn open(&self) -> u32 {
        let token = &self.fund.address;
        self.loans
            .open(&self.borrower, &self.feed, token, &UNIT, &(60 * UNIT))
    }
}

#[test]
fn a_price_40_percent_lower_costs_the_borrower_the_whole_token() {
    let s = setup();
    let id = s.open();
    assert_eq!(s.loans.debt_share(&id), 6_000);
    let healthy = s.loans.try_liquidate(&s.liquidator, &id);
    assert_eq!(healthy, Err(Ok(Error::Healthy)));

    s.loans.post_price(&s.feed, &(60 * UNIT));
    s.loans.liquidate(&s.liquidator, &id);

    assert_eq!(s.loans.position(&id).status, Status::Liquidated);
    assert_eq!(s.fund.balance(&s.liquidator), UNIT);
    assert_eq!(s.fund.balance(&s.borrower), 9 * UNIT);
    assert_eq!(s.cash.balance(&s.liquidator), 940 * UNIT);

    // The price coming back doesn't bring the token back.
    s.loans.post_price(&s.feed, &(100 * UNIT));
    assert_eq!(s.loans.try_repay(&id), Err(Ok(Error::NotOpen)));
}

#[test]
fn a_smaller_drop_takes_only_part_of_the_token() {
    let s = setup();
    let id = s.open();
    s.loans.post_price(&s.feed, &(75 * UNIT));
    s.loans.liquidate(&s.liquidator, &id);
    // $60 plus 5% is $63, which is 0.84 of a token at $75.
    assert_eq!(s.fund.balance(&s.liquidator), 84 * UNIT / 100);
    assert_eq!(s.fund.balance(&s.borrower), 9 * UNIT + 16 * UNIT / 100);
}

#[test]
fn repaying_returns_the_collateral() {
    let s = setup();
    let id = s.open();
    assert_eq!(s.cash.balance(&s.borrower), 60 * UNIT);
    s.loans.repay(&id);
    assert_eq!(s.cash.balance(&s.borrower), 0);
    assert_eq!(s.fund.balance(&s.borrower), 10 * UNIT);
}

#[test]
fn one_feed_does_not_move_loans_on_another() {
    let s = setup();
    let id = s.open();
    let stranger = Address::generate(&s.env);
    s.loans.post_price(&stranger, &UNIT);
    let result = s.loans.try_liquidate(&s.liquidator, &id);
    assert_eq!(result, Err(Ok(Error::Healthy)));
}

#[test]
fn bad_input_is_refused() {
    let s = setup();
    let open = |feed: &Address, collateral: i128, debt: i128| {
        let token = &s.fund.address;
        let result = s
            .loans
            .try_open(&s.borrower, feed, token, &collateral, &debt);
        result.unwrap_err().unwrap()
    };
    assert_eq!(open(&s.feed, UNIT, 71 * UNIT), Error::BorrowsTooMuch);
    assert_eq!(open(&s.feed, 0, UNIT), Error::BadAmount);
    assert_eq!(open(&s.borrower, UNIT, UNIT), Error::NoPrice);
    let zero = s.loans.try_post_price(&s.feed, &0);
    assert_eq!(zero, Err(Ok(Error::BadAmount)));
    assert_eq!(s.loans.try_position(&9), Err(Ok(Error::NotFound)));
}
