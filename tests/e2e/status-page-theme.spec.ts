/// <reference lib="dom" />

import { expect, test } from '@playwright/test';

test('the compiled status palette can override the device theme within a preview', async ({
  page,
}) => {
  await page.goto('/');
  // Use the application's compiled styles without requiring an operator account or a saved page.
  await page.evaluate(() => {
    const preview = document.createElement('section');
    preview.id = 'status-theme-fixture';
    preview.className = 'bg-rail-surface text-rail-text';
    document.body.append(preview);
  });

  const preview = page.locator('#status-theme-fixture');
  const palette = {
    light: { surface: 'rgb(255, 255, 255)', canvas: 'rgb(255, 255, 255)', text: 'rgb(28, 28, 28)' },
    dark: { surface: 'rgb(24, 24, 24)', canvas: 'rgb(18, 18, 18)', text: 'rgb(237, 237, 237)' },
  };
  for (const device of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: device });
    const selected = device === 'light' ? 'dark' : 'light';
    await preview.evaluate((element, theme) => {
      element.setAttribute('data-status-theme', theme);
    }, selected);

    await expect(preview).toHaveCSS('background-color', palette[selected].surface);
    await expect(preview).toHaveCSS('color', palette[selected].text);
    await expect(page.locator('body')).toHaveCSS('background-color', palette[device].canvas);
    await expect(page.locator('body')).toHaveCSS('color', palette[device].text);
  }
});
