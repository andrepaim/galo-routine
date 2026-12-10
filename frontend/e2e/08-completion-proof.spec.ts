import { test, expect } from '@playwright/test';
import { goAsChild, goAsParent } from './helpers';

test('the child submits a note and a photo for PIN-protected family review', async ({ browser, page }) => {
  const parentContext = await browser.newContext();
  try {
    const parent = await parentContext.newPage();
    await goAsParent(parent);
    for (const name of ['Organizar a mochila', 'Guardar o material de desenho']) {
      const response = await parent.request.post('/api/tasks', { data: { name, requiresProof: true } });
      expect(response.status()).toBe(201);
    }

    await goAsChild(page);
    await page.getByRole('button', { name: /Organizar a mochila/ }).click();
    let dialog = page.getByRole('dialog', { name: 'Completar tarefa?' });
    await dialog.getByRole('button', { name: /Fiz sim/ }).click();
    await expect(dialog.getByRole('alert')).toHaveText('Escreva uma nota para enviar.');
    await dialog.getByLabel('Nota sobre a tarefa').fill('Separei os livros de amanhã.');
    await dialog.getByRole('button', { name: /Fiz sim/ }).click();
    await expect(dialog).toBeHidden();
    await page.reload();
    await expect(page.getByRole('button', { name: /Organizar a mochila/ })).toBeDisabled();

    const png = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 12;
      canvas.height = 8;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#e7b849';
      context.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    await page.getByRole('button', { name: /Guardar o material de desenho/ }).click();
    dialog = page.getByRole('dialog', { name: 'Completar tarefa?' });
    await dialog.getByRole('radio', { name: 'Foto' }).check();
    await dialog.getByLabel('Escolher foto').setInputFiles({
      name: 'material.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64'),
    });
    await dialog.getByRole('button', { name: /Fiz sim/ }).click();
    await expect(dialog).toBeHidden();

    await parent.reload();
    await expect(parent.getByText('Separei os livros de amanhã.')).toBeVisible();
    await parent.getByRole('button', { name: 'Ver foto do comprovante' }).click();
    const photo = parent.getByRole('img', { name: 'Comprovante de Guardar o material de desenho' });
    await expect(photo).toBeVisible();
    await expect(photo).toHaveJSProperty('naturalWidth', 12);
    const photoPath = (await photo.getAttribute('src'))!;
    expect((await page.request.get(photoPath)).status()).toBe(403);
  } finally {
    await parentContext.close();
  }
});
