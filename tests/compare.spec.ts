import { expect, test } from '@playwright/test';

test('a wrong price closes the ordinary loan and leaves the pawn loan alone', async ({ page }) => {
  await page.goto('/');
  const ordinary = page.getByTestId('ordinary');
  const pawn = page.getByTestId('pawn');
  const press = (name: string) => page.getByRole('button', { name }).click();

  await press('Set up both loans');
  await expect(page.getByTestId('price')).toHaveText('$100');
  await expect(ordinary).toContainText('Debt is 60% of the posted value');

  await press('Bad price: minus 40%');
  await expect(ordinary).toContainText('Closed out');
  await expect(ordinary).toContainText('None. A bot took it.');
  await expect(page.getByTestId('price')).toHaveText('$60');
  await expect(pawn).toContainText('1 FUND');
  await expect(pawn).not.toContainText('Repaid');

  await press('Price corrects itself');
  await expect(page.getByTestId('price')).toHaveText('$100');
  await expect(ordinary).toContainText('Closed out');

  await press('Repay the pawn loan');
  await expect(pawn).toContainText('Repaid');
  await expect(pawn).toContainText('back with the borrower');
  await expect(page.getByRole('heading', { name: 'What the borrower is left with' })).toBeVisible();

  // Everything shown is on the network, so it is still there after a reload.
  await page.reload();
  await expect(ordinary).toContainText('Closed out');
  await expect(pawn).toContainText('Repaid');
  await expect(page.locator('.log li')).toHaveCount(10);
});
