import { test, expect } from '@playwright/test';

test.describe('Pokémon images', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/PokemonUneonSite/');
    await page.waitForLoadState('networkidle');

    // Handle auth - create account and table
    const authForm = page.locator('form').first();
    if (await authForm.isVisible({ timeout: 5000 }).catch(() => false)) {
      // Create a test account
      await page.fill('input[id="pseudonyme"]', `testuser_${Date.now()}`);
      await page.fill('input[id="password"]', 'testpass123');
      await page.click('button[type="submit"]');
      await page.waitForURL('**/PokemonUneonSite/**', { timeout: 10000 });
    }

    // Create a table if needed
    const createTableForm = page.locator('form:has(input[id="table-name"])').first();
    if (await createTableForm.isVisible({ timeout: 5000 }).catch(() => false)) {
      await page.fill('input[id="table-name"]', 'Test Campaign');
      await page.click('button:has-text("Créer")');
      await page.waitForLoadState('networkidle');
    }

    // Click Pokédex button
    await page.click('button:has-text("Pokédex")');
    await page.waitForLoadState('networkidle');
    await page.waitForSelector('.pokemon-list-art', { timeout: 15000 });
  });

  test('Pokédex images load from Drive', async ({ page }) => {
    // Wait for Pokémon list to load
    await page.waitForSelector('.pokemon-list-art', { timeout: 10000 });

    // Check that at least one Pokémon artwork loads from Drive
    const firstArtwork = page.locator('.pokemon-list-art').first();
    await expect(firstArtwork).toBeVisible();

    const src = await firstArtwork.getAttribute('src');
    expect(src).toMatch(/drive\.google\.com|thumbnail/);

    // Wait for image to fully load
    await firstArtwork.evaluate((img: HTMLImageElement) => {
      if (img.complete) return Promise.resolve();
      return new Promise(resolve => {
        img.onload = resolve;
        img.onerror = resolve;
      });
    });

    // Verify the image actually loads (no broken image)
    const naturalWidth = await firstArtwork.evaluate((img: HTMLImageElement) => img.naturalWidth);
    expect(naturalWidth).toBeGreaterThan(0);
  });

  test('Pokémon detail images load', async ({ page }) => {
    await page.waitForSelector('.pokemon-list-art', { timeout: 10000 });

    // Click first Pokémon to open detail
    await page.locator('.pokemon-row').first().click();
    await page.waitForSelector('.pokemon-detail-art', { timeout: 5000 });

    const detailArtwork = page.locator('.pokemon-detail-art');
    await expect(detailArtwork).toBeVisible();

    const src = await detailArtwork.getAttribute('src');
    expect(src).toMatch(/drive\.google\.com|thumbnail/);

    // Wait for image to fully load
    await detailArtwork.evaluate((img: HTMLImageElement) => {
      if (img.complete) return Promise.resolve();
      return new Promise(resolve => {
        img.onload = resolve;
        img.onerror = resolve;
      });
    });

    const naturalWidth = await detailArtwork.evaluate((img: HTMLImageElement) => img.naturalWidth);
    expect(naturalWidth).toBeGreaterThan(0);
  });
});