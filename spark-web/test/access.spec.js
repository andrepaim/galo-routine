import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../../firebase/package.json', import.meta.url));
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const project = 'demo-galo-spark';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';

async function chooseAccount(page, email) {
  const opening = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Entrar com Google' }).click();
  const popup = await opening;
  // The emulator renders the account button before its inline script binds the click handler.
  await popup.waitForLoadState('domcontentloaded');
  await popup.locator('#add-account-button').click();
  await popup.locator('#email-input').fill(email);
  await popup.locator('#sign-in').click();
}

test('a signed-in family opens Hoje, revocation and account switches clear it', async ({ page, context }, testInfo) => {
  const admin = initializeApp({ projectId: project });
  const email = 'family-' + randomUUID() + '@example.invalid';
  const child = 'Galo Mirim';
  try {
    // The emulator popup's optional styles and fonts can block its inline auth script while loading.
    await context.route('https://unpkg.com/material-components-web@10/dist/**', (route) => route.abort());
    await context.route('https://fonts.googleapis.com/**', (route) => route.abort());
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Entrar com Google' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: testInfo.outputPath('entrada.png') });
    await chooseAccount(page, email);
    await expect(page.getByRole('heading', { name: 'Conta sem acesso' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(child);
    const { uid } = await getAuth(admin).getUserByEmail(email);
    execFileSync(process.execPath, [
      fileURLToPath(new URL('../../firebase/enroll-demo.mjs', import.meta.url)),
      '--project', project, '--uid', uid
    ]);
    await expect(page.getByText('Arrumar a mochila')).toBeVisible();
    await expect(page.getByText('Saldo de estrelas')).toBeVisible();
    await expect(page.getByText('Concluída')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Olá, ' + child + '!')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('hoje.png') });
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await context.setOffline(true);
    await expect(page.getByRole('heading', { name: 'Sem conexão' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(child);
    await context.setOffline(false);
    await expect(page.getByText('Arrumar a mochila')).toBeVisible();

    const membership = getFirestore(admin).doc('memberships/' + uid);
    await membership.update({ active: false });
    await expect(page.getByRole('heading', { name: 'Conta sem acesso' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(child);
    await page.screenshot({ path: testInfo.outputPath('sem-acesso.png') });
    await membership.update({ active: true });
    await expect(page.getByText('Arrumar a mochila')).toBeVisible();
    const secondTab = await context.newPage();
    await secondTab.goto('/');
    await expect(secondTab.getByText('Arrumar a mochila')).toBeVisible();
    const visibleImmediately = await page.evaluate(() => {
      document.querySelector('#logout').click();
      return document.body.textContent.includes('Arrumar a mochila');
    });
    expect(visibleImmediately).toBe(false);
    await expect(secondTab.getByRole('button', { name: 'Entrar com Google' })).toBeVisible();
    await expect(secondTab.locator('body')).not.toContainText(child);
    await secondTab.close();
    await chooseAccount(page, 'visitor-' + randomUUID() + '@example.invalid');
    await expect(page.getByRole('heading', { name: 'Conta sem acesso' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(child);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Conta sem acesso' })).toBeVisible();
    await expect(page.getByText('Arrumar a mochila')).toHaveCount(0);
  } finally {
    await deleteApp(admin);
  }
});
