import { test, expect } from '@playwright/test';
import { goAsChild } from './helpers';

test.describe('Child dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await goAsChild(page);
  });

  test.describe('Header', () => {
    test('shows greeting with child name', async ({ page }) => {
      await expect(page.getByText(/Oi,.*Vitor/)).toBeVisible();
    });

    test('shows star balance badge', async ({ page }) => {
      await expect(page.getByText(/⭐.*42|42.*⭐/)).toBeVisible();
    });

    test('shows the family switch control', async ({ page }) => {
      await expect(page.getByText('🐔', {exact:true})).toBeVisible();
    });
  });

  test.describe('Tasks section', () => {
    test('shows "Tarefas de Hoje" section title', async ({ page }) => {
      await expect(page.getByText('Tarefas de Hoje')).toBeVisible();
    });

    test('shows progress text with task counts', async ({ page }) => {
      // The tasks section header shows "Tarefas de Hoje (completed/total)"
      await expect(page.getByText(/Tarefas de Hoje \(\d+\/\d+\)/)).toBeVisible();
    });

    test("opens and collapses today's task list", async ({ page }) => {
      const header = page.getByRole('button', {name:/Tarefas de Hoje/});
      await header.click();
      await expect(page.getByRole('button', {name:/Escovar os dentes/})).toBeHidden();
      await header.click();
      await expect(page.getByRole('button', {name:/Escovar os dentes/})).toBeVisible();
    });

    test('renders task cards with names from the test household', async ({ page }) => {
      await expect(page.getByText('Escovar os dentes')).toBeVisible();
    });

    test('tapping incomplete task opens confirmation modal', async ({ page }) => {
      // Click a task card (first available)
      const taskCard = page.locator('button').filter({ hasText: /Escovar os dentes/ });
      await taskCard.click();
      // Modal should appear with "Fiz sim!" and "Não" buttons
      await expect(page.getByRole('button', { name: /Fiz sim/i })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Não' })).toBeVisible();
    });

    test('tapping "Não" in modal closes it without completing', async ({ page }) => {
      const taskCard = page.locator('button').filter({ hasText: /Escovar os dentes/ });
      await taskCard.click();
      await page.getByRole('button', { name: 'Não' }).click();
      // Modal should be gone
      await expect(page.getByRole('button', { name: /Fiz sim/i })).not.toBeVisible();
    });
  });

  test.describe('Task confirmation modal', () => {
    test('modal shows star points', async ({ page }) => {
      const taskCard = page.locator('button').filter({ hasText: /Escovar os dentes/ });
      await taskCard.click();
      // Should show star points
      await expect(page.getByText(/pontos|\+\d+/i)).toBeVisible();
    });

    test('confirming a task records it as pending until parent review', async ({ page }) => {
      await page.getByRole('button', {name:/Escovar os dentes/}).click();
      const posted = page.waitForResponse(response =>
        response.request().method() === 'POST' && response.url().includes('/api/v1/tasks/task-1/complete'));
      await page.getByRole('button', {name:/Fiz sim/}).click();
      expect((await posted).ok()).toBe(true);
      await page.reload();
      await expect(page.getByRole('button', {name:/Escovar os dentes/})).toBeDisabled();
      await expect(page.getByText(/⭐.*42|42.*⭐/)).toBeVisible();
    });
  });

  test.describe('Rewards section', () => {
    test('shows "Meus Prêmios" section title', async ({ page }) => {
      await expect(page.getByText('Meus Prêmios')).toBeVisible();
    });

    test('renders reward cards from the test household', async ({ page }) => {
      // Rewards section is collapsed by default — click to expand it
      await page.getByText(/Meus Prêmios/i).click();
      await expect(page.getByText(/videogame/i)).toBeVisible();
    });

    test('"Resgatar" button visible on affordable rewards', async ({ page }) => {
      // Rewards section is collapsed by default — click to expand it
      await page.getByText(/Meus Prêmios/i).click();
      // "30 min de videogame" costs 10 stars — should show Resgatar
      await expect(page.getByRole('button', { name: 'Resgatar' }).first()).toBeVisible();
    });
  });

  test.describe('Navigation', () => {
    test('the family switch opens the protected parent PIN screen', async ({ page }) => {
      await page.getByText('🐔', {exact:true}).click({clickCount:3});
      await expect(page).toHaveURL('/parent-pin');
    });
  });
});
