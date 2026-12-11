import { expect, test, type Page } from '@playwright/test';
import { testTime } from './reference';

const navigation = (page: Page) => page.getByRole('navigation').filter({ hasText: /Hoje.*Prêmios.*Notícias/s });

async function checkSelection(page: Page, name: string) {
  const nav = navigation(page);
  await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
  await expect(nav.locator('[aria-current="page"]')).toContainText(name);
  const bounds = (await nav.boundingBox())!;
  expect(bounds.y + bounds.height).toBeCloseTo(page.viewportSize()!.height, 0);
  const active = nav.locator('[aria-current="page"]');
  await expect(active).toHaveCSS('color', 'rgb(231, 184, 73)');
  await expect(active).toHaveCSS('background-color', 'rgb(32, 33, 31)');
  const marker = await active.evaluate(el => {
    const style = getComputedStyle(el, '::before');
    return [style.width, style.height, style.top, style.backgroundColor];
  });
  expect(marker).toEqual(['26px', '2px', '0px', 'rgb(231, 184, 73)']);
  for (const tab of await nav.getByRole('link').all()) {
    const box = (await tab.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(62);
    expect(box.width).toBeGreaterThanOrEqual(48);
    const icon = (await tab.locator('svg').boundingBox())!;
    expect([icon.width, icon.height]).toEqual([21, 21]);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(await tab.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
}

for (const [width, height, font] of [[390, 844, 100], [320, 568, 200]]) {
  test(`all three destinations, selection and back at ${width}×${height}, ${font}% text`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.clock.setFixedTime(testTime);
    await page.goto('http://127.0.0.1:5194');
    await expect(page.getByRole('heading', { name: 'Oi, Vitor!' })).toBeVisible();
    await page.evaluate(font => { document.documentElement.style.fontSize = `${font}%`; }, font);
    await checkSelection(page, 'Hoje');
    const nav = navigation(page);
    if (font === 100) expect((await nav.boundingBox())!.height).toBe(71);
    const buttons = nav.getByRole('link');
    await expect(buttons).toHaveCount(3);
    const rewardTab = buttons.filter({ hasText: 'Prêmios' });
    const newsTab = buttons.filter({ hasText: 'Notícias' });
    await rewardTab.click();
    await checkSelection(page, 'Prêmios');
    await expect(page.getByText('30 min de videogame', { exact: true })).toBeVisible();
    // The final item in a long catalog remains reachable above the navigation.
    const lastReward = page.getByRole('button', { name: 'Resgatar', exact: true }).last();
    await lastReward.scrollIntoViewIfNeeded();
    const item = (await lastReward.boundingBox())!;
    expect(item.y + item.height).toBeLessThanOrEqual((await nav.boundingBox())!.y);
    await newsTab.click();
    await checkSelection(page, 'Notícias');
    await expect(page.getByText('Notícias do Galo', { exact: true })).toBeVisible();
    await page.goBack();
    await checkSelection(page, 'Prêmios');
    await nav.getByRole('link').filter({ hasText: 'Hoje' }).click();
    await checkSelection(page, 'Hoje');
    await page.getByRole('button', { name: /Hora de brincar/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Completar tarefa?' });
    await expect(dialog).toBeVisible();
    // A touch where the navigation lives cannot hit a destination under the task modal.
    const underDialog = await page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight - 20)?.closest('nav'));
    expect(underDialog).toBeFalsy();
    await dialog.getByRole('button', { name: 'Não', exact: true }).click();
    await checkSelection(page, 'Hoje');
  });
}
