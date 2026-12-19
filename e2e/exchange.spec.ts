import { expect, test, type Page } from '@playwright/test';

// Since same instance of Exchange will be used across many tests (and possibly test runs), test
// each set of functionality with distinct prices and traderIds.

async function selectSymbol(page: Page, symbol: string) {
  const tab = page.locator(`[data-testid="symbol-tab"][data-symbol="${symbol}"]`);
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

async function placeOrder(
  page: Page,
  o: { trader: string; side: 'buy' | 'sell'; type?: 'limit' | 'market'; price?: string; quantity: string },
) {
  await page.getByTestId('order-trader').fill(o.trader);
  await page.getByTestId('order-side').selectOption(o.side);
  await page.getByTestId('order-type').selectOption(o.type ?? 'limit');
  if (o.price !== undefined) await page.getByTestId('order-price').fill(o.price);
  await page.getByTestId('order-quantity').fill(o.quantity);
  await page.getByTestId('order-submit').click();
}

test('page loads with symbol tabs', async ({ page }) => {
  await page.goto('/');
  const tabs = page.getByTestId('symbol-tab');
  await expect(tabs).toHaveCount(3);
  await expect(tabs).toHaveText(['ZEPH', 'KORV', 'MILO']);
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('last-price')).toBeVisible();
  await expect(page.getByTestId('order-submit')).toBeVisible();
});

test('resting sell then crossing buy shows a trade and the last price', async ({ page }) => {
  await page.goto('/');
  await selectSymbol(page, 'ZEPH');

  await placeOrder(page, { trader: 'e2e-seller', side: 'sell', price: '123.45', quantity: '7' });
  await expect(page.getByTestId('order-result')).toContainText('open');
  await expect(page.getByTestId('book-ask-row').filter({ hasText: '123.45' })).toHaveCount(1);

  await placeOrder(page, { trader: 'e2e-buyer', side: 'buy', price: '123.45', quantity: '7' });
  await expect(page.getByTestId('order-result')).toContainText('filled');

  const row = page.getByTestId('trade-row').first();
  await expect(row).toContainText('123.45');
  await expect(row).toHaveClass(/buy/);
  await expect(page.getByTestId('last-price')).toHaveText('123.45');
  await expect(page.getByTestId('book-ask-row').filter({ hasText: '123.45' })).toHaveCount(0);
});

test('switching symbols changes the book', async ({ page }) => {
  await page.goto('/');
  await selectSymbol(page, 'KORV');
  await placeOrder(page, { trader: 'e2e-korv', side: 'buy', price: '42.17', quantity: '3' });
  await expect(page.getByTestId('order-result')).toContainText('open');
  const korvBid = page.getByTestId('book-bid-row').filter({ hasText: '42.17' });
  await expect(korvBid).toHaveCount(1);

  await selectSymbol(page, 'MILO');
  await expect(page.getByText('Order ticket · MILO')).toBeVisible();
  await expect(page.getByTestId('book-bid-row').filter({ hasText: '42.17' })).toHaveCount(0);

  await selectSymbol(page, 'KORV');
  await expect(korvBid).toHaveCount(1);
});

test('an invalid order shows the error', async ({ page }) => {
  await page.goto('/');
  await placeOrder(page, { trader: 'e2e-bad', side: 'buy', price: '100.00', quantity: '0' });
  const err = page.getByTestId('order-error');
  await expect(err).toBeVisible();
  await expect(err.locator('code')).toHaveText('validation_error');
  await expect(page.getByTestId('order-result')).toHaveCount(0);
});
