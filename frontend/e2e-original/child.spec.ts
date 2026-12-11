import { expect, test, type Page } from '@playwright/test';
import { originalSchedule } from '../src/original/data/fixture';
import { installReferenceApi, testTime } from './reference';
import { capture, compareScreens } from './screen';

const previewUrl = 'http://127.0.0.1:5194';
const article = originalSchedule.news[0];
const nav = (page: Page) => page.getByRole('navigation').filter({ hasText: /Hoje.*Prêmios.*Notícias/s });
const rewards = (page: Page) => page.getByRole('button', { name: /Meus Prêmios \(3\)/ });
const tasks = (page: Page) => page.getByRole('button', { name: /Tarefas de Hoje/ });

async function walkthrough(page: Page, preview: boolean) {
  const shots: Record<string, Buffer> = {};
  if (!preview) await installReferenceApi(page);
  // Both apps normally pick a random unshown article. Choose the first for the comparison.
  await page.addInitScript(() => { Math.random = () => 0.01; });
  await page.clock.install({ time: testTime });
  await page.goto(preview ? previewUrl : 'http://127.0.0.1:5193/child');
  await expect(tasks(page)).toContainText('(4/10)');
  await expect(page.getByRole('heading', { name: 'Oi, Vitor!' })).toBeVisible();
  await expect(page.getByText('🐔', { exact: true })).toBeVisible();
  const taskButton = page.getByRole('button', { name: /Hora de brincar/ });
  expect((await tasks(page).boundingBox())?.x).toBe(16);
  const navTop = preview ? (await nav(page).boundingBox())!.y : 844;
  shots.today = await capture(page);
  await taskButton.click();
  const dialog = page.getByRole('dialog', { name: 'Completar tarefa?' });
  await expect(dialog.getByText('+4 estrelas')).toBeVisible();
  const shield = dialog.getByRole('img', { name: 'Atlético Mineiro' });
  expect((await shield.boundingBox())?.width).toBe(64);
  expect(await shield.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  expect((await dialog.boundingBox())?.width).toBe(320);
  shots.confirm = await capture(page);
  await dialog.getByRole('button', { name: 'Não', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await taskButton.click();
  // Freeze JS time just before the tap. CSS animations continue to be measured by Chromium.
  await page.clock.pauseAt(new Date(testTime.getTime() + 30_000));
  await dialog.getByRole('button', { name: /Fiz sim/ }).click({ force: true });
  const overlay = page.getByText('Arrasou!', { exact: true }).locator('../..');
  await expect(overlay).toBeVisible();
  const stars = overlay.getByText('⭐', { exact: true });
  const motion = await stars.evaluateAll(nodes => nodes.map(e => {
    const s = getComputedStyle(e);
    return { name: s.animationName, seconds: parseFloat(s.animationDuration), delay: parseFloat(s.animationDelay) };
  }).filter(a => a.name === 'bounce'));
  expect(motion).toHaveLength(8);
  expect(motion.map(s => s.delay)).toEqual([0, .1, .2, .3, .4, .5, .6, .7]);
  expect(motion.map(s => s.seconds)).toEqual([.6, .8, 1, .6, .8, 1, .6, .8]);
  expect((await overlay.getByText('✅', { exact: true }).locator('..').boundingBox())?.width).toBe(96);
  await expect(overlay.getByText('+4', { exact: true })).toBeVisible();
  shots.celebration = await capture(page);
  await page.clock.runFor(1499);
  await expect(overlay).toHaveClass(/opacity-100/);
  await page.clock.runFor(1);
  await expect(overlay).toHaveClass(/opacity-0/);
  await expect(overlay).toHaveCSS('transition-duration', '0.3s');
  await page.clock.runFor(300);
  if (!preview) await page.getByRole('button', { name: 'Agora não' }).click({ force: true });
  await expect(page.getByText('Notícias do Galo', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(article.title, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(article.source, { exact: true }).first()).toBeVisible();
  const close = page.getByRole('button', { name: 'Fechar', exact: true });
  const news = close.locator('../../../..');
  expect((await news.getByRole('img', { name: 'Atlético Mineiro' }).boundingBox())?.width).toBe(80);
  if (preview) {
    const publication = news.locator('time');
    await expect(publication).toHaveText('04/12/2026');
    await expect(publication).toHaveAttribute('datetime', article.publishedAt);
    await page.context().route(article.url, route => route.fulfill({ body: 'Publisher route verified.' }));
    const opened = page.context().waitForEvent('page');
    await news.getByRole('button', { name: /Ler artigo completo/ }).click({ force: true });
    const story = await opened;
    await expect(story).toHaveURL(article.url);
    await story.close();
    await expect(page.getByText(/Canguru|🦘/)).toHaveCount(0);
  }
  shots.news = await capture(page);
  await close.click({ force: true });
  await expect(close).toHaveCount(0);
  await expect(taskButton).toBeDisabled();
  await expect(tasks(page)).toContainText('(5/10)');
  await tasks(page).click({ force: true });
  await expect(taskButton).toHaveCount(0);
  await rewards(page).click({ force: true });
  await expect(page.getByText('30 min de videogame', { exact: true })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  shots.rewards = await capture(page);
  await page.getByRole('button', {name: 'Resgatar', exact: true}).first().click({ force: true });
  await expect(page.getByText('⏳ Pedido!', { exact: true })).toBeVisible();
  return { shots, navTop };
}

test('child, confirmation, celebration, article and rewards match the web original above the Android navigation', async ({ context }, report) => {
  const reference = await context.newPage();
  const expected = await walkthrough(reference, false);
  const preview = await context.newPage();
  const actual = await walkthrough(preview, true);
  const reader = await context.newPage();
  for (const state of Object.keys(expected.shots)) {
    const different = await compareScreens(expected.shots[state], actual.shots[state], state, reader, report, actual.navTop);
    // The archive card adds an absolute publication date. Its original relative-date label is smaller.
    expect.soft(different, `${state}: changed pixel fraction`).toBeLessThan(state === 'news' ? .005 : .001);
  }
});

test('Canguru remains absent during the original contest countdown', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-03-10T15:00:00-03:00'));
  await page.goto(`${previewUrl}/#/child/canguru`);
  await expect(page.getByRole('heading', { name: 'Oi, Vitor!' })).toBeVisible();
  await expect(page.getByText(/Canguru|🦘/)).toHaveCount(0);
});
