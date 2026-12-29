// Publish the graphics guide after Vite has finished the game and its service worker.
// Only the two selected captures load in the browser. The optional download embeds all 58.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const source = new URL('../docs/comparison/', import.meta.url);
const dest = new URL('../dist/comparison/', import.meta.url);
const text = name => readFileSync(new URL(name, source), 'utf8');
const scenes = JSON.parse(text('scenes.json'));
const template = text('index.html')
  .replace('/* styles */', () => text('viewer.css'))
  .replace('/* controls */', () => text('viewer.js'));

function render(rows, download = '') {
  // Keep the JSON inside its script element even if a future caption contains HTML.
  const json = JSON.stringify(rows).replaceAll('<', '\\u003c');
  return template
    .replace('type="application/json">[]', () => 'type="application/json">' + json)
    .replace('<!-- download -->', download);
}

assert.equal(scenes.length, 25);
assert.equal(new Set(scenes.map(row => row.id)).size, scenes.length);
mkdirSync(new URL('images/', dest), { recursive: true });
const embedded = structuredClone(scenes);
let largestPair = 0;
for (const row of embedded) {
  assert.match(row.id, /^[a-z-]+$/);
  const levels = ['forest', 'bog'].includes(row.id) ? ['Low', 'Phone', 'Medium', 'High'] : [];
  assert.deepEqual(Object.keys(row.extra), levels, row.id);
  const sizes = [];
  for (const [level, view] of Object.entries({ before: row.before, after: row.after, ...row.extra })) {
    assert.equal(view.src, 'images/' + row.id + '-' + level.toLowerCase() + '.webp');
    const capture = readFileSync(new URL(view.src, source));
    writeFileSync(new URL(view.src, dest), capture);
    sizes.push(capture.length);
    view.src = 'data:image/webp;base64,' + capture.toString('base64');
  }
  largestPair = Math.max(largestPair, 2 * Math.max(...sizes));
}
const filename = 'Spokets-Godisbus-Visuals-v2.html';
const offline = render(embedded);
const mb = (Buffer.byteLength(offline) / 1e6).toFixed(1);
const online = render(scenes, '<a class="download" href="' + filename + '" download>Save offline copy &nbsp;·&nbsp; ' + mb + ' MB</a>');
const maxBytes = Buffer.byteLength(online) + largestPair;
assert(maxBytes <= 2 * 1024 * 1024, 'Comparison page and selected images exceed 2 MiB');
writeFileSync(new URL(filename, dest), offline);
writeFileSync(new URL('index.html', dest), online);
console.log('Comparison: ' + scenes.length + ' scenes, up to ' + Math.ceil(maxBytes / 1024) + ' KB to open, ' + mb + ' MB offline.');
