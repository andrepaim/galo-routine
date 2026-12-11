import { expect, type Page, type TestInfo } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

// Pause both renderers at the same CSS-animation phase, independent of screenshot speed.
// JS time remains under page.clock so the automatic transition is tested separately.
export async function capture(page: Page) {
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (const animation of document.getAnimations()) {
      animation.pause();
      animation.currentTime = 850;
    }
  });
  return page.screenshot({ scale: 'device', animations: 'allow' });
}

export async function compareScreens(
  reference: Buffer, preview: Buffer, state: string, pixelReader: Page, report: TestInfo, contentHeight: number,
) {
  for (const [kind, image] of [['reference', reference], ['preview', preview]] as const) {
    const path = report.outputPath(`${state}-${kind}.png`);
    await writeFile(path, image);
  }
  const measured = await pixelReader.evaluate(async ({ a, b, contentHeight }) => {
    async function pixels(base64: string) {
      const image = new Image();
      image.src = 'data:image/png;base64,' + base64;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, image.width, image.height);
    }
    const left = await pixels(a);
    const right = await pixels(b);
    if (left.width !== right.width || left.height !== right.height) throw Error('Viewport size differs');
    let changed = 0;
    const pixelCount = left.width * Math.min(left.height, Math.round(contentHeight * 2));
    for (let i = 0; i < pixelCount * 4; i += 4) {
      if ([0, 1, 2].some(c => Math.abs(left.data[i + c] - right.data[i + c]) > 10)) changed++;
    }
    return { width: left.width, height: left.height, changed, fraction: changed / pixelCount };
  }, { a: reference.toString('base64'), b: preview.toString('base64'), contentHeight });
  await writeFile(report.outputPath(`${state}-pixels.json`), JSON.stringify({ ...measured, comparedCssHeight: contentHeight }));
  expect(measured.width).toBe(780);
  expect(measured.height).toBe(1688);
  return measured.fraction;
}
