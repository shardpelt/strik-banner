// SPDX-License-Identifier: GPL-3.0-or-later
// Drives trippy.html in Chromium: node tools/test-trippy.js [PHOTO [SHOTS_DIR]]   (needs Playwright)
'use strict';
const assert = require('assert'), path = require('path'), { pathToFileURL } = require('url');
const { chromium } = require('playwright');
(async () => {
  const [photo, shots] = process.argv.slice(2);
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 900, height: 1300 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.goto(pathToFileURL(path.join(__dirname, '..', 'trippy.html')).href);
  const idle = async () => { await page.waitForFunction(() => !busy && current, null, { timeout: 120000 }); assert.equal(await page.textContent('#msg'), ''); };
  // A 12 MP picture with every hue and tone, and hard edges all over, when no photo is given.
  const buffer = photo ? require('fs').readFileSync(photo) : Buffer.from((await page.evaluate(() => {
    const c = canvasOf(4000, 3000), x = c.getContext('2d'), h = x.createLinearGradient(0, 0, 4000, 0), v = x.createLinearGradient(0, 0, 0, 3000);
    for (let i = 0; i <= 6; i++) h.addColorStop(i / 6, `hsl(${i * 60} 70% 50%)`);
    v.addColorStop(0, '#fff'); v.addColorStop(.5, '#8880'); v.addColorStop(1, '#000');
    x.fillStyle = h; x.fillRect(0, 0, 4000, 3000); x.fillStyle = v; x.fillRect(0, 0, 4000, 3000);
    for (let i = 0; i < 1200; i++) { x.fillStyle = `hsl(${i * 47 % 360} 60% ${15 + i * 31 % 70}%)`; x.fillRect(i % 40 * 100, Math.floor(i / 40) * 100, 50, 50); } return c.toDataURL('image/jpeg');
  })).split(',')[1], 'base64');
  assert(await page.isDisabled('#trip'));
  await page.setInputFiles('#file', { name: 'my.photo.jpg', mimeType: 'image/jpeg', buffer }); await idle();
  const size = await page.evaluate(() => [photo.data.width, photo.data.height]);
  assert(size[0] * size[1] <= 4e6);
  // The share (%) of pixels that visibly differ from the photo without effects (saved the same way, so JPEG's own noise doesn't count).
  await page.evaluate(async () => { window.pixels = async () => (await decodePhoto(new File([current.blob], 'x.jpg'))).data; window.plain = await pixels(); });
  const change = () => page.evaluate(async () => {
    const a = plain, b = await pixels(); if (a.width !== b.width || a.height !== b.height) return -1;
    let n = 0; for (let i = 0; i < a.data.length; i += 4) n += [0, 1, 2].some(c => Math.abs(a.data[i + c] - b.data[i + c]) > 16); return n / (a.width * a.height) * 100;
  });
  const names = await page.$$eval('#groups button', bs => bs.map(b => b.textContent));
  assert(names.length >= 30);
  for (const [i, name] of names.entries()) {
    const b = page.locator('#groups button').nth(i), t0 = Date.now();
    await b.click(); await idle(); const ms = Date.now() - t0, d = await change();
    assert.equal(await b.getAttribute('aria-pressed'), 'true');
    assert(d > 2, `${name} changed nothing (${d})`);
    console.log(name.padEnd(18), `${ms} ms`.padStart(8), ` ${d.toFixed(0)} % changed`);
    if (shots) await page.locator('#img').screenshot({ path: path.join(shots, `${String(i).padStart(2, '0')}.png`) });
    await b.click(); await idle(); assert.equal(await change(), 0, `${name} taken off again`);
  }
  // Different plugins stack; two of one plugin replace each other.
  const press = n => page.locator('.card, #groups').getByRole('button', { name: n, exact: true }).click();
  await press('Acid'); await press('Kaleidoscope'); await press('Dream'); await idle();
  assert.equal(await page.textContent('#name'), 'Kaleidoscope + Dream');
  await press('Back to normal'); await idle(); assert.equal(await change(), 0);
  // Trip me: a new mix each click, whatever it rolls.
  const mixes = new Set();
  for (let i = 0; i < 12; i++) { await press('Trip me'); await idle(); mixes.add(await page.evaluate(() => JSON.stringify(effects))); }
  assert.equal(mixes.size, 12);
  assert(await page.evaluate(() => { for (let i = 0; i < 5000; i++) { const m = tripMix(); if (!m.length) return false;
    for (const e of m) for (const p of plugins[e.plugin].params) { const v = e.params[p.name]; if (p.type === 'number' ? !(v >= p.min && v <= p.max) : v === undefined) return false; } } return true; }), 'every roll is in the plugin’s range');
  const [dl] = await Promise.all([page.waitForEvent('download'), press('Download')]);
  assert.match(dl.suggestedFilename(), /^my\.photo-trippy-\w+\.jpg$/);
  // An older one from the list comes back with its effects.
  await page.locator('#recent button').nth(3).click();
  assert(await page.evaluate(() => current === made[3] && effects === made[3].effects));
  assert(await page.locator('#recent button').count() <= 24);
  if (shots) await page.screenshot({ path: path.join(shots, 'page.png'), fullPage: true });
  await page.setInputFiles('#file', { name: 'x.nef', mimeType: 'image/x-nef', buffer: Buffer.from('nope') });
  await page.waitForFunction(() => $('msg').classList.contains('err'));
  assert.deepEqual(errors, []);
  await browser.close(); console.log('ok');
})().catch(e => { console.error(e); process.exit(1); });
