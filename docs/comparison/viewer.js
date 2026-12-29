'use strict';

const $ = id => document.getElementById(id);
const scenes = JSON.parse($('captures').textContent);
const scene = $('scene');
const slider = $('split');
const prior = 'Prior · Ultra';
const label = key => key === prior ? prior : 'New · ' + key;
const sides = [
  { id: 'A', image: $('before'), tag: $('tagOld') },
  { id: 'B', image: $('after'), tag: $('tagNew') },
];
let index = 0;
let generation = 0;

function divide(percent) {
  slider.value = percent;
  const x = slider.valueAsNumber;
  scene.style.setProperty('--x', x + '%');
  $('tagOld').hidden = x < 21;
  $('tagNew').hidden = x > 79;
  scene.querySelector('.rule').hidden = x === 0 || x === 100;
}

function zoom(on, x = 50, y = 53) {
  scene.style.setProperty('--zoom', on ? '2' : '1');
  scene.style.setProperty('--origin', x + '% ' + y + '%');
  $('zoom').textContent = on ? '1×' : '2×';
  $('zoom').setAttribute('aria-pressed', String(on));
}

function toggleZoom(event) {
  const on = $('zoom').getAttribute('aria-pressed') !== 'true';
  if (!event) return zoom(on);
  const rect = scene.getBoundingClientRect();
  zoom(on, (event.clientX - rect.left) * 100 / rect.width, (event.clientY - rect.top) * 100 / rect.height);
}

// Wait for both sides. A quick change of scene can finish an older request later.
async function display() {
  const request = ++generation;
  scene.setAttribute('aria-busy', 'true');
  $('loadingView').hidden = false;
  $('retry').hidden = true;
  $('statusText').textContent = 'Loading images…';
  const row = scenes[index];
  const pairs = { [prior]: row.before, ...row.extra, Ultra: row.after };
  for (const { id, image, tag } of sides) {
    const key = $('pick' + id).value;
    const item = pairs[key];
    image.alt = row.title + ' · ' + label(key);
    if (image.getAttribute('src') !== item.src || !image.naturalWidth) image.src = item.src;
    tag.textContent = label(key);
    $('name' + id).textContent = label(key);
    $('metric' + id).textContent = item.calls + ' draws  ·  ' + item.mb + ' MB';
  }
  const standard = $('pickA').value === prior && $('pickB').value !== prior;
  $('old').textContent = standard ? 'Before' : 'Left';
  $('new').textContent = standard ? 'After' : 'Right';
  try {
    await Promise.all(sides.map(({ image }) => image.decode()));
    if (generation !== request) return;
    $('loadingView').hidden = true;
  } catch {
    if (generation !== request) return;
    $('statusText').textContent = 'Couldn’t load both images.';
    $('retry').hidden = false;
  }
  scene.setAttribute('aria-busy', 'false');
}

function change(n) {
  index = (n + scenes.length) % scenes.length;
  const row = scenes[index];
  if (location.protocol !== 'file:' && (index || location.hash)) history.replaceState(null, '', '#' + row.id);
  $('jump').value = index;
  $('title').textContent = row.title;
  $('note').textContent = row.text;
  $('count').textContent = (index + 1) + ' / ' + scenes.length;
  const choices = [prior, ...Object.keys(row.extra), 'Ultra'];
  for (const { id } of sides) {
    const pick = $('pick' + id);
    pick.replaceChildren(...choices.map(key => new Option(label(key), key)));
    pick.value = id === 'A' ? prior : 'Ultra';
    pick.closest('label').hidden = choices.length === 2;
  }
  zoom(false);
  display();
}

for (const [i, row] of scenes.entries()) $('jump').add(new Option(row.title, i));
for (const { id } of sides) {
  $('pick' + id).onchange = () => {
    if (slider.value === '0' || slider.value === '100') divide(50);
    display();
  };
}
for (const id of ['forest', 'bog']) {
  $(id).onclick = () => {
    change(scenes.findIndex(row => row.id === id));
    divide(50);
  };
}
$('jump').onchange = () => change($('jump').selectedIndex);
$('prev').onclick = () => change(index - 1);
$('next').onclick = () => change(index + 1);
$('retry').onclick = display;
$('old').onclick = () => divide(100);
$('new').onclick = () => divide(0);
$('both').onclick = () => divide(50);
$('zoom').onclick = () => toggleZoom();
slider.oninput = () => divide(slider.value);
scene.ondblclick = event => {
  if (!event.target.closest('button')) toggleZoom(event);
};

function drag(event) {
  const rect = scene.getBoundingClientRect();
  divide((event.clientX - rect.left) * 100 / rect.width);
}
scene.onpointerdown = event => {
  if (!event.isPrimary || event.button !== 0 || event.target.closest('button')) return;
  scene.setPointerCapture(event.pointerId);
  drag(event);
};
scene.onpointermove = event => {
  if (scene.hasPointerCapture(event.pointerId)) drag(event);
};
document.onkeydown = event => {
  if (event.target.matches('input,select') || event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.key === 'ArrowRight') change(index + 1);
  if (event.key === 'ArrowLeft') change(index - 1);
};

function openScene() {
  change(Math.max(0, scenes.findIndex(row => row.id === location.hash.slice(1))));
}
window.addEventListener('hashchange', openScene);
openScene();
divide(slider.value);
