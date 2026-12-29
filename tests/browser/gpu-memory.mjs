// Logical GL storage, not renderer.info's object counts. Run after the production build.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { settingsPage } from './pause.mjs';
import { shareOf } from './suites.mjs';

const BASE = '/spokets-godisbus/';
const DIST = fileURLToPath(new URL('../../dist/', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://test').pathname);
  const file = join(DIST, normalize(path.slice(BASE.length) || 'index.html'));
  if (!path.startsWith(BASE) || !file.startsWith(DIST) || !existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
let checks = 0;
const check = (label, value) => { assert.ok(value, label); checks++; console.log(`  ok   ${label}`); };
const info = (page) => page.evaluate(() => window.__godis.info());
const frames = (page, count = 2) => page.evaluate((count) => new Promise((resolve) => {
  const step = () => { if (--count <= 0) resolve(); else requestAnimationFrame(step); };
  requestAnimationFrame(step);
}), count);
const ready = (page) => page.waitForFunction(() => window.__godis?.state().bootReady
  && document.getElementById('loading').classList.contains('done'), null, { timeout: 60000 });
// setTier releases the old pipeline, then synchronously compiles and draws the
// whole scene without culling twice before the real settings click returns. Give that
// software-rendered work two boot-sized windows, without widening other waits.
// A click timeout cannot tell us whether dispatch or GL work consumed the time.
const QUALITY_CHANGE_TIMEOUT = 120000;
async function quality(page, tier, label) {
  const before = (await info(page)).tier, started = performance.now();
  console.log(`  switch ${label}: requested=${tier}, observed before=${before}, budget=${QUALITY_CHANGE_TIMEOUT / 1000}s`);
  try {
    await page.locator(`#graphics${tier[0].toUpperCase()}${tier.slice(1)}`).click({ timeout: QUALITY_CHANGE_TIMEOUT });
  } catch (error) {
    console.error(`  switch ${label}: requested=${tier}, observed before=${before}, completion unknown after ${((performance.now() - started) / 1000).toFixed(2)}s`);
    throw error;
  }
  const observed = (await info(page)).tier;
  console.log(`  switch ${label}: requested=${tier}, observed=${observed}, elapsed=${((performance.now() - started) / 1000).toFixed(2)}s`);
  assert.equal(observed, tier, `${label}: the real settings click selects the requested rendering tier`);
}
const limits = { low: 100e6, phone: 135e6, mid: 150e6, high: 260e6, ultra: 480e6 };
function gate(label, data) {
  const gpu = data.gpu;
  assert.ok(gpu && gpu.glBytes > 0, `${label}: allocations observed`);
  assert.deepEqual(gpu.unknownFormats, [], `${label}: every format counted`);
  assert.equal(gpu.glBytes, gpu.bufferBytes + gpu.textureBytes + gpu.renderbufferBytes);
  assert.equal(gpu.totalBytes, gpu.assetBytes + gpu.targetBytes + gpu.canvasBytes);
  assert.ok(gpu.maxTextureSize <= 2048, `${label}: largest asset texture ${gpu.maxTextureSize}`);
  assert.ok(gpu.totalBytes <= limits[data.tier], `${label}: ${gpu.totalBytes} > ${limits[data.tier]}`);
  assert.ok(gpu.peakBytes <= limits[data.tier], `${label}: transient peak ${gpu.peakBytes} > ${limits[data.tier]}`);
  if (data.tier === 'high') assert.ok(gpu.targetPeakBytes <= 110e6, `${label}: High target peak ${gpu.targetPeakBytes} > 110 MB`);
  check(`${label}: ${(gpu.totalBytes / 1e6).toFixed(2)} MB total, ${(gpu.targetBytes / 1e6).toFixed(2)} MB targets`, true);
}
const footprint = ({ gpu, geometries, textures }) => ({ bytes: gpu.glBytes, buffers: gpu.buffers,
  glTextures: gpu.textures, renderbuffers: gpu.renderbuffers, geometries, textures });

try {
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && /WebGL|shader|GL_INVALID/.test(message.text())) errors.push(message.text());
  });
  // Stand-ins are the public build. Family assets need the same ?bench gate on Olov's devices.
  // Split over two CI runs (tests/browser/suites.mjs): each takes its share of the courses, and the last the cycles below.
  const share = shareOf(['prolog', 'garden', 'granskog', 'myren', 'berget', 'norrsken', 'epilog', 'byn']);
  for (const course of share.cases) {
    if (process.env.GPU_COURSE && course !== process.env.GPU_COURSE) continue;
    await page.goto(`${origin}${BASE}?dev&debug&standin&course=${course}&tier=low`);
    await ready(page);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__godis.state().paused);
    await frames(page);
    const low = await info(page);
    gate(`${course} Low tablet`, low);
    await settingsPage(page);
    for (const tier of (course === 'prolog' ? ['phone', 'mid', 'high', 'ultra', 'high'] : ['mid', 'high'])) {
      await quality(page, tier, `${course} ${tier}`);
      await frames(page);
      gate(`${course} ${tier} tablet`, await info(page));
    }
    await quality(page, 'low', `${course} High→Low`);
    await frames(page);
    const lowAgain = await info(page);
    check(`${course}: changing High back to Low releases HDR targets`, lowAgain.gpu.targetBytes === low.gpu.targetBytes);
    gate(`${course} Low after HDR`, lowAgain);
  }

  if (share.last) {
    // Exercise repeated allocation/deletion at maximum High pixels, then context loss and recreation.
    // The first HDR frame also uploads its reusable full-screen geometry: compare warmed baselines.
    const warmedLow = await info(page);
    for (let cycle = 0; cycle < 3; cycle++) {
      await quality(page, 'high', `quality cycle ${cycle + 1} High`);
      await frames(page);
      await quality(page, 'low', `quality cycle ${cycle + 1} Low`);
      await frames(page);
      assert.deepEqual(footprint(await info(page)), footprint(warmedLow), `quality cycle ${cycle + 1}: warmed Low storage returns to baseline`);
    }
    check('repeated quality changes retain no abandoned GPU resources', true);
    await quality(page, 'high', 'High before resize and restoration');
    await frames(page);
    const warmedHigh = await info(page);
    // Tier and context warmup draw every pass, including shafts disabled by the room's air.
    // A resize releases those unused targets; compare ordinary frames after that first resize.
    await page.setViewportSize({ width: 390, height: 844 });
    await frames(page);
    gate('settling portrait resize', await info(page));
    await page.setViewportSize({ width: 1180, height: 820 });
    await frames(page);
    const high = await info(page);
    gate('settled High tablet', high);
    for (let cycle = 0; cycle < 3; cycle++) {
      await page.setViewportSize({ width: 390, height: 844 });
      await frames(page);
      gate(`portrait resize ${cycle + 1}`, await info(page));
      await page.setViewportSize({ width: 1180, height: 820 });
      await frames(page);
      assert.deepEqual(footprint(await info(page)), footprint(high), `resize ${cycle + 1}: tablet storage returns to baseline`);
    }
    check('repeated viewport changes retain no abandoned render targets', true);
    // Back to Pause's first page, where Escape closes the panel.
    await page.locator('#pauseBack').click();
    for (let cycle = 0; cycle < 10; cycle++) {
      await page.keyboard.press('Escape');
      await frames(page, 2);
      await page.keyboard.press('Escape');
      await frames(page, 2);
    }
    assert.deepEqual(footprint(await info(page)), footprint(high), 'ten pause/resume cycles return to baseline');
    check('ten pause/resume cycles keep geometry, texture and GL byte counts stable', true);
    await page.evaluate(() => {
      const gl = document.getElementById('game').getContext('webgl2');
      window.__loss = gl.getExtension('WEBGL_lose_context');
      if (!window.__loss) throw Error('Context-loss extension missing');
      window.__loss.loseContext();
    });
    await page.waitForFunction(() => window.__godis.info().gpu.lost);
    check('context loss drops all accounted GPU allocations', (await info(page)).gpu.totalBytes === 0);
    await page.evaluate(() => window.__loss.restoreContext());
    await page.waitForFunction(() => !window.__godis.state().contextLost, null, { timeout: 30000 });
    await page.locator('#messageButton').click();
    await frames(page);
    await page.keyboard.press('Escape');
    await frames(page);
    const restored = await info(page);
    gate('restored High tablet', restored);
    assert.deepEqual(footprint(restored), footprint(warmedHigh), 'restored storage returns to the warmed baseline');
    check('restoration accounts for the rebuilt renderer and assets', true);
  }
  assert.deepEqual(errors, [], 'GPU observation must not cause page exceptions');
  await context.close();
  console.log(`GPU memory browser checks: ${checks} passed.`);
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
