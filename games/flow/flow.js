
import { initTelegram, haptic, showBackButton, backToHubOnResume } from '../../js/tg.js?v331';
import { submitScore, getBest, saveState, loadState, clearState, spendRestartEnergy, startRun, finishRun, yerelTohum } from '../../js/store.js?v331';
import { registerTexts, t, applyStaticTexts, locale, mhHtml } from '../../js/i18n-hook.js?v331';
import { SFX, soundToggleHtml, mountSoundToggle } from '../../js/audio.js?v331';
import { generatePuzzle } from './logic.js?v331';
import { yenidenKurmaOnayi } from '../../js/onay.js?v331';

const GAME_ID = 'flow';
const POINTS_PER_LEVEL = 48;

registerTexts(GAME_ID, {
  title: 'Flow Connect',
  subtitle: 'Connect matching dots, fill the grid',
  level: 'LEVEL',
  bestLevel: 'BEST',
  undo: 'Undo',
  restart: 'Restart',
  backToHub: 'Back to Hub',
  hint: 'Drag from one dot to its matching color. Fill every cell.',
  levelDone: 'Level complete!',
  nextLevel: 'Next level',
  levelResult: 'Solved in {moves} moves.',
  earnedPoints: '+{points} $MH earned.',
});

const COLORS = [
  '#e2544e', '#5b8cff', '#4ecb8b', '#f5b942', '#c079f2',
  '#3fc7d4', '#f2884b', '#e2679c',
];

const boardEl = document.getElementById('board');
const levelEl = document.getElementById('level');
const bestEl = document.getElementById('best');
const undoBtn = document.getElementById('undo');
const overlayEl = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayIkon = document.getElementById('overlay-ikon');
const overlayText = document.getElementById('overlay-text');
const overlayBtn = document.getElementById('overlay-btn');

let size = 5;
let endpoints = [];
let paths = [];
let level = 1;
let bestLevel = 1;
let moves = 0;
let locked = false;
let cellEls = [];
let drag = null;
let seed = null;
let runId = null;
let baglananlar = [];   /* geri al icin: baglanan renkler, sirayla */

initTelegram();
applyStaticTexts();
showBackButton(goHome);
backToHubOnResume();

document.getElementById('back-link').addEventListener('click', (e) => {
  e.preventDefault();
  goHome();
});
document.getElementById('new-game').addEventListener('click', async () => {
  haptic.tap();
  /* Flow'da "Yeniden"in bedeli iki katli: cizilen yollar siliniyor VE
     bir enerji gidiyor. Onay burada her zaman cikiyor. */
  if (!(await yenidenKurmaOnayi(t))) return;
  await spendRestartEnergy();
  buildLevel();
});
undoBtn.addEventListener('click', () => {
  haptic.tap();
  undoLast();
});
document.addEventListener('langchange', () => applyStaticTexts());

document.querySelector('.head-right').insertAdjacentHTML('afterbegin', soundToggleHtml());
mountSoundToggle(document.getElementById('sound-toggle'));

bootstrap();

async function bootstrap() {
  bestLevel = (await getBest(GAME_ID)) || 1;
  bestEl.textContent = bestLevel;

  const saved = await loadState(GAME_ID);
  if (saved && typeof saved.seed === 'number' && Array.isArray(saved.paths)) {
    restore(saved);
  } else {
    await buildLevel();
  }
}

// Kaydedilmis seviye+tohum ciftinden bulmacayi (endpoints) yeniden uretir -
// istemci ve sunucu bagimsiz olarak generatePuzzle() ile ayni sonuca ulasir,
// o yuzden ham endpoints kaydetmeye/guvenmeye gerek yok.
function restore(saved) {
  level = Number(saved.level) || 1;
  seed = saved.seed;
  runId = saved.runId ?? null;
  moves = Number(saved.moves) || 0;
  baglananlar = [];

  const puzzle = generatePuzzle(level, seed);
  size = puzzle.size;
  endpoints = puzzle.endpoints;
  paths = (Array.isArray(saved.paths) ? saved.paths : endpoints.map(() => [])).map((p) => [...p]);

  buildBoard();
  renderAll();
}

function goHome() {
  window.location.href = '../../index.html';
}

async function buildLevel() {
  moves = 0;
  locked = false;
  baglananlar = [];

  const run = await startRun(GAME_ID);
  if (run) {
    seed = run.seed;
    runId = run.runId;
    level = run.level;
  } else {
    seed = yerelTohum();
    runId = null;
  }

  const puzzle = generatePuzzle(level, seed);
  size = puzzle.size;
  endpoints = puzzle.endpoints;
  paths = endpoints.map(() => []);

  hideOverlay();
  clearState(GAME_ID);
  buildBoard();
  renderAll();
  persist();
}

function cellOwner(cellIndex) {
  for (let c = 0; c < paths.length; c++) {
    if (paths[c].includes(cellIndex)) return c;
  }
  return -1;
}

function isEndpoint(cellIndex, color) {
  return endpoints[color][0] === cellIndex || endpoints[color][1] === cellIndex;
}

function adjacent(a, b) {
  const n = size;
  const ra = Math.floor(a / n), ca = a % n;
  const rb = Math.floor(b / n), cb = b % n;
  return Math.abs(ra - rb) + Math.abs(ca - cb) === 1;
}

function endsMatch(path, color) {
  if (path.length < 2) return false;
  const [a, b] = endpoints[color];
  const first = path[0], last = path[path.length - 1];
  return (first === a && last === b) || (first === b && last === a);
}

function isSolved() {
  const allConnected = paths.every((p, color) => endsMatch(p, color));
  if (!allConnected) return false;

  const filled = paths.reduce((sum, p) => sum + p.length, 0);
  return filled === size * size;
}

function startDragAt(cellIndex) {
  if (locked) return;

  const endpointColor = endpoints.findIndex(([a, b]) => a === cellIndex || b === cellIndex);
  if (endpointColor !== -1) {
    drag = { color: endpointColor };
    paths[endpointColor] = [cellIndex];
    render();
    return;
  }

  const owner = cellOwner(cellIndex);
  if (owner === -1) return;
  const path = paths[owner];
  const pos = path.indexOf(cellIndex);
  if (pos === -1) return;

  paths[owner] = path.slice(0, pos + 1);
  drag = { color: owner };
  render();
}

function extendDragTo(cellIndex) {
  if (!drag) return;
  const { color } = drag;
  const path = paths[color];
  const last = path[path.length - 1];

  if (cellIndex === last) return;

  if (path.length > 1 && path[path.length - 2] === cellIndex) {
    path.pop();
    render();
    return;
  }

  if (!adjacent(last, cellIndex)) return;

  const owner = cellOwner(cellIndex);
  const isOwnOtherEnd = isEndpoint(cellIndex, color) && cellIndex !== path[0];

  const endpointOwner = endpoints.findIndex(([a, b]) => a === cellIndex || b === cellIndex);
  if (endpointOwner !== -1 && endpointOwner !== color) return;

  if (owner !== -1 && owner !== color) return;
  /* Kendi yolunun gerisindeki bir kareye donuldu: yol oraya kadar
     kisalir (orijinal oyundaki gibi). */
  const geri = path.indexOf(cellIndex);
  if (geri !== -1) {
    paths[color] = path.slice(0, geri + 1);
    render();
    return;
  }

  path.push(cellIndex);
  render();

  if (isOwnOtherEnd) endDrag();
}

function endDrag() {
  if (!drag) return;
  const { color } = drag;
  drag = null;

  const path = paths[color];
  const connected = endsMatch(path, color);

  if (!connected) {
    paths[color] = [path[0]];
  } else {
    moves++;
    baglananlar = baglananlar.filter((c) => c !== color);
    baglananlar.push(color);
    haptic.tap();
    SFX.match();
  }

  render();
  persist();

  if (isSolved()) finishLevel();
}

/* GERI AL son baglanan yolu siler. Eskiden "en uzun tamam yol" siliniyordu
   ve tamamlik yalnizca ilk uctan ikinciye cizilmis yolda taniniyordu:
   ters yonde cizilen yol icin dugme hicbir sey yapmiyordu. */
function undoLast() {
  if (locked) return;
  let target = -1;
  while (baglananlar.length && target === -1) {
    const c = baglananlar.pop();
    if (endsMatch(paths[c], c)) target = c;
  }
  if (target === -1) {
    /* Sayfa yeniden acildiysa yigin bos: en uzun tamam yola dus. */
    let maxLen = 0;
    paths.forEach((p, i) => {
      if (endsMatch(p, i) && p.length > maxLen) { maxLen = p.length; target = i; }
    });
  }
  if (target === -1) return;

  paths[target] = [];
  haptic.tap();
  render();
  persist();
}

// Sunucu-dogrulamali (runId var) modda son cozumu (paths) gonderir; sunucu
// bagimsiz olarak generatePuzzle(level,seed) ile ayni bulmacayi uretip
// validateSolution() ile dogrular. Misafirde/basarisizlikta eski
// (dogrulamasiz) submitScore+addPoints akisina duser.
async function finishLevelRun() {
  const result = runId ? await finishRun(GAME_ID, runId, { paths }) : null;
  if (result) return { best: result.best, earned: result.earned };

  /* Dogrulama calismadiginda (misafir ya da ag hatasi) yedek yol.
     Misafirde POINTS_PER_LEVEL cihazda yaziliyor; sunucuya bagli bir
     hesapta /api/best flow icin 0 odiyor - odemenin TEK gecerli yolu
     dogrulanmis kosu. Nadiren bir seviyenin kazanci kaybolur; bunun
     alternatifi dogrulanmamis seviye bildirimine para odemekti. */
  const bestSonuc = await submitScore(GAME_ID, level, POINTS_PER_LEVEL);
  const { earned } = await bestSonuc.odeme;
  return { best: bestSonuc.best, earned };
}

async function finishLevel() {
  locked = true;
  haptic.success();
  SFX.goldenPickup();
  clearState(GAME_ID);
  boardEl.classList.add('solved');

  /* PERDE SUNUCUYU BEKLEMIYOR. Eskiden once finishLevelRun await
     ediliyor, "Bolum tamam" ekrani ancak sunucu donunce aciliyordu;
     zayif baglantida oyuncu cozdugu tahtaya bakip bekliyordu. Hamle
     sayisi elimizde - once onu gosteriyoruz, kazanilan $MH satiri
     arkasindan ekleniyor. (Ayni cozum: wheelrush.) */
  const hamleSatiri = t('levelResult', { moves });
  showOverlay(t('levelDone'), hamleSatiri, t('nextLevel'),
              () => { level += 1; buildLevel(); }, 'seviye');

  const { best, earned } = await finishLevelRun();
  bestLevel = best;
  bestEl.textContent = bestLevel;

  /* Oyuncu bu arada "Sonraki bolum"e basmis olabilir. */
  if (!overlayEl.hidden && earned > 0) {
    overlayText.innerHTML = mhHtml(`${hamleSatiri} ${t('earnedPoints', { points: earned })}`);
  }
}

function persist() {
  if (locked) return;
  saveState(GAME_ID, { level, moves, seed, runId, paths });
}

function buildBoard() {
  boardEl.style.setProperty('--cols', size);
  boardEl.classList.remove('solved');
  boardEl.textContent = '';
  cellEls = [];

  for (let i = 0; i < size * size; i++) {
    const el = document.createElement('div');
    el.className = 'cell';
    boardEl.appendChild(el);
    cellEls.push(el);
  }
}

function renderAll() {
  levelEl.textContent = level;
  render();
}

function render() {
  cellEls.forEach((el) => {
    el.className = 'cell';
    el.style.removeProperty('--cell-color');
    el.style.removeProperty('--tl');
    el.style.removeProperty('--tr');
    el.style.removeProperty('--br');
    el.style.removeProperty('--bl');
  });

  paths.forEach((path, color) => {
    const hex = COLORS[color];
    path.forEach((cellIndex, i) => {
      const el = cellEls[cellIndex];
      el.classList.add('filled');
      el.style.setProperty('--cell-color', hex);

      const prev = path[i - 1];
      const next = path[i + 1];
      setCorners(el, cellIndex, [prev, next].filter((v) => v !== undefined));

      if (isEndpoint(cellIndex, color)) el.classList.add('endpoint');
    });
  });

  endpoints.forEach((pair, color) => {
    pair.forEach((cellIndex) => {
      const el = cellEls[cellIndex];
      if (el.classList.contains('filled')) {
        el.classList.add('endpoint');
        return;
      }
      el.classList.add('filled', 'endpoint');
      el.style.setProperty('--cell-color', COLORS[color]);
      setCorners(el, cellIndex, []);
    });
  });

  undoBtn.disabled = locked || !paths.some((p) => p.length > 1);
}

function setCorners(el, cellIndex, neighborsInPath) {
  const n = size;
  const r = Math.floor(cellIndex / n), c = cellIndex % n;

  const dirs = { top: false, bottom: false, left: false, right: false };
  for (const nb of neighborsInPath) {
    const nr = Math.floor(nb / n), nc = nb % n;
    if (nr === r - 1) dirs.top = true;
    else if (nr === r + 1) dirs.bottom = true;
    else if (nc === c - 1) dirs.left = true;
    else if (nc === c + 1) dirs.right = true;
  }

  const R = '10px';
  el.style.setProperty('--tl', dirs.top || dirs.left ? '2px' : R);
  el.style.setProperty('--tr', dirs.top || dirs.right ? '2px' : R);
  el.style.setProperty('--br', dirs.bottom || dirs.right ? '2px' : R);
  el.style.setProperty('--bl', dirs.bottom || dirs.left ? '2px' : R);
}

function cellFromPoint(x, y) {
  const rect = boardEl.getBoundingClientRect();
  const styles = getComputedStyle(boardEl);
  const gap = parseFloat(styles.gap) || 0;
  const pad = parseFloat(styles.paddingLeft) || 0;
  const cell = (rect.width - pad * 2 - gap * (size - 1)) / size;

  const c = Math.floor((x - rect.left - pad) / (cell + gap));
  const r = Math.floor((y - rect.top - pad) / (cell + gap));
  if (r < 0 || r >= size || c < 0 || c >= size) return -1;
  return r * size + c;
}

boardEl.addEventListener('pointerdown', (e) => {
  const cellIndex = cellFromPoint(e.clientX, e.clientY);
  if (cellIndex === -1) return;
  startDragAt(cellIndex);
});

/* HIZLI KAYDIRMA: telefon bir karede parmagi birkac kare ilerletebiliyor;
   komsu olmayan kare yok sayildigi icin cizgi takiliyordu. Parmagin
   GERCEK izini (onceki konumdan yeni konuma dogru cizgi) ceyrek kare
   adimlarla tarayip gectigi her kareyi sirayla isliyoruz. Kose
   kesilirse (capraz gecis) aradaki kareyi uzun eksenden ekliyoruz. */
let sonNokta = null;
function kareyeYuru(hedef) {
  for (let adim = 0; drag && adim < 4; adim++) {
    const yol = paths[drag.color];
    const son = yol[yol.length - 1];
    if (son === hedef || adjacent(son, hedef)) { extendDragTo(hedef); return; }
    const r = Math.floor(son / size), c = son % size;
    const dr = Math.floor(hedef / size) - r, dc = (hedef % size) - c;
    if (Math.abs(dr) + Math.abs(dc) !== 2 || !dr || !dc) return;   /* yalniz capraz kose */
    const once = yol.length, onceSon = son;
    extendDragTo(Math.abs(dc) >= Math.abs(dr) ? son + Math.sign(dc) : son + Math.sign(dr) * size);
    const simdi = drag ? paths[drag.color] : null;
    if (!simdi || (simdi.length === once && simdi[simdi.length - 1] === onceSon)) return;
  }
}
boardEl.addEventListener('pointermove', (e) => {
  if (!drag) return;
  e.preventDefault();
  const x = e.clientX, y = e.clientY;
  const bas = sonNokta || { x, y };
  sonNokta = { x, y };
  const kare = boardEl.getBoundingClientRect().width / size;
  const n = Math.max(1, Math.ceil(Math.hypot(x - bas.x, y - bas.y) / (kare / 4)));
  let onceki = -2;
  for (let k = 1; k <= n && drag; k++) {
    const cellIndex = cellFromPoint(bas.x + (x - bas.x) * k / n, bas.y + (y - bas.y) * k / n);
    if (cellIndex === -1 || cellIndex === onceki) continue;
    onceki = cellIndex;
    kareyeYuru(cellIndex);
  }
});
boardEl.addEventListener('pointerdown', (e) => { sonNokta = { x: e.clientX, y: e.clientY }; });

boardEl.addEventListener('pointerup', endDrag);
boardEl.addEventListener('pointercancel', endDrag);
boardEl.addEventListener('pointerleave', () => {
  if (drag) endDrag();
});

/* `ikon` perdenin DURUMUNU anlatiyor: bitti / tamam / rekor / sure /
   kaza / kasa / seviye. Varsayilani 'bitti' - cagiran taraf bir sey
   soylemezse perde yine aciliyor, sadece notr ikonla. */
function showOverlay(title, text, buttonLabel, action, ikon = 'bitti') {
  overlayIkon.className = `overlay-ikon ik-${ikon}`;
  overlayTitle.textContent = title;
  overlayText.innerHTML = mhHtml(text);
  overlayBtn.textContent = buttonLabel;
  overlayBtn.onclick = () => {
    haptic.tap();
    action();
  };
  overlayEl.hidden = false;
}

function hideOverlay() {
  overlayEl.hidden = true;
}
