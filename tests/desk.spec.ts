import { expect, test, type Locator, type Page } from '@playwright/test';

/** Pawns a token as the borrower and returns its ticket. */
async function pawn(page: Page): Promise<Locator> {
  await page.goto('/#desk');
  await page.getByRole('button', { name: 'Pawn and ask for offers' }).click();
  await done(page, 'pawn your token');
  // The newest pawn that belongs to this browser's borrower comes first.
  await shelf(page, 'Mine');
  const id = await page.locator('.ticket').first().getAttribute('data-testid');
  return page.getByTestId(id!);
}

const done = (page: Page, what: string) =>
  expect(page.getByRole('status')).toContainText(`Done: ${what}`);
const be = (page: Page, person: string) =>
  page.getByRole('button', { name: new RegExp(`^${person}`) }).click();
const shelf = (page: Page, name: string) => page.getByRole('tab', { name }).click();

test('a lender sells the ticket and the buyer gets the repayment', async ({ page }) => {
  const ticket = await pawn(page);

  await be(page, 'Lender');
  await shelf(page, 'Offers wanted');
  await ticket.getByRole('button', { name: 'Make offer' }).click();
  await done(page, 'make an offer');

  await be(page, 'Borrower');
  await ticket.getByRole('button', { name: 'Accept' }).click();
  await done(page, 'accept the offer');

  await be(page, 'Lender');
  await shelf(page, 'Mine');
  await expect(ticket).toContainText('Running');
  await ticket.getByRole('button', { name: 'Put up for sale' }).click();
  await done(page, 'put the ticket up for sale');
  await ticket.getByRole('button', { name: 'Take off sale' }).click();
  await done(page, 'take the ticket off sale');
  await ticket.getByRole('button', { name: 'Put up for sale' }).click();
  await done(page, 'put the ticket up for sale');

  await be(page, 'Ticket buyer');
  await shelf(page, 'Tickets for sale');
  await ticket.getByRole('button', { name: 'Buy the ticket for $61' }).click();
  await done(page, 'buy the ticket');
  await expect(page.getByTestId('cash-balance')).toHaveText('$1,939');

  await be(page, 'Borrower');
  await shelf(page, 'Mine');
  await ticket.getByRole('button', { name: 'Repay $62' }).click();
  await done(page, 'repay the loan');
  await shelf(page, 'Finished');
  await expect(ticket).toContainText('Repaid');

  await be(page, 'Ticket buyer');
  await expect(page.getByTestId('cash-balance')).toHaveText('$2,001');
});

test('a loan nobody repays ends with the lender holding the token', async ({ page }) => {
  test.setTimeout(300_000);
  const ticket = await pawn(page);

  await be(page, 'Lender');
  await shelf(page, 'Offers wanted');
  await ticket.getByRole('combobox', { name: /^For/ }).selectOption('2 min');
  await ticket.getByRole('button', { name: 'Make offer' }).click();
  await done(page, 'make an offer');
  await be(page, 'Borrower');
  await ticket.getByRole('button', { name: 'Accept' }).click();
  await done(page, 'accept the offer');

  await be(page, 'Lender');
  await shelf(page, 'Mine');
  await expect(ticket.getByRole('button', { name: 'Claim the token' })).toBeHidden();
  await expect(ticket).toContainText('Past due', { timeout: 150_000 });
  await ticket.getByRole('button', { name: 'Claim the token' }).click();
  await done(page, 'claim the token');
  await expect(page.getByTestId('fund-balance')).toHaveText('11');
});

test('a contract refusal is shown in plain words', async ({ page }) => {
  await page.goto('/#desk');
  await page.getByLabel('Pawn this many fund tokens').fill('5000');
  await page.getByRole('button', { name: 'Pawn and ask for offers' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    "This account doesn't have enough of the token for that.",
  );
});
