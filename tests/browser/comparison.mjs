// The Pages build should open only the requested pair, even on a phone. The optional
// download should contain the same comparison and work without any network requests.
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { chromium } from 'playwright';
import { preview } from 'vite';

const base = '/spokets-godisbus/';
const server = await preview({ configFile: false, base, preview: { host: '127.0.0.1', port: 0 } });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (r.url().startsWith('http')) requests.push(r.url()); });
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
  const ready = async () => {
    await page.locator('#scene[aria-busy="false"]').waitFor();
    assert.equal(await page.locator('#retry').isVisible(), false);
    assert.deepEqual(await page.evaluate(() => Array.from(document.images, i => [i.naturalWidth, i.naturalHeight])),
      [[1000, 600], [1000, 600]]);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };

  const url = 'http://127.0.0.1:' + server.httpServer.address().port + base + 'comparison/';
  await page.goto(url);
  await ready();
  assert.deepEqual(requests.slice().sort(), [url, url + 'images/garden-after.webp', url + 'images/garden-before.webp']);
  assert.equal(await page.locator('#jump option').count(), 25);
  for (let i = 1; i < 25; i++) {
    await page.selectOption('#jump', String(i));
    await ready();
    assert.equal(await page.textContent('#count'), (i + 1) + ' / 25');
  }
  await page.locator('#next').tap();
  assert.equal(await page.inputValue('#jump'), '0');
  await page.locator('#forest').tap();
  await page.reload();
  await ready();
  assert.equal(page.url(), url + '#forest');

  for (const id of ['forest', 'bog']) {
    await page.locator('#' + id).tap();
    for (const preset of ['Low', 'Phone', 'Medium', 'High', 'Ultra']) {
      await page.selectOption('#pickB', preset);
      await ready();
      assert.equal(await page.textContent('#tagNew'), 'New · ' + preset);
    }
    await page.setViewportSize({ width: 844, height: 390 });
  }
  assert.equal(new Set(requests.filter(r => r.endsWith('.webp'))).size, 58);

  await page.locator('#zoom').tap();
  assert.equal(await page.getAttribute('#zoom', 'aria-pressed'), 'true');
  const box = await page.locator('#scene').boundingBox();
  await page.touchscreen.tap(box.x + box.width / 4, box.y + box.height / 2);
  assert.equal(await page.inputValue('#split'), '25');
  for (const [id, value] of [['old', '100'], ['new', '0'], ['both', '50']]) {
    await page.locator('#' + id).tap();
    assert.equal(await page.inputValue('#split'), value);
  }

  const file = new URL('../../dist/comparison/Spokets-Godisbus-Visuals-v2.html', import.meta.url);
  const downloaded = page.waitForEvent('download');
  await page.locator('a[download]').click();
  assert.equal(statSync(await (await downloaded).path()).size, statSync(file).size);
  requests.length = 0;
  await page.context().setOffline(true);
  await page.goto(file.href);
  await ready();
  await page.locator('#bog').tap();
  await page.selectOption('#pickA', 'Phone');
  await ready();
  assert.equal(await page.textContent('#tagOld'), 'New · Phone');
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  console.log('Comparison passed for all 25 scenes, 58 images, phone controls and offline viewing.');
} finally {
  await browser.close();
  await server.close();
}
