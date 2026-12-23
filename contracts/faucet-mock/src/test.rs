use soroban_sdk::{
    testutils::Address as _,
    token::{StellarAssetClient, TokenClient},
    Address, Env,
};

use crate::{FaucetMock, FaucetMockClient, CASH_AMOUNT, FUND_AMOUNT};

#[test]
fn a_drip_hands_out_both_tokens() {
    let env = Env::default();
    env.mock_all_auths();
    let token = || {
        env.register_stellar_asset_contract_v2(Address::generate(&env))
            .address()
    };
    let (fund, cash) = (token(), token());
    let faucet = env.register(FaucetMock, (&fund, &cash));
    // As in the deploy script: the faucet becomes the admin of both assets.
    for asset in [&fund, &cash] {
        StellarAssetClient::new(&env, asset).set_admin(&faucet);
    }
    let visitor = Address::generate(&env);

    FaucetMockClient::new(&env, &faucet).drip(&visitor);

    assert_eq!(TokenClient::new(&env, &fund).balance(&visitor), FUND_AMOUNT);
    assert_eq!(TokenClient::new(&env, &cash).balance(&visitor), CASH_AMOUNT);
}
