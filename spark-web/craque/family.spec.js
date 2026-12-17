import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';

const origin = 'https://appassets.androidplatform.net/craque/';
const bundle = resolve(process.env.CRAQUE_BUNDLE || '../frontend/dist-craque');
const pin = '246810';
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' });
const click = (page, name) => button(page, name).click();
const issues = new WeakMap();

test.beforeEach(async ({ page }) => {
  const errors = [];
  issues.set(page, errors);
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = route.request().url();
    const asset = url.slice(origin.length);
    const news = /^news\/(atletico|cruzeiro|corinthians|palmeiras|flamengo)\.json$/.exec(asset);
    if (url.startsWith(origin) && news) return route.fulfill({ json: headlines(news[1]) });
    if (url.startsWith(origin) && /^schedules\/(atletico|cruzeiro|corinthians|palmeiras|flamengo)\.json$/.test(asset)) {
      return route.fulfill({ json: [] });
    }
    if (!url.startsWith(origin) || !/^(index\.html|assets\/[\w.-]+)$/.test(asset)) {
      errors.push(url);
      return route.abort();
    }
    return route.fulfill({ path: resolve(bundle, asset) });
  });
  await page.goto(origin + 'index.html');
});

test.afterEach(({ page }) => expect(issues.get(page)).toEqual([]));

async function shot(page, name) {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (process.env.CRAQUE_SHOTS) {
    await page.screenshot({ path: resolve(process.env.CRAQUE_SHOTS, name + '.png'), animations: 'disabled', fullPage: name === 'edit-team' });
  }
}

async function start(page, team = 'Atlético Mineiro') {
  await click(page, /Começar com/);
  await page.getByLabel('Apelido do craque').fill('Duda');
  await click(page, team);
  await page.getByLabel('Criar PIN').fill(pin);
  await page.getByLabel('Repetir PIN').fill(pin);
  await click(page, 'Criar rotina');
  await expect(page.getByText('Oi, Duda!')).toBeVisible();
}

async function parent(page, code = pin) {
  await click(page, 'Área dos pais');
  await page.getByLabel('PIN dos pais').fill(code);
  await click(page, 'Entrar');
  await expect(button(page, 'Gerenciar tarefas')).toBeVisible();
}

test('new family, task, adult approval, balance, reward and delivery survive restart', async ({ page }) => {
  await shot(page, 'welcome');
  await start(page);
  await shot(page, 'today');
  await click(page, /Escovar os dentes/);
  await click(page, 'Fiz sim!');
  await expect(page.getByText('Golaço!')).toBeVisible();
  await click(page, 'Continuar');
  await expect(button(page, /saldo de 0/)).toBeVisible();
  await page.reload();
  await expect(page.getByText('Aguardando aprovação')).toBeVisible();
  await parent(page);
  await shot(page, 'parents');
  await click(page, 'Aprovar Escovar os dentes');
  await click(page, 'Voltar para o filho');
  await click(page, /saldo de 2/);
  await click(page, 'Extrato');
  await expect(page.getByText(/Tarefa aprovada/)).toBeVisible();
  await page.keyboard.press('Escape');
  await click(page, 'Prêmios');
  await shot(page, 'prizes');
  await click(page, 'Resgatar');
  await expect(page.getByText('Pedido!')).toBeVisible();
  await parent(page);
  await click(page, /Gerenciar prêmios/);
  await click(page, 'Aprovar Escolher a brincadeira');
  await click(page, 'Marcar Escolher a brincadeira como entregue');
  await click(page, 'Voltar para o filho');
  await page.reload();
  await expect(button(page, /saldo de 0/)).toBeVisible();
  await click(page, 'Prêmios');
  await expect(page.getByText('Prêmio entregue')).toBeVisible();
});

test('family match, bulletin, one-off task and quiz on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await start(page);
  await shot(page, 'small');
  await parent(page);
  await click(page, 'Time e agenda');
  await page.getByLabel('Adversário').fill('Time visitante');
  const tomorrow = await page.evaluate(() => new Date(Date.now() + 86400000).toLocaleDateString('sv-SE'));
  await page.getByLabel('Data do jogo').fill(tomorrow);
  await page.getByLabel('Hora do jogo').fill('19:00');
  await click(page, 'Adicionar jogo');
  await page.getByLabel('Notícia da família').fill('Vamos ver o jogo juntos!');
  await shot(page, 'edit-team');
  await click(page, 'Salvar alterações');
  await click(page, 'Gerenciar tarefas');
  await page.getByText('Desafio do dia de jogo').click();
  await click(page, /Preparar a camisa/);
  await expect(page.locator('#routine-name')).toHaveValue('Separar a camisa do meu time');
  await click(page, 'Criar tarefa');
  await expect(page.getByText('Tarefa salva.')).toBeVisible();
  await click(page, 'Voltar para o filho');
  await click(page, 'Meu time');
  await expect(page.getByText('Atlético Mineiro')).toBeVisible();
  await expect(page.getByText('Vamos ver o jogo juntos!')).toBeVisible();
  await expect(page.getByText('Contra Time visitante')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, 'team');
  await page.locator('.ft-option').first().click();
  await click(page, 'Próxima pergunta');
  await expect(page.locator('.ft-option:enabled')).toHaveCount(3);
});

test('PIN, background lock, profile changes and explicit local erasure', async ({ page }) => {
  await start(page, 'Sem time');
  expect(await page.evaluate(() => localStorage.getItem('rotina-de-craque.family'))).not.toContain('"' + pin + '"');
  await click(page, 'Área dos pais');
  await page.getByLabel('PIN dos pais').fill('111111');
  await click(page, 'Entrar');
  await expect(page.getByRole('alert')).toContainText('PIN incorreto');
  await page.getByLabel('PIN dos pais').fill(pin);
  await click(page, 'Entrar');
  await click(page, 'Gerenciar tarefas');
  await expect(button(page, 'Nova tarefa')).toBeVisible();
  await page.evaluate(() => dispatchEvent(new Event('craque-lock')));
  await expect(button(page, 'Área dos pais')).toBeVisible();
  await parent(page);
  await click(page, 'Perfil e privacidade');
  await page.getByLabel('Novo PIN').fill('654321');
  await page.getByLabel('Repetir PIN').fill('654321');
  await click(page, 'Salvar perfil');
  await click(page, 'Voltar para o filho');
  await parent(page, '654321');
  await click(page, 'Perfil e privacidade');
  await click(page, 'Apagar dados deste aparelho');
  await click(page, 'Sim, apagar tudo');
  await page.reload();
  await expect(button(page, /Começar com/)).toBeVisible();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test('parent can edit repeatedly, reject and approve another attempt', async ({ page }) => {
  await start(page);
  await parent(page);
  await click(page, 'Gerenciar tarefas');
  await click(page, 'Nova tarefa');
  await page.locator('#routine-name').fill('Organizar os livros');
  await click(page, 'Criar tarefa');
  await click(page, /Organizar os livros/);
  await page.locator('#routine-name').fill('Guardar os livros');
  await click(page, 'Salvar');
  await expect(button(page, /Guardar os livros/)).toBeVisible();
  await click(page, 'Voltar para o filho');
  await click(page, /Guardar os livros/);
  await click(page, 'Fiz sim!');
  await click(page, 'Continuar');
  await parent(page);
  await click(page, 'Recusar Guardar os livros');
  await click(page, 'Voltar para o filho');
  await click(page, /Guardar os livros/);
  await click(page, 'Fiz sim!');
  await click(page, 'Continuar');
  await parent(page);
  await click(page, 'Aprovar Guardar os livros');
  await expect(page.getByText('Missão aprovada!')).toBeVisible();
});

test('PIN attempt limit survives restart and the Android Back event dismisses only the active sheet', async ({ page }) => {
  await start(page);
  await click(page, /Arrumar a cama/);
  expect(await page.evaluate(() => dispatchEvent(new Event('craque-back', { cancelable: true })))).toBe(false);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await click(page, 'Área dos pais');
  for (let i = 0; i < 5; i++) {
    await page.getByLabel('PIN dos pais').fill('000000');
    await click(page, 'Entrar');
    await expect(page.getByLabel('PIN dos pais')).toHaveValue('');
  }
  await expect(page.getByRole('alert')).toContainText('Aguarde');
  await page.reload();
  await click(page, 'Área dos pais');
  await page.getByLabel('PIN dos pais').fill(pin);
  await click(page, 'Entrar');
  await expect(page.getByRole('alert')).toContainText('Aguarde');
  await expect(button(page, 'Gerenciar tarefas')).toHaveCount(0);
});

test('an unreadable profile is preserved and cannot be replaced silently', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('rotina-de-craque.family', '{'));
  await page.reload();
  await expect(page.getByRole('heading')).toContainText('Não foi possível abrir o perfil');
  await expect(button(page, /Começar com/)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('rotina-de-craque.family'))).toBe('{');
});

test('a team previews immediately, applies to the whole app and survives reopening', async ({ page }) => {
  await click(page, /Começar com/);
  const body = page.locator('body');
  const black = 'rgb(12, 12, 13)';
  const charcoal = 'rgb(27, 27, 29)';
  const gold = 'rgb(255, 203, 72)';
  await click(page, 'Atlético Mineiro');
  await expect(body).toHaveCSS('background-color', black);
  await expect(page.locator('.rc-brand b')).toHaveCSS('color', gold);
  await page.keyboard.press('Escape');
  await expect(body).toHaveCSS('background-color', 'rgb(11, 21, 41)');

  await start(page);
  await page.reload();
  await expect(body).toHaveCSS('background-color', black);
  await expect(page.locator('.rc-score')).toHaveCSS('background-image', /rgb\(255, 255, 255\).*rgb\(229, 229, 229\)/);
  await expect(page.locator('.rc-score')).toHaveCSS('color', black);
  await expect(page.locator('.gs-task').first()).toHaveCSS('background-color', charcoal);
  await expect(page.locator('.rc-nav [aria-current]')).toHaveCSS('background-color', gold);
  await click(page, 'Meu time');
  await expect(page.locator('.ft-identity')).toHaveCSS('background-color', 'rgb(16, 16, 17)');
  await expect(page.locator('.ft-quiz')).toHaveCSS('background-color', charcoal);
  await parent(page);
  await click(page, 'Time e agenda');
  await click(page, 'Palmeiras');
  await expect(body).toHaveCSS('background-color', 'rgb(2, 24, 16)');
  await click(page, 'Cancelar');
  await expect(body).toHaveCSS('background-color', black);
  await click(page, 'Time e agenda');
  await click(page, 'Cruzeiro');
  await click(page, 'Salvar alterações');
  await expect(body).toHaveCSS('background-color', 'rgb(4, 14, 40)');
  await page.reload();
  await expect(page.locator('.rc-score')).toHaveCSS('background-image', /rgb\(16, 67, 189\)/);
});

for (const [team, id, color] of [
  ['Sem time', 'neutral', '84, 235, 188'],
  ['Cruzeiro', 'cruzeiro', '16, 67, 189'],
  ['Flamengo', 'flamengo', '173, 7, 30'],
  ['Corinthians', 'corinthians', '20, 20, 20'],
  ['Palmeiras', 'palmeiras', '0, 81, 54'],
]) {
  test('scoreboard palette for ' + team, async ({ page }) => {
    await start(page, team);
    const background = await page.locator('.rc-score').evaluate(el => getComputedStyle(el).backgroundImage);
    expect(background).toContain('rgb(' + color + ')');
    await shot(page, id);
  });
}

function fixture(team, startDate, startHour, opponent = 'Visitante') {
  return { __typename: 'SoccerEvent', match: {
    moment: 'FUTURE', startDate, startHour,
    firstContestant: { id: team, popularName: 'Mandante' }, secondContestant: { id: 123, popularName: opponent },
    phase: { championshipEdition: { championship: { name: 'Copa de teste' } } },
    location: { popularName: 'Estádio da cidade' },
  } };
}

test('downloaded fixtures refresh, survive offline and feed parent match-day ideas', async ({ page }) => {
  const day = await page.evaluate(() => new Date(Date.now() + 86400000).toLocaleDateString('sv-SE'));
  let feed = [fixture(282, day, '19:30:00'), fixture(282, '2099-11-30', null, 'Outro time')];
  let offline = false;
  await page.route(origin + 'schedules/atletico.json', route => offline
    ? route.fulfill({ status: 503 }) : route.fulfill({ json: feed }));
  await start(page);
  await click(page, /Jogo contra Visitante/);
  await expect(page.getByText(/Copa de teste · Em casa · Estádio da cidade/).first()).toBeVisible();
  await expect(page.locator('.ft-match time').first()).toContainText('19:30');
  await expect(page.locator('.ft-timer')).toBeVisible();
  await page.getByText('Mais jogos (1)').click();
  await expect(page.getByText(/Horário a definir/)).toBeVisible();
  await shot(page, 'automatic');
  const profile = () => page.evaluate(() => localStorage.getItem('rotina-de-craque.family'));
  const before = await profile();
  offline = true;
  await page.reload();
  await click(page, /Jogo contra Visitante/);
  await expect(page.getByText('Não foi possível atualizar.')).toBeVisible();
  await expect(page.getByText(/Última atualização em/)).toBeVisible();
  offline = false;
  feed = [fixture(282, day, '20:15:00')];
  await click(page, 'Atualizar jogos');
  await expect(page.locator('.ft-match time')).toHaveCount(1);
  await expect(page.locator('.ft-match time')).toContainText('20:15');
  await expect(page.getByText('Mais jogos (1)')).toHaveCount(0);
  expect(await profile()).toBe(before);
  await parent(page);
  await click(page, 'Gerenciar tarefas');
  await page.getByText('Desafio do dia de jogo').click();
  await expect(page.locator('#match-choice')).toContainText('Atlético Mineiro × Visitante');
  await expect(page.getByText(/20:15 \(Brasília\)/)).toBeVisible();
});

test('only the saved team is requested and unconfirmed times never start a countdown', async ({ page }) => {
  const requests = [];
  await page.route(origin + 'schedules/*', route => {
    requests.push(route.request().url());
    return route.fulfill({ json: [fixture(262, '2099-01-03', null)] });
  });
  await start(page, 'Sem time');
  await parent(page);
  await click(page, 'Time e agenda');
  await click(page, 'Cruzeiro');
  await click(page, 'Flamengo');
  expect(requests).toEqual([]);
  await click(page, 'Salvar alterações');
  await click(page, 'Voltar para o filho');
  await click(page, /Jogo contra Visitante.*Horário a definir/);
  await expect(page.locator('.ft-match time')).toContainText('Horário a definir');
  await expect(page.locator('.ft-timer')).toHaveCount(0);
  await parent(page);
  await click(page, 'Time e agenda');
  await click(page, 'Sem time');
  await click(page, 'Salvar alterações');
  await click(page, 'Voltar para o filho');
  await page.reload();
  await click(page, 'Meu time');
  await expect(page.locator('.ft-match')).toHaveCount(0);
  expect(requests).toEqual([origin + 'schedules/flamengo.json']);
  expect(await page.evaluate(() => localStorage.getItem('rotina-de-craque.schedule'))).toBeNull();
});

// Crossing midnight in São Paulo resets the child screen to Hoje. Start both
// refresh tests in the morning, before the app captures its initial date.
const refreshStart = Date.parse('2026-03-04T09:00:00-03:00');
async function startRefreshClock(page) {
  await page.clock.install({ time: refreshStart });
  await page.reload();
}

test('periodic refresh changes kickoffs and an invalid response preserves the last schedule', async ({ page }) => {
  await startRefreshClock(page);
  let response = [fixture(282, '2099-03-04', '18:00:00')];
  await page.route(origin + 'schedules/atletico.json', route => route.fulfill({ json: response }));
  await start(page);
  await click(page, /Jogo contra Visitante/);
  const time = page.locator('.ft-match time');
  await expect(time).toContainText('18:00');
  response = [fixture(282, '2099-03-04', '19:00:00')];
  await page.clock.fastForward('06:01:00');
  await expect(time).toContainText('19:00');
  response = [fixture(275, '2099-03-04', '20:00:00')];
  await click(page, 'Atualizar jogos');
  await expect(page.getByText('Não foi possível atualizar.')).toBeVisible();
  await expect(time).toContainText('19:00');
});

function headlines(team, title = 'Treino com a torcida', now = Date.now()) {
  const slug = team === 'atletico' ? 'atletico-mg' : team;
  return '<rss xmlns:atom="http://www.w3.org/2005/Atom"><channel><link>https://ge.globo.com/futebol/times/' + slug + '/</link>' +
    [title, 'Preparação para o campeonato'].map((headline, index) =>
      '<item><title>' + headline + '</title><atom:subtitle>Veja como foi o treino</atom:subtitle>' +
      '<description><![CDATA[<img src="https://example.org">]]></description><pubDate>' +
      new Date(now - (index + 1) * 60000).toUTCString() + '</pubDate></item>').join('') + '</channel></rss>';
}

test('news shortcut, refresh, offline restart and parent control keep the schedule and bulletin separate', async ({ page }) => {
  let offline = false;
  let requests = 0;
  await page.route(origin + 'news/atletico.json', route => {
    requests++;
    return route.fulfill(offline ? { status: 503 } : { json: headlines('atletico', 'Treino de hoje ' + requests) });
  });
  await start(page);
  await click(page, /Escovar os dentes/);
  await click(page, 'Fiz sim!');
  await click(page, 'Ver notícias do time');
  const news = page.locator('.ft-news');
  await expect(news).toBeInViewport();
  await expect(news).toContainText('Treino de hoje 1');
  await expect(news.locator('img,a')).toHaveCount(0);
  await click(page, 'Próxima manchete');
  await expect(news).toContainText('Preparação para o campeonato');
  await click(page, 'Próxima manchete');
  await click(page, 'Atualizar notícias');
  await expect(news).toContainText('Treino de hoje 2');
  offline = true;
  await page.reload();
  await click(page, 'Meu time');
  await expect(news).toContainText('Mostrando a edição salva');
  await expect(news).toContainText('Treino de hoje 2');
  await parent(page);
  await click(page, 'Time e agenda');
  await page.getByLabel('Notícias automáticas do time').uncheck();
  await page.getByLabel('Notícia da família').fill('Vamos juntos!');
  await click(page, 'Salvar alterações');
  await page.reload();
  await click(page, 'Meu time');
  await expect(news).toHaveCount(0);
  await expect(button(page, 'Atualizar jogos')).toBeVisible();
  await expect(page.getByText('Vamos juntos!')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('rotina-de-craque.news'))).toBeNull();
  expect(requests).toBe(3);
});

test('news follows the saved team, rejects a mismatched feed and refreshes hourly', async ({ page }) => {
  await startRefreshClock(page);
  const requests = [];
  await page.route(origin + 'news/*', route => {
    const team = route.request().url().split('/').pop().split('.')[0];
    requests.push(team);
    return route.fulfill({ json: headlines(requests.length === 2 ? 'flamengo' : team, 'Novidades ' + team + ' ' + requests.length, refreshStart) });
  });
  await start(page, 'Sem time');
  await parent(page);
  await click(page, 'Time e agenda');
  await click(page, 'Flamengo');
  await click(page, 'Cruzeiro');
  expect(requests).toEqual([]);
  await click(page, 'Salvar alterações');
  await click(page, 'Voltar para o filho');
  await click(page, 'Meu time');
  const news = page.locator('.ft-news');
  await expect(news).toContainText('Novidades cruzeiro 1');
  await page.clock.fastForward('01:01:00');
  await expect(news).toContainText('Mostrando a edição salva');
  await expect(news).toContainText('Novidades cruzeiro 1');
  await parent(page);
  await click(page, 'Time e agenda');
  await click(page, 'Corinthians');
  await click(page, 'Salvar alterações');
  await click(page, 'Voltar para o filho');
  await click(page, 'Meu time');
  await expect(news).toContainText('Novidades corinthians 3');
  expect(requests).toEqual(['cruzeiro', 'cruzeiro', 'corinthians']);
});
