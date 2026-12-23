import { expect, test, type Page } from '@playwright/test';
import { Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk';

/**
 * A stand-in for the Freighter extension: it answers the same messages on the page, and signs with a
 * key that stays outside the browser. It shows that the page speaks to a wallet correctly, not that
 * the real extension accepts it.
 */
async function installWallet(page: Page, key: Keypair, networkPassphrase: string) {
  await page.exposeFunction('signForTest', (xdr: string) => {
    const transaction = TransactionBuilder.fromXDR(xdr, networkPassphrase);
    transaction.sign(key);
    return transaction.toXDR();
  });
  const wallet = { publicKey: key.publicKey(), networkPassphrase };
  await page.addInitScript(({ publicKey, networkPassphrase }) => {
    const answer = async (request: { type: string; transactionXdr: string }) => {
      switch (request.type) {
        case 'REQUEST_ACCESS':
          return { publicKey };
        case 'REQUEST_NETWORK_DETAILS':
          return { networkDetails: { network: 'TEST', networkUrl: '', networkPassphrase } };
        case 'SUBMIT_TRANSACTION': {
          const { signForTest } = window as unknown as { signForTest: (xdr: string) => string };
          const signedTransaction = await signForTest(request.transactionXdr);
          return { signedTransaction, signerAddress: publicKey };
        }
      }
      return {};
    };
    Object.assign(window, { freighter: true });
    window.addEventListener('message', async ({ data }) => {
      if (data?.source !== 'FREIGHTER_EXTERNAL_MSG_REQUEST') return;
      const reply = await answer(data);
      const source = 'FREIGHTER_EXTERNAL_MSG_RESPONSE';
      window.postMessage({ source, messagedId: data.messageId, ...reply }, location.origin);
    });
  }, wallet);
}

const useWallet = (page: Page) => page.getByRole('button', { name: /^My own wallet/ }).click();

test('a person can pawn a token from their own wallet', async ({ page }) => {
  const key = Keypair.random();
  await installWallet(page, key, Networks.STANDALONE);
  await page.goto('/#desk');
  await useWallet(page);
  await expect(page.locator('.wallet')).toContainText(key.publicKey().slice(0, 5));
  await page.getByRole('button', { name: 'Get test tokens' }).click();
  await expect(page.getByTestId('fund-balance')).toHaveText('10');
  await page.getByRole('button', { name: 'Pawn and ask for offers' }).click();
  await expect(page.getByTestId('fund-balance')).toHaveText('9');
  await page.getByRole('tab', { name: 'Mine' }).click();
  await page.getByRole('button', { name: 'Take the token back' }).click();
  await expect(page.getByTestId('fund-balance')).toHaveText('10');
});

test('a wallet on another network is turned away', async ({ page }) => {
  await installWallet(page, Keypair.random(), Networks.PUBLIC);
  await page.goto('/#desk');
  await useWallet(page);
  await expect(page.getByRole('alert')).toContainText('another network');
});

test('without a wallet the page says how to get one', async ({ page }) => {
  await page.goto('/#desk');
  await useWallet(page);
  await expect(page.getByRole('alert')).toContainText('Install the Freighter wallet');
});
