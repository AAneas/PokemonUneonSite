import { test, expect } from '@playwright/test';

test.describe('Pokémon images', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/PokemonUneonSite/');
    await page.waitForLoadState('networkidle');

    const authForm = page.locator('form').first();
    if (await authForm.isVisible({ timeout: 5000 }).catch(() => false)) {
      await page.fill('input[id="pseudonyme"]', `testuser_${Date.now()}`);
      await page.fill('input[id="password"]', 'testpass123');
      await page.click('button[type="submit"]');
      await page.waitForURL('**/PokemonUneonSite/**', { timeout: 10000 });
    }

    const createTableForm = page.locator('form:has(input[id="table-name"])').first();
    if (await createTableForm.isVisible({ timeout: 5000 }).catch(() => false)) {
      await page.fill('input[id="table-name"]', 'Test Campaign');
      await page.click('button:has-text("Créer")');
      await page.waitForLoadState('networkidle');
    }

    await page.click('button:has-text("Pokédex")');
    await page.waitForLoadState('networkidle');
    await page.waitForSelector('.pokemon-list-art', { timeout: 15000 });
  });

  test('Pokédex images load from Drive', async ({ page }) => {
    await page.waitForSelector('.pokemon-list-art', { timeout: 10000 });
    const firstArtwork = page.locator('.pokemon-list-art').first();
    await expect(firstArtwork).toBeVisible();
    const src = await firstArtwork.getAttribute('src');
    expect(src).toMatch(/drive\.google\.com|thumbnail/);
    await firstArtwork.evaluate((img: HTMLImageElement) => {
      if (img.complete) return Promise.resolve();
      return new Promise(resolve => { img.onload = resolve; img.onerror = resolve; });
    });
    const naturalWidth = await firstArtwork.evaluate((img: HTMLImageElement) => img.naturalWidth);
    expect(naturalWidth).toBeGreaterThan(0);
  });

  test('Pokémon detail images load', async ({ page }) => {
    await page.waitForSelector('.pokemon-list-art', { timeout: 10000 });
    await page.locator('.pokemon-row').first().click();
    await page.waitForSelector('.pokemon-detail-art', { timeout: 5000 });
    const detailArtwork = page.locator('.pokemon-detail-art');
    await expect(detailArtwork).toBeVisible();
    const src = await detailArtwork.getAttribute('src');
    expect(src).toMatch(/drive\.google\.com|thumbnail/);
    await detailArtwork.evaluate((img: HTMLImageElement) => {
      if (img.complete) return Promise.resolve();
      return new Promise(resolve => { img.onload = resolve; img.onerror = resolve; });
    });
    const naturalWidth = await detailArtwork.evaluate((img: HTMLImageElement) => img.naturalWidth);
    expect(naturalWidth).toBeGreaterThan(0);
  });
});
