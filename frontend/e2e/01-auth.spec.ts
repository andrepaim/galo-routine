import { test, expect } from '@playwright/test';
import { goAsChild } from './helpers';

test('anonymous families land on the login screen', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL('/login');
});

test('a query parameter cannot sign a parent in', async ({ page }) => {
  await page.goto('/?dev=parent');
  await expect(page).toHaveURL('/login');
});

test.describe('Parent PIN', () => {
  test.beforeEach(async ({page}) => {
    await goAsChild(page);
    await page.goto('/parent-pin');
  });

  test('an incorrect PIN keeps the family in child mode', async ({page}) => {
    await page.getByLabel('PIN dos pais', {exact:true}).fill('0000');
    await page.getByRole('button', {name:'Entrar'}).click();
    await expect(page.getByText(/incorreto|inválido/i)).toBeVisible();
    await page.goto('/parent/manage');
    await expect(page).toHaveURL('/parent-pin');
  });

  test('the parent PIN unlocks review and enables pairing a device', async ({page}) => {
    await page.getByLabel('PIN dos pais', {exact:true}).fill('7428');
    await page.getByRole('button', {name:'Entrar'}).click();
    await expect(page).toHaveURL('/parent');
    await expect(page.getByRole('button', {name:/Parear Android/i})).toBeVisible();
  });
});
