import { expect, type Page } from '@playwright/test';

export async function signIn(page: Page, role: 'parent' | 'child') {
  const res = await page.request.post('/fixture/session/' + role);
  expect(res.status()).toBe(204);
  await page.addInitScript(role => {
    if (!sessionStorage.getItem('fixture-initialized')) {
      localStorage.setItem('star_routine_role', role);
      sessionStorage.setItem('fixture-initialized', '1');
    }
  }, role);
}

export async function goAsParent(page: Page) {
  await signIn(page, 'parent');
  await page.goto('/parent');
  await expect(page).toHaveURL('/parent');
  await expect(page.getByText(/Gerenciar/i).first()).toBeVisible();
}

export async function goAsChild(page: Page) {
  await signIn(page, 'child');
  await page.goto('/child');
  await expect(page.getByText(/Oi,.*Vitor/)).toBeVisible();
}
