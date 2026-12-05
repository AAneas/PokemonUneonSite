import { test, expect } from '@playwright/test';

test('basic page load', async ({ page }) => {
  await page.goto('/PokemonUneonSite/');
  await expect(page).toHaveTitle(/Pokémon Uneon/);
});

test('favicon loads from Drive', async ({ page }) => {
  await page.goto('/PokemonUneonSite/');
  const favicon = page.locator('link[rel="icon"]');
  const href = await favicon.getAttribute('href');
  expect(href).toMatch(/drive\.google\.com\/thumbnail/);
});
