import { expect, test } from '@playwright/test';

test('registration fallback retains the program and event after automatic app handoff', async ({ page }) => {
  const query = 'tenant=huddleway&team=fixture&eventId=fixture-123';
  // A custom scheme may prevent the browser from reaching the load event.
  await page.goto('/register/?' + query, { waitUntil: 'commit' });
  await expect(page.locator('#open-app')).toHaveAttribute('href', 'huddleway://register?' + query);
  await expect(page.locator('#context-line')).toHaveText(
    'tenant=huddleway | team=fixture | eventId=fixture-123',
  );
});

test('registration fallback handles a missing event without opening a custom URL', async ({ page }) => {
  await page.goto('/register/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#open-app')).toHaveAttribute('href', 'huddleway://register');
  await expect(page.locator('#context-line')).toHaveText('No registration details were included in this link.');
});
