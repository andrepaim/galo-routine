import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { currentDay } from '../src/family.js';
import { routineWeekday } from '../../firebase/routine-schedule.mjs';

const require = createRequire(new URL('../../firebase/package.json', import.meta.url));
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const project = 'demo-galo-spark';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';

// The celebration's word follows the tasks finished today; the last task of the day is "Dia completo!".
const cheers = ['Arrasou!', 'Golaço!', 'Que jogada!', 'É Galo!'];
const celebrationOf = page => page.getByRole('status').filter({ hasText: /Arrasou!|Golaço!|Que jogada!|É Galo!|Dia completo!/ });

async function openAccount(page) {
  await page.getByRole('button', { name: 'Conta e opções' }).click();
  const sheet = page.getByRole('dialog', { name: 'Conta e opções' });
  await expect(sheet).toBeVisible();
  return sheet;
}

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

async function inviteFamily(db) {
  const ownerUid = randomUUID();
  const family = db.collection('families').doc(randomUUID());
  const inviter = 'responsavel@example.invalid';
  await Promise.all([
    family.set({ ownerUid, kind: 'spark-demo-v1' }),
    family.collection('views').doc('today').set({ childName: 'Pessoa convidada', starBalance: 5, tasks: [] }),
    family.collection('reviewers').doc(ownerUid).set({ active: true }),
    db.doc(`memberships/${ownerUid}`).set({ familyId: family.id, active: true }),
  ]);
  return {
    family,
    inviter,
    async send(address, parent, createdAt = new Date()) {
      const invite = db.doc(`familyInvites/${address}`);
      await invite.set({ familyId: family.id, ownerUid, inviter, parent, createdAt, id: randomUUID() });
      return invite;
    },
  };
}

async function openInviteBrowser(page, context) {
  await context.route('https://unpkg.com/material-components-web@10/dist/**', route => route.abort());
  await context.route('https://fonts.googleapis.com/**', route => route.abort());
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Entrar com Google' })).toBeVisible();
}

for (const parent of [false, true]) {
  test(`the invited browser account can join as ${parent ? 'a parent' : 'a child'}`, async ({ page, context }) => {
    const admin = initializeApp({ projectId: project });
    try {
      const db = getFirestore(admin);
      const { family, inviter, send } = await inviteFamily(db);
      const address = `guest-${randomUUID()}@example.invalid`;
      const invite = await send(address, parent);
      await openInviteBrowser(page, context);
      await chooseAccount(page, address);

      await expect(page.getByText(inviter, { exact: false })).toBeVisible();
      const accept = page.getByRole('button', { name: 'Aceitar convite' });
      await expect(accept).toBeVisible();
      await expect(page.getByText('Oi, Pessoa!')).toHaveCount(0);
      await accept.click();
      await expect(page.getByRole('heading', { name: 'Oi, Pessoa!' })).toBeVisible();

      const { uid } = await getAuth(admin).getUserByEmail(address);
      expect((await db.doc(`memberships/${uid}`).get()).data()).toEqual({ active: true, familyId: family.id });
      expect((await family.collection('memberDirectory').doc(uid).get()).data()).toEqual({ email: address });
      const reviewer = await family.collection('reviewers').doc(uid).get();
      expect(reviewer.data()).toEqual(parent ? { active: true } : undefined);
      expect((await invite.get()).exists).toBe(false);
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Oi, Pessoa!' })).toBeVisible();
      await expect(accept).toHaveCount(0);
    } finally {
      await deleteApp(admin);
    }
  });
}

test('a different account cannot see the invitation and declining grants no access', async ({ page, context }) => {
  const admin = initializeApp({ projectId: project });
  try {
    const db = getFirestore(admin);
    const { family, inviter, send } = await inviteFamily(db);
    const address = `decline-${randomUUID()}@example.invalid`;
    const otherAddress = `other-${randomUUID()}@example.invalid`;
    const accept = page.getByRole('button', { name: 'Aceitar convite' });
    const switchAccount = page.getByRole('button', { name: 'Usar outra conta' });
    const denied = page.getByRole('heading', { name: 'Conta sem acesso' });
    await openInviteBrowser(page, context);
    const invite = await send(address, true, new Date(0));
    await chooseAccount(page, address);
    await expect(denied).toBeVisible();
    await expect(accept).toHaveCount(0);

    await send(address, true);
    await expect(accept).toBeVisible();
    await invite.delete();
    await expect(denied).toBeVisible();
    await expect(accept).toHaveCount(0);
    await send(address, true);
    await expect(accept).toBeVisible();
    await switchAccount.click();
    await expect(page.getByRole('button', { name: 'Entrar com Google' })).toBeVisible();
    await chooseAccount(page, otherAddress);
    await expect(denied).toBeVisible();
    await expect(accept).toHaveCount(0);
    await expect(page.getByText(inviter, { exact: false })).toHaveCount(0);
    expect((await invite.get()).exists).toBe(true);

    await switchAccount.click();
    await expect(page.getByRole('button', { name: 'Entrar com Google' })).toBeVisible();
    await chooseAccount(page, address);
    await expect(accept).toBeVisible();
    await page.getByRole('button', { name: 'Recusar', exact: true }).click();
    await expect(denied).toBeVisible();
    await expect(accept).toHaveCount(0);
    const { uid } = await getAuth(admin).getUserByEmail(address);
    expect((await invite.get()).exists).toBe(false);
    expect((await db.doc(`memberships/${uid}`).get()).exists).toBe(false);
    expect((await family.collection('reviewers').doc(uid).get()).exists).toBe(false);
  } finally {
    await deleteApp(admin);
  }
});

test('the official routine writes real requests and clears its screens on access loss', async ({ page, context }, testInfo) => {
  const admin = initializeApp({ projectId: project });
  const email = 'family-' + randomUUID() + '@example.invalid';
  const greeting = 'Oi, Galo!';
  try {
    // The emulator popup's optional styles and fonts can block its inline auth script while loading.
    await context.route('https://unpkg.com/material-components-web@10/dist/**', (route) => route.abort());
    await context.route('https://fonts.googleapis.com/**', (route) => route.abort());
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Entrar com Google' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('entrada.png') });
    await chooseAccount(page, email);
    await expect(page.getByRole('heading', { name: 'Conta sem acesso' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(greeting);
    const { uid } = await getAuth(admin).getUserByEmail(email);
    execFileSync(process.execPath, [
      fileURLToPath(new URL('../../firebase/enroll-demo.mjs', import.meta.url)),
      '--project', project, '--uid', uid
    ]);
    await expect(page.getByText('Arrumar a mochila')).toBeVisible();
    await expect(page.getByLabel(/Saldo de estrelas/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Concluída/ })).toBeDisabled();
    const db = getFirestore(admin);
    const member = db.doc('memberships/' + uid);
    const family = db.collection('families').doc((await member.get()).data().familyId);
    const day = currentDay();
    const routine = (await family.collection('views').doc('today').get()).data();
    const task = routine.tasks.find(item => item.status === 'pending');
    const actor = page.getByRole('button', { name: new RegExp(task.name) });

    execFileSync(process.execPath, [
      fileURLToPath(new URL('../../firebase/publish-task-day.mjs', import.meta.url)),
      '--project', project, '--uid', uid, '--date', day
    ]);
    const reward = { id: 'filme', name: 'Escolher o filme em família', starCost: 2 };
    await Promise.all([
      family.collection('views').doc('rewards').set({ items: [reward] }),
      family.collection('rewardOffers').doc(reward.id).set({ starCost: reward.starCost }),
      family.collection('views').doc('taskDetails').set({ items: [{ id: task.id, emoji: '🎒', startTime: '07:30' }] })
    ]);
    const feed = db.doc('clubFeed/current');
    if (!(await feed.get()).exists) {
      const timestamp = new Date().toISOString();
      await feed.set({ updatedAt: new Date(), items: [
        { id: 'club', title: 'Clube Atlético Mineiro', source: 'Atlético', summary: '',
          publishedAt: timestamp, url: 'https://atletico.com.br/' },
        { id: 'arena', title: 'Arena MRV', source: 'Arena MRV', summary: '',
          publishedAt: timestamp, url: 'https://www.arenamrv.com.br/' }
      ] });
    }
    const articles = (await feed.get()).data().items;
    await page.reload();
    await expect(page.getByRole('heading', { name: greeting })).toBeVisible();
    await expect(actor).toContainText('07:30');
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('hoje.png') });
    const navigation = page.getByRole('navigation', { name: 'Navegação principal' });
    const size = await navigation.boundingBox();
    expect(size.height).toBe(76);
    expect(await navigation.evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgb(12, 12, 13)');

    await expect(actor).toBeEnabled();
    await actor.click();
    const confirmation = page.getByRole('dialog', { name: 'Completar tarefa?' });
    await expect(confirmation).toBeVisible();
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('confirmacao.png') });
    await confirmation.getByRole('button', { name: 'Não', exact: true }).click();
    expect((await family.collection('taskDays').doc(day).collection('completions').doc(task.id).get()).exists).toBe(false);
    await actor.click();
    await confirmation.getByRole('button', { name: /Fiz sim!/ }).click();
    const finishedBefore = routine.tasks.filter(item => item.status === 'done' || item.status === 'submitted').length;
    const dayComplete = routine.tasks.every(item => item.id === task.id || item.status === 'done' || item.status === 'submitted');
    const celebration = celebrationOf(page);
    const cheer = celebration.getByText(dayComplete ? 'Dia completo!' : cheers[finishedBefore % cheers.length], { exact: true });
    await expect(cheer).toBeVisible();
    await expect(celebration).toContainText('+' + task.starValue);
    await expect(celebration).toContainText('Esperando o OK de um responsável');
    await expect(page.locator('[data-particle]')).toHaveCount(dayComplete ? 16 : Math.min(16, 8 + 2 * task.starValue));
    await expect(cheer).toHaveCSS('opacity', '1');
    await page.screenshot({ path: testInfo.outputPath('celebracao.png') });
    const submitted = (await family.collection('taskDays').doc(day).collection('completions').doc(task.id).get()).data();
    expect(submitted).toMatchObject({ status: 'pending', submittedBy: uid });
    const receipt = await family.collection('taskDays').doc(day).collection('tasks').doc(task.id)
      .collection('submissions').doc(submitted.submissionId).get();
    expect(receipt.data().submittedBy).toBe(uid);

    const summary = page.getByText('Notícias do Galo', { exact: true });
    const read = page.getByRole('button', { name: /Ler artigo completo/ });
    await expect(summary).toBeVisible();
    await expect(read).toBeVisible();
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('manchete.png') });
    await page.setViewportSize({ width: 568, height: 320 });
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    const newsDialog = page.getByRole('dialog', { name: 'Notícias do Galo' });
    expect((await newsDialog.boundingBox()).y).toBeGreaterThanOrEqual(0);
    await read.scrollIntoViewIfNeeded();
    await expect(read).toBeInViewport();
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
    await page.setViewportSize({ width: 360, height: 800 });
    const shownTitle = await newsDialog.getByRole('heading').textContent();
    const visibleHeadline = articles.find(item => item.title === shownTitle);
    expect(visibleHeadline).toBeDefined();
    const history = family.collection('newsHistory');
    const recordedArticles = async () => (await history.get()).docs.map(doc => doc.id).sort();
    await expect.poll(recordedArticles).toEqual([visibleHeadline.id]);
    await context.route(visibleHeadline.url, route => route.fulfill({ body: 'Fonte da notícia' }));
    const popupEvent = context.waitForEvent('page');
    await read.click();
    const brandPage = await popupEvent;
    await expect(brandPage).toHaveURL(new URL(visibleHeadline.url).href);
    await brandPage.close();
    await page.getByRole('button', { name: 'Fechar' }).click();
    await expect(actor).toBeEnabled();
    await expect(actor).toHaveAccessibleName(/Aguardando aprovação.*Retirar envio/);
    await expect(page.getByLabel('Saldo de estrelas: ' + routine.starBalance)).toBeVisible();

    await navigation.getByRole('link', { name: 'Meus prêmios' }).click();
    await expect(page.getByText(reward.name)).toBeVisible();
    await page.getByRole('button', { name: 'Resgatar' }).click();
    await expect(page.getByText('Pedido!', { exact: true })).toBeVisible();
    expect((await family.collection('rewardRequests').doc(reward.id).get()).data())
      .toMatchObject({ requestedBy: uid, status: 'pending' });
    await expect(page.getByLabel('Saldo de estrelas: ' + routine.starBalance)).toBeVisible();
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('premios.png') });

    await page.reload();
    await navigation.getByRole('link', { name: 'Notícias do Galo' }).click();
    await expect(read).toBeVisible();
    await expect(page.getByRole('link', { name: 'Notícias do Galo' })).toHaveAttribute('aria-current', 'page');
    const featured = page.getByRole('main').getByRole('article').getByRole('heading');
    if (articles.length > 1) {
      await expect(featured).not.toHaveText(visibleHeadline.title);
      const articleText = await featured.textContent();
      const featuredArticle = articles.find(item => item.title === articleText);
      expect(featuredArticle).toBeDefined();
      await expect.poll(recordedArticles).toEqual([visibleHeadline.id, featuredArticle.id].sort());
      await page.getByRole('region', { name: 'Mais notícias' }).getByRole('button').first().click();
      await expect(featured).not.toHaveText(articleText);
    } else {
      await expect(page.getByRole('article')).toContainText('Já lida');
    }
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('noticias.png') });
    await navigation.getByRole('link', { name: 'Hoje' }).click();
    const account = await openAccount(page);
    await account.getByRole('button', { name: 'Atualizar' }).click();
    await expect(account).toBeHidden();
    await expect(actor).toHaveAccessibleName(/Aguardando aprovação.*Retirar envio/);

    const dayDocument = family.collection('taskDays').doc(day);
    const completion = dayDocument.collection('completions').doc(task.id);
    await actor.click();
    const withdrawal = page.getByRole('dialog', { name: 'Retirar envio?' });
    await withdrawal.getByRole('button', { name: 'Manter envio' }).click();
    expect((await completion.get()).data().submissionId).toBe(submitted.submissionId);
    await actor.click();
    await withdrawal.getByRole('button', { name: 'Retirar envio' }).click();
    await expect(page.getByText('Envio retirado.')).toBeVisible();
    await expect(actor).not.toHaveAccessibleName(/Aguardando aprovação/);
    expect((await completion.get()).exists).toBe(false);
    expect((await receipt.ref.get()).data()).toEqual(receipt.data());
    expect((await family.collection('taskLedger').doc(`${day}_${task.id}`).get()).exists).toBe(false);
    await expect(page.getByLabel('Saldo de estrelas: ' + routine.starBalance)).toBeVisible();
    await actor.click();
    await confirmation.getByRole('button', { name: /Fiz sim!/ }).click();
    await expect(celebrationOf(page)).toBeVisible();
    expect((await completion.get()).data().submissionId).not.toBe(submitted.submissionId);
    await page.getByRole('dialog', { name: 'Notícias do Galo' }).getByRole('button', { name: 'Fechar' }).click();

    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await context.setOffline(true);
    await expect(page.getByRole('heading', { name: 'Sem conexão' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(greeting);
    await context.setOffline(false);
    await expect(page.getByText('Arrumar a mochila')).toBeVisible();

    const membership = getFirestore(admin).doc('memberships/' + uid);
    await membership.update({ active: false });
    await expect(page.getByRole('heading', { name: 'Conta sem acesso' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(greeting);
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('sem-acesso.png') });
    await membership.update({ active: true });
    await expect(page.getByText('Arrumar a mochila')).toBeVisible();
    const secondTab = await context.newPage();
    await secondTab.goto('/');
    await expect(secondTab.getByText('Arrumar a mochila')).toBeVisible();
    await openAccount(page);
    const visibleImmediately = await page.evaluate(() => {
      document.querySelector('#logout').click();
      return document.body.textContent.includes('Arrumar a mochila');
    });
    expect(visibleImmediately).toBe(false);
    await expect(secondTab.getByRole('button', { name: 'Entrar com Google' })).toBeVisible();
    await expect(secondTab.locator('body')).not.toContainText(greeting);
    await secondTab.close();
    await chooseAccount(page, 'visitor-' + randomUUID() + '@example.invalid');
    await expect(page.getByRole('heading', { name: 'Conta sem acesso' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(greeting);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Conta sem acesso' })).toBeVisible();
    await expect(page.getByText('Arrumar a mochila')).toHaveCount(0);
  } finally {
    await deleteApp(admin);
  }
});

test('a managed prize shows its saved cost and live approval and delivery status', async ({ page, context }) => {
  const admin = initializeApp({ projectId: project });
  const email = `prize-${randomUUID()}@example.invalid`;
  try {
    await context.route('https://unpkg.com/material-components-web@10/dist/**', route => route.abort());
    await context.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.goto('/');
    await chooseAccount(page, email);
    await expect(page.getByRole('heading', { name: 'Conta sem acesso' })).toBeVisible();

    const { uid } = await getAuth(admin).getUserByEmail(email);
    const db = getFirestore(admin);
    const family = db.collection('families').doc(randomUUID());
    const today = family.collection('views').doc('today');
    const catalog = family.collection('rewardCatalog').doc('game');
    const request = family.collection('rewardRequests').doc(catalog.id);
    const offer = { name: 'Escolher o jogo', emoji: '🎮', description: 'Para a família', starCost: 3 };
    await Promise.all([
      db.doc(`memberships/${uid}`).set({ active: true, familyId: family.id }),
      today.set({ childName: 'Galo', starBalance: 5, tasks: [] }),
      catalog.set({ ...offer, archived: false, revision: 1 }),
    ]);

    await page.getByRole('link', { name: 'Meus prêmios' }).click();
    await expect(page.getByText(offer.name)).toBeVisible();
    await page.getByRole('button', { name: 'Resgatar' }).click();
    await expect(page.getByText(/Aguardando aprovação/)).toBeVisible();
    const submitted = (await request.get()).data();
    expect(submitted).toMatchObject({ status: 'pending', requestedBy: uid, offer });
    await expect(page.getByLabel('Saldo de estrelas: 5')).toBeVisible();

    await catalog.update({ name: 'Outro jogo', starCost: 9, archived: true, revision: 2 });
    const approval = db.batch();
    approval.update(today, { starBalance: 2 });
    approval.update(request, { status: 'approved', reviewedBy: 'reviewer', reviewedAt: new Date() });
    await approval.commit();
    await expect(page.getByText('Aprovado', { exact: true })).toBeVisible();
    await expect(page.getByText('Aguardando entrega', { exact: true })).toBeVisible();
    await expect(page.getByText(offer.name)).toBeVisible();
    await expect(page.getByText(`${offer.starCost} estrelas`, { exact: true })).toBeVisible();
    await expect(page.getByLabel('Saldo de estrelas: 2')).toBeVisible();
    await request.update({ status: 'delivered', deliveredBy: 'reviewer', deliveredAt: new Date() });
    await expect(page.getByText(/Prêmio entregue/)).toBeVisible();
    await expect(page.getByLabel('Saldo de estrelas: 2')).toBeVisible();
  } finally {
    await deleteApp(admin);
  }
});

test('a refunded prize can be requested again and preserves the first receipt', async ({ page, context }) => {
  const admin = initializeApp({ projectId: project });
  const email = `repeat-${randomUUID()}@example.invalid`;
  try {
    await context.route('https://unpkg.com/material-components-web@10/dist/**', route => route.abort());
    await context.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.goto('/');
    await chooseAccount(page, email);
    await expect(page.getByRole('heading', { name: 'Conta sem acesso' })).toBeVisible();

    const { uid } = await getAuth(admin).getUserByEmail(email);
    const db = getFirestore(admin);
    const family = db.collection('families').doc(randomUUID());
    const today = family.collection('views').doc('today');
    const catalog = family.collection('rewardCatalog').doc('film');
    const request = family.collection('rewardRequests').doc(catalog.id);
    const offer = { name: 'Escolher um filme', emoji: '🎬', description: '', starCost: 3 };
    await Promise.all([
      db.doc(`memberships/${uid}`).set({ active: true, familyId: family.id }),
      today.set({ childName: 'Galo', starBalance: 5, tasks: [] }),
      catalog.set({ ...offer, archived: false, revision: 1, stock: 1 }),
    ]);

    await page.getByRole('link', { name: 'Meus prêmios' }).click();
    const redeem = page.getByRole('button', { name: 'Resgatar' });
    await expect(page.getByText('1 disponível')).toBeVisible();
    await redeem.click();
    await expect(page.getByText('Aguardando aprovação')).toBeVisible();
    await expect(redeem).toHaveCount(0);
    const first = (await request.get()).data();
    const reviewer = 'test-reviewer';
    await db.batch().update(request, { status: 'approved', reviewedBy: reviewer, reviewedAt: new Date() })
      .update(today, { starBalance: 2 }).update(catalog, { stock: 0, revision: 2 }).commit();
    await expect(page.getByText('Aguardando entrega')).toBeVisible();
    await expect(redeem).toHaveCount(0);

    await db.batch().update(request, { status: 'refunded', refundedBy: reviewer, refundedAt: new Date() })
      .update(today, { starBalance: 5 }).update(catalog, { stock: 1, revision: 3, starCost: 4 }).commit();
    const refunded = (await request.get()).data();
    await expect(page.getByText('Pedido estornado')).toBeVisible();
    await expect(page.getByText('4 estrelas', { exact: true })).toBeVisible();
    await redeem.click();
    await expect(page.getByText('Aguardando aprovação')).toBeVisible();
    const second = (await request.get()).data();
    expect(second).toMatchObject({ status: 'pending', requestedBy: uid, offer: { ...offer, starCost: 4 } });
    expect(second.requestId).not.toBe(first.requestId);
    const history = family.collection('rewardRequestHistory');
    expect((await history.doc(first.requestId).get()).data()).toEqual({ ...refunded, rewardId: catalog.id });
    expect((await history.get()).size).toBe(1);
  } finally {
    await deleteApp(admin);
  }
});

test('a recurring task can be submitted without publishing a day and preserves the confirmed details', async ({ page, context }) => {
  const admin = initializeApp({ projectId: project });
  const email = `scheduled-${randomUUID()}@example.invalid`;
  try {
    await context.route('https://unpkg.com/material-components-web@10/dist/**', route => route.abort());
    await context.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.goto('/');
    await chooseAccount(page, email);
    await expect(page.getByRole('heading', { name: 'Conta sem acesso' })).toBeVisible();

    const { uid } = await getAuth(admin).getUserByEmail(email);
    const db = getFirestore(admin);
    const family = db.collection('families').doc(randomUUID());
    const date = currentDay();
    const day = family.collection('taskDays').doc(date);
    const taskId = 'stretch';
    const template = family.collection('routineTasks').doc(taskId);
    const completion = day.collection('completions').doc(taskId);
    const snapshot = day.collection('scheduledSnapshots').doc(taskId);
    const original = { name: 'Alongar', emoji: '⭐', startTime: '16:00', starValue: 4, revision: 1 };
    const replacement = { ...original, name: 'Alongar e caminhar', starValue: 6, revision: 2 };
    await Promise.all([
      db.doc(`memberships/${uid}`).set({ active: true, familyId: family.id }),
      family.collection('views').doc('today').set({ childName: 'Galo', starBalance: 0, tasks: [] }),
      template.set({ ...original, weekdays: [routineWeekday(date)], archived: false }),
    ]);

    const actor = page.getByRole('button', { name: /Alongar/ });
    const dialog = page.getByRole('dialog', { name: 'Completar tarefa?' });
    await expect(actor).toContainText('16:00');
    await actor.click();
    await expect(dialog).toContainText(original.name);
    await template.update(replacement);
    await dialog.getByRole('button', { name: /Fiz sim!/ }).click();
    await expect(page.getByRole('alert')).toContainText('Esta tarefa mudou. Confira os dados e tente novamente.');
    expect((await completion.get()).exists).toBe(false);
    expect((await snapshot.get()).exists).toBe(false);

    await expect(actor).toContainText(replacement.name);
    await actor.click();
    await expect(dialog).toContainText(replacement.name);
    await dialog.getByRole('button', { name: /Fiz sim!/ }).click();
    // The only task of the day: the last one finished.
    await expect(celebrationOf(page).getByText('Dia completo!', { exact: true })).toBeVisible();
    await expect(celebrationOf(page)).toContainText('+6');
    expect((await snapshot.get()).data()).toEqual(replacement);
    expect((await completion.get()).data()).toMatchObject({ submittedBy: uid, status: 'pending' });
    expect((await day.get()).exists).toBe(false);

    await template.update({ archived: true, name: 'Editada depois', revision: 3 });
    await page.reload();
    await expect(actor).toBeEnabled();
    await expect(actor).toHaveAccessibleName(/Alongar e caminhar.*Aguardando aprovação.*Retirar envio/);
    await expect(page.getByText('Editada depois')).toHaveCount(0);
  } finally {
    await deleteApp(admin);
  }
});

test('progress uses approved task dates and pages through credits, debits and refunds', async ({ page, context }, testInfo) => {
  const admin = initializeApp({ projectId: project });
  try {
    const db = getFirestore(admin);
    const { family, send } = await inviteFamily(db);
    const address = `progress-${randomUUID()}@example.invalid`;
    await send(address, false);
    const now = Date.now();
    const batch = db.batch();
    const offer = { name: 'Escolher o filme', emoji: '🎬', description: '', starCost: 3 };
    const requestId = randomUUID();
    const request = { status: 'refunded', requestId, offer, requestedBy: 'child', requestedAt: new Date(now - 4000),
      reviewedBy: 'reviewer', reviewedAt: new Date(now - 2000), refundedBy: 'reviewer', refundedAt: new Date(now - 1000) };
    batch.set(family.collection('rewardRequests').doc('film'), request);
    batch.set(family.collection('rewardLedger').doc(requestId), { requestId, rewardId: 'film', stars: 3,
      createdAt: request.reviewedAt, reviewedBy: 'reviewer' });
    batch.set(family.collection('rewardRefunds').doc(requestId), { requestId, rewardId: 'film', stars: 3,
      createdAt: request.refundedAt, refundedBy: 'reviewer' });
    for (let index = 0; index < 10; index++) {
      const dayId = currentDay(new Date(now - (index + 1) * 86400000));
      const taskId = 'book';
      const name = 'Ler o capítulo ' + (10 - index);
      batch.set(family.collection('taskDays').doc(dayId).collection('scheduledSnapshots').doc(taskId),
        { name, starValue: 2, revision: 1, startTime: '10:00', emoji: '📚' });
      batch.set(family.collection('taskLedger').doc(dayId + '_' + taskId), { taskId, dayId, submissionId: randomUUID(),
        stars: 2, reviewedBy: 'reviewer', createdAt: new Date(now - (index + 1) * 86400000) });
    }
    batch.update(family.collection('views').doc('today'), { starBalance: 20 });
    await batch.commit();
    await openInviteBrowser(page, context);
    await chooseAccount(page, address);
    await page.getByRole('button', { name: 'Aceitar convite' }).click();
    await page.getByLabel('Saldo de estrelas: 20').click();
    const sheet = page.getByRole('dialog', { name: 'Meu progresso' });
    await expect(sheet.getByText('10 dias', { exact: true })).toBeVisible();
    await expect(sheet.getByRole('list', { name: 'Calendário de aprovações' }).getByRole('listitem')).toHaveCount(7);
    await page.screenshot({ path: testInfo.outputPath('metas.png'), animations: 'disabled' });
    await sheet.getByRole('button', { name: 'Extrato' }).click();
    const entries = sheet.getByRole('list', { name: 'Movimentações' }).getByRole('listitem');
    await expect(entries).toHaveCount(10);
    await expect(entries.nth(0)).toContainText('Estorno');
    await expect(entries.nth(0)).toContainText('+3');
    await expect(entries.nth(1)).toContainText('Escolher o filme');
    await expect(entries.nth(1)).toContainText('-3');
    await expect(entries.nth(2)).toContainText('Ler o capítulo 10');
    await page.screenshot({ path: testInfo.outputPath('extrato.png'), animations: 'disabled' });
    await sheet.getByRole('button', { name: 'Antigos' }).click();
    await expect(entries).toHaveCount(2);
    await expect(entries.nth(0)).toContainText('Ler o capítulo 2');
    await expect(entries.nth(1)).toContainText('Ler o capítulo 1');
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
  } finally {
    await deleteApp(admin);
  }
});

test('parent browser reauthenticates before opening the dashboard, edits a routine and locks', async ({ page, context }) => {
  const admin = initializeApp({ projectId: project });
  try {
    const db = getFirestore(admin);
    const { family, send } = await inviteFamily(db);
    test.setTimeout(75000);
    const task = family.collection('taskDays').doc(currentDay());
    const submittedAt = new Date();
    const submissionId = randomUUID();
    await task.collection('scheduledSnapshots').doc('sample').set({
      name: 'Escovar o cabelo', starValue: 2, emoji: '⭐', startTime: '', revision: 1,
    });
    await task.collection('completions').doc('sample').set({ submittedAt, submissionId, submittedBy: 'child', status: 'pending' });
    const offer = { name: 'Cinema', starCost: 3, description: 'Uma sessão', emoji: '🎟️' };
    const reward = family.collection('rewardCatalog').doc('movie');
    await reward.set({ ...offer, revision: 1, archived: false, stock: 1 });
    const request = family.collection('rewardRequests').doc('movie');
    await request.set({ offer, requestId: randomUUID(), requestedBy: 'child', requestedAt: new Date(), status: 'pending' });
    // A prize published before the managed catalog has no catalog document.
    const published = { id: 'parque', name: 'Ir ao parque', starCost: 5 };
    await Promise.all([
      family.collection('views').doc('rewards').set({ items: [published] }),
      family.collection('rewardOffers').doc(published.id).set({ starCost: published.starCost }),
    ]);
    const address = 'review-' + randomUUID() + '@example.invalid';
    await send(address, true);
    await openInviteBrowser(page, context);
    await chooseAccount(page, address);
    await page.getByRole('button', { name: 'Aceitar convite' }).click();
    await expect(page.getByRole('heading', { name: 'Oi, Pessoa!' })).toBeVisible();
    const sheet = await openAccount(page);
    const opening = page.waitForEvent('popup');
    await sheet.getByText('Área dos pais').click();
    const popup = await opening;
    await popup.getByText(address, { exact: false }).first().click();
    await expect(page.getByText('Painel dos Pais')).toBeVisible();
    await page.getByRole('button', { name: 'Aprovar Escovar o cabelo' }).click();
    await expect(page.getByText('Tarefa aprovada.')).toBeVisible();
    const balance = async () => (await family.collection('views').doc('today').get()).get('starBalance');
    expect(await balance()).toBe(7);
    await page.getByText('Gerenciar prêmios').click();
    await page.getByRole('button', { name: 'Aprovar Cinema' }).click();
    await expect(page.getByText('Estornar pedido')).toBeVisible();
    expect(await balance()).toBe(4);
    expect((await reward.get()).get('stock')).toBe(0);
    await page.getByText('Estornar pedido').click();
    await page.getByText('Confirmar estorno').click();
    await expect(page.getByText('Estorno registrado.')).toBeVisible();
    expect(await balance()).toBe(7);
    expect((await reward.get()).get('stock')).toBe(1);
    await page.getByRole('button', { name: 'Catálogo' }).click();
    await page.getByRole('button', { name: 'Editar Ir ao parque' }).click();
    await page.getByRole('button', { name: 'Arquivar prêmio' }).click();
    await page.locator('#reward-confirm-archive').click();
    await expect(page.getByText('Prêmio arquivado.')).toBeVisible();
    expect((await family.collection('rewardCatalog').doc(published.id).get()).data()).toEqual({
      name: published.name, emoji: '🎁', description: '', starCost: published.starCost, archived: true, revision: 1,
    });
    await page.locator('#reward-back').click();
    await page.getByText('Gerenciar tarefas').click();
    await page.getByText('Arrumar a cama').click();
    await page.getByText('Criar tarefa').click();
    await expect(page.getByText('Tarefas ativas (1)')).toBeVisible();
    const tasks = await family.collection('routineTasks').get();
    expect(tasks.docs[0].data().name).toBe('Arrumar a cama');
    await page.getByText('Voltar para o filho').click();
    await expect(page.getByRole('heading', { name: 'Oi, Pessoa!' })).toBeVisible();
    await expect(page.getByText('Gerenciar tarefas')).toHaveCount(0);
  } finally {
    await deleteApp(admin);
  }
});

test('web owner sets the player, removes a member and loses access to the panel after revocation', async ({ page, context }) => {
  const admin = initializeApp({ projectId: project });
  try {
    const db = getFirestore(admin);
    const address = 'owner-' + randomUUID() + '@example.invalid';
    await openInviteBrowser(page, context);
    await chooseAccount(page, address);
    await expect(page.getByRole('heading', { name: 'Conta sem acesso' })).toBeVisible();
    const { uid } = await getAuth(admin).getUserByEmail(address);
    const household = db.collection('families').doc(randomUUID());
    const role = household.collection('reviewers').doc(uid);
    const child = db.collection('memberships').doc(randomUUID());
    const membership = { active: true, familyId: household.id };
    await db.batch().set(household, { ownerUid: uid, kind: 'spark-family-v1' })
      .set(db.doc('memberships/' + uid), membership).set(role, { active: true }).set(child, membership)
      .set(household.collection('views').doc('today'), { childName: 'Jogador', tasks: [], starBalance: 0 }).commit();
    await expect(page.getByText('Oi, Jogador!')).toBeVisible();
    const sheet = await openAccount(page);
    const opening = page.waitForEvent('popup');
    await sheet.getByText('Área dos pais').click();
    const popup = await opening;
    await popup.getByText(address, { exact: false }).first().click();
    await page.getByText('Perfil e família').click();
    await page.getByLabel('Apelido (opcional)').fill('Craque');
    await page.getByRole('button', { name: 'Salvar perfil' }).click();
    await expect(page.getByText('Perfil salvo.')).toBeVisible();
    await page.getByText('Remover acesso').click();
    await page.getByText('Confirmar remoção').click();
    await expect(page.getByText('Acesso removido.')).toBeVisible();
    expect((await child.get()).get('active')).toBe(false);
    await role.update({ active: false });
    await expect(page.getByText('Painel dos Pais')).toHaveCount(0);
    await expect(page.getByText('Oi, Craque!')).toBeVisible();
    await expect((await openAccount(page)).getByText('Área dos pais')).toHaveCount(0);
  } finally {
    await deleteApp(admin);
  }
});

test('a phone browser that hides the tab behind the Google popup still opens the panel', async ({ page, context }) => {
  const admin = initializeApp({ projectId: project });
  try {
    const db = getFirestore(admin);
    const address = 'phone-' + randomUUID() + '@example.invalid';
    await openInviteBrowser(page, context);
    await chooseAccount(page, address);
    await expect(page.getByRole('heading', { name: 'Conta sem acesso' })).toBeVisible();
    const { uid } = await getAuth(admin).getUserByEmail(address);
    const household = db.collection('families').doc(randomUUID());
    const membership = { active: true, familyId: household.id };
    await db.batch().set(household, { ownerUid: uid, kind: 'spark-family-v1' })
      .set(db.doc('memberships/' + uid), membership).set(household.collection('reviewers').doc(uid), { active: true })
      .set(household.collection('views').doc('today'), { childName: 'Jogador', tasks: [], starBalance: 0 }).commit();
    await expect(page.getByText('Oi, Jogador!')).toBeVisible();
    // Mobile browsers open the popup as a separate tab, so this tab is hidden until the popup closes.
    const visibility = hidden => page.evaluate(value => {
      window.__hidden = value;
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    await page.evaluate(() => {
      Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => window.__hidden === true });
      Object.defineProperty(Document.prototype, 'visibilityState', {
        configurable: true, get: () => window.__hidden === true ? 'hidden' : 'visible',
      });
    });
    const sheet = await openAccount(page);
    const opening = page.waitForEvent('popup');
    await sheet.getByText('Área dos pais').click();
    const popup = await opening;
    await visibility(true);
    const closed = popup.waitForEvent('close');
    await popup.getByText(address, { exact: false }).first().click();
    await closed;
    await page.waitForTimeout(500);
    await visibility(false);
    await expect(page.getByText('Painel dos Pais')).toBeVisible();
    // Hiding the tab after the grant still locks the panel.
    await visibility(true);
    await visibility(false);
    await expect(page.getByText('Painel dos Pais')).toHaveCount(0);
  } finally {
    await deleteApp(admin);
  }
});

// Pause just the Firestore stream. The browser and Google popup stay online.
async function setFirestoreNetwork(page, online, afterPopup = false) {
  await page.evaluate(async ({ enabled, afterPopup }) => {
    const url = performance.getEntriesByType('resource').find(r => r.name.includes('/firebase_firestore.js')).name;
    const { disableNetwork, enableNetwork, getFirestore } = await import(url);
    const db = getFirestore();
    if (!afterPopup) return (enabled ? enableNetwork : disableNetwork)(db);
    // A new Google credential can restart the watch after the popup has already succeeded.
    window.streamPaused = new Promise(resolve => {
      const observer = new MutationObserver(() => {
        if (!/Verificando acesso dos pais|Painel dos Pais/.test(document.body.innerText)) return;
        observer.disconnect();
        resolve(disableNetwork(db));
      });
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    });
  }, { enabled: online, afterPopup });
}

for (const { revoked, afterPopup } of [{}, { revoked: true }, { afterPopup: true }]) {
  test(`Firestore reconnect ${afterPopup ? 'after' : 'during'} Google reauthentication with ${revoked ? 'revoked' : 'active'} access`, async ({ page, context }) => {
    const admin = initializeApp({ projectId: project });
    try {
      const db = getFirestore(admin);
      const address = 'returning-' + randomUUID() + '@example.invalid';
      const { send, family } = await inviteFamily(db);
      await send(address, true);
      await openInviteBrowser(page, context);
      await chooseAccount(page, address);
      await page.getByRole('button', { name: 'Aceitar convite' }).click();
      const child = page.getByRole('heading', { name: 'Oi, Pessoa!' });
      await expect(child).toBeVisible();
      await page.reload();
      await expect(child).toBeVisible();
      const sheet = await openAccount(page);
      const opening = page.waitForEvent('popup');
      await sheet.getByText('Área dos pais').click();
      const popup = await opening;
      await popup.waitForLoadState('domcontentloaded');
      await setFirestoreNetwork(page, false, afterPopup);
      const closed = popup.waitForEvent('close');
      await popup.getByText(address, { exact: false }).first().click();
      await closed;
      if (afterPopup) await page.evaluate(() => window.streamPaused);
      const checking = page.getByText('Verificando acesso dos pais…');
      await expect(checking).toBeVisible();
      const panel = page.getByText('Painel dos Pais');
      await expect(panel).toHaveCount(0);
      if (revoked) {
        const { uid } = await getAuth(admin).getUserByEmail(address);
        await family.collection('reviewers').doc(uid).update({ active: false });
      }
      await setFirestoreNetwork(page, true);
      await expect(checking).toHaveCount(0);
      if (revoked) {
        await expect(child).toBeVisible();
        await expect(panel).toHaveCount(0);
        await expect((await openAccount(page)).getByText('Área dos pais')).toHaveCount(0);
      } else {
        await expect(panel).toBeVisible();
        await expect(page.getByText('Gerenciar tarefas')).toBeVisible();
        // A later interruption must lock an already open panel, even after recovery.
        await setFirestoreNetwork(page, false);
        await expect(child).toBeVisible();
        await setFirestoreNetwork(page, true);
        await expect((await openAccount(page)).getByText('Área dos pais')).toBeEnabled();
        await expect(panel).toHaveCount(0);
      }
    } finally {
      await deleteApp(admin);
    }
  });
}
