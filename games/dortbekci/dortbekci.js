import { initTelegram, haptic, showBackButton, backToHubOnResume } from '../../js/tg.js?v331';
import { submitScore, getBest, clearState, settleAbandonedRun } from '../../js/store.js?v331';
import { registerTexts, t, applyStaticTexts, mhHtml } from '../../js/i18n-hook.js?v331';
import { yarimBirakmaOnayi } from '../../js/onay.js?v331';
import { HARITA, EN, BOY } from './labirent.mjs?v331';
/* BUTUN KURALLAR logic.mjs'te (orijinal Pac-Man kurallari, kaynak The
   Pac-Man Dossier). Bu dosya yalnizca girdiyi verir, olaylari ses /
   titresim / ekrana cevirir ve cizer. Test (test-dortbekci.mjs) ayni
   motoru calistirir; kopya kural TUTULMAZ. */
import { YONLER, adim, yeniOyun as motorYeni, surekli, gecilir as gecilirMi } from './logic.mjs?v331';

const GAME_ID = 'dortbekci';
const POINTS_DIVISOR = 30;           /* sunucuyla ayni (bot/worker.js OYUN_ODEME) */
const FLAS_MS = 200;                 /* korku bitmeden yanip sonme yari periyodu */

registerTexts(GAME_ID, {
  title: 'Dört Bekçi',
  subtitle: 'Korları topla, bekçilerden kaç',
  score: 'SKOR',
  best: 'REKOR',
  can: 'CAN',
  newGame: 'Yeni oyun',
  backToHub: "Hub'a dön",
  hint: 'Parmağını kaydırarak yön ver.',
  gameOver: 'Yakalandın',
  kazandin: 'Mağara temizlendi!',
  playAgain: 'Yeniden oyna',
  yourScore: 'Skorun: {score}',
  newRecord: 'Yeni rekor!',
  earnedPoints: '+{points} $MH kazandın.',
  basla: 'Başlamak için dokun',
  devam: 'Devam etmek için dokun',
  seviye: 'Seviye {n}',
});

const tuval = document.getElementById('tuval');
const ctx = tuval.getContext('2d');
const skorEl = document.getElementById('score');
const canEl = document.getElementById('can');
const bestEl = document.getElementById('best');
const perde = document.getElementById('overlay');
const perdeBaslik = document.getElementById('overlay-title');
const perdeMetin = document.getElementById('overlay-text');
const perdeBtn = document.getElementById('overlay-btn');
const perdeIkon = document.getElementById('overlay-ikon');

let K = 0, OX = 0, OY = 0;      /* kare boyu ve tuval icindeki kayma */
let d = null;                    /* motor durumu (logic.mjs) */
let rekor = 0;
let basladi = false, durdu = false;
let sonKare = 0;
let yazilar = [];                /* ucusan puan yazilari: {x, y, metin, bitis} */
let sabitKatman = null;          /* zemin + duvarlar + kapi; olculer degisince yenilenir */
let sabitBeyaz = null;           /* ayni katman, BEYAZ duvarlarla (seviye sonu yanip sonmesi) */
/* Canlandirma: oyun motoru bu sure boyunca durur.
     bekci  - bekci yenince kisa donma, puan ortada (orijinal ~1 sn)
     olum   - ejderha donup kuculerek kaybolur, bekciler gizlenir
     bitti  - ayni canlandirma, sonunda oyun sonu perdesi
     seviye - bos labirent beyaz-mavi yanip soner */
let anim = null;
let yuruAdim = 0;                /* ejderhanin yurudugu yol (zipla/kanat ritmi) */

const gorseller = {};
const korkmusGorsel = {};
const flasGorsel = {};
for (const ad of ['ejderha', 'golem', 'orumcek', 'yarasa', 'imp']) {
  const g = new Image();
  g.onload = () => {
    if (ad === 'ejderha') return;
    korkmusGorsel[ad] = korkmusHali(g);
    flasGorsel[ad] = beyazlat(korkmusGorsel[ad]);
  };
  g.src = `assets/${ad}-48.webp?v292`;
  gorseller[ad] = g;
}

function korkmusHali(img) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0);
  const veri = x.getImageData(0, 0, c.width, c.height);
  const p = veri.data;
  const a = (185 * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
  const H = [
    0.213 + cs * 0.787 - sn * 0.213, 0.715 - cs * 0.715 - sn * 0.715, 0.072 - cs * 0.072 + sn * 0.928,
    0.213 - cs * 0.213 + sn * 0.143, 0.715 + cs * 0.285 + sn * 0.140, 0.072 - cs * 0.072 - sn * 0.283,
    0.213 - cs * 0.213 - sn * 0.787, 0.715 - cs * 0.715 + sn * 0.715, 0.072 + cs * 0.928 + sn * 0.072,
  ];
  const s = 1.6;
  const S = [
    0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s,
    0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s,
    0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s,
  ];
  const kis = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let i = 0; i < p.length; i += 4) {
    let r = p[i], g = p[i + 1], b = p[i + 2];
    let r1 = kis(H[0] * r + H[1] * g + H[2] * b);
    let g1 = kis(H[3] * r + H[4] * g + H[5] * b);
    let b1 = kis(H[6] * r + H[7] * g + H[8] * b);
    r = kis(S[0] * r1 + S[1] * g1 + S[2] * b1);
    g = kis(S[3] * r1 + S[4] * g1 + S[5] * b1);
    b = kis(S[6] * r1 + S[7] * g1 + S[8] * b1);
    p[i] = r * 0.85; p[i + 1] = g * 0.85; p[i + 2] = b * 0.85;
  }
  x.putImageData(veri, 0, 0);
  return c;
}

/* Korkunun sonunda bekci BEYAZA yanip soner (orijinaldeki gibi). Eskiden
   seffaflasiyordu; koyu zeminde "kayboluyor" gibi okunuyordu. */
function beyazlat(kaynak) {
  const c = document.createElement('canvas');
  c.width = kaynak.width; c.height = kaynak.height;
  const x = c.getContext('2d');
  x.drawImage(kaynak, 0, 0);
  x.globalCompositeOperation = 'source-atop';
  x.fillStyle = 'rgba(255, 255, 255, 0.78)';
  x.fillRect(0, 0, c.width, c.height);
  return c;
}

initTelegram();
applyStaticTexts();
showBackButton(eveDon);
backToHubOnResume();
/* SES YOK (21 Kasim, Volkan: "oyunda ses istemiyorum"). Ses dosyasi
   yuklenmiyor, ses ac/kapa dugmesi de gosterilmiyor; titresim kaliyor. */
document.addEventListener('langchange', () => applyStaticTexts());

document.getElementById('back-link').addEventListener('click', (e) => { e.preventDefault(); eveDon(); });
document.getElementById('new-game').addEventListener('click', () => { haptic.tap(); yeniOyun(); });
perdeBtn.addEventListener('click', () => { haptic.tap(); yeniOyun(); });

/* KONTROL: parmak kaydirma. Yon "istek" olarak motora gider; motor geri
   donusu HER AN, dik donusu kavsaga ceyrek kare kala/gecince uygular. */
let dokunBas = null;
const yonVer = (y) => { if (d && !d.bitti) d.oyuncu.istek = y; };
tuval.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!basladi && d && !d.bitti) basladi = true;
  dokunBas = { x: e.clientX, y: e.clientY };
});
tuval.addEventListener('pointermove', (e) => {
  /* Parmak kalkmadan da yon degissin: kaydirma 18 px'i gecince hemen. */
  if (!dokunBas) return;
  const dx = e.clientX - dokunBas.x, dy = e.clientY - dokunBas.y;
  if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
  yonVer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? YONLER[3] : YONLER[1]) : (dy > 0 ? YONLER[2] : YONLER[0]));
  dokunBas = { x: e.clientX, y: e.clientY };
});
const birak = () => { dokunBas = null; };
tuval.addEventListener('pointerup', birak);
tuval.addEventListener('pointercancel', birak);
document.addEventListener('keydown', (e) => {
  const m = { ArrowUp: 0, ArrowLeft: 1, ArrowDown: 2, ArrowRight: 3 }[e.code];
  if (m === undefined) return;
  e.preventDefault();
  if (!basladi && d && !d.bitti) basladi = true;
  yonVer(YONLER[m]);
});

/* Gelistirme kancasi: YALNIZCA localhost'ta. Tarayici testleri motor
   durumuna (korku, gozler, meyve) dogrudan erisip cizimi sinayabilsin.
   Yayindaki adreste (github.io / Telegram) bu satir hicbir sey yapmaz. */
if (location.hostname === 'localhost') window.__dortbekci = () => d;

/* Telegram arka plana atilinca ciz dongusu durur; geri donuste oyun
   kaldigi yerden HEMEN akiyordu ve oyuncu ekrana bakmadan yakalanabiliyordu.
   Olumden sonraki gibi "dokun, basla" seridinde beklesin. */
document.addEventListener('visibilitychange', () => {
  if (document.hidden && d && !d.bitti && !anim) basladi = false;
});

addEventListener('resize', olcule);
olcule();
getBest(GAME_ID).then((b) => { rekor = b || 0; bestEl.textContent = rekor; });
yeniOyun();
requestAnimationFrame(dongu);

async function eveDon() {
  if (d && !d.bitti && basladi && d.skor > 0) {
    durdu = true;
    const cik = await yarimBirakmaOnayi(t);
    durdu = false;
    if (!cik) { sonKare = performance.now(); return; }
    await settleAbandonedRun(GAME_ID, d.skor, Math.floor(d.skor / POINTS_DIVISOR));
  }
  window.location.href = '../../index.html';
}

function olcule() {
  /* clientWidth/Height: getBoundingClientRect .cerceveli'nin 14 px'lik
     border-image'ini de olcuyor ve tuval saga kayiyordu. */
  const alan = tuval.parentElement;
  const g = Math.max(220, alan.clientWidth);
  const y = Math.max(260, alan.clientHeight);
  K = Math.floor(Math.min(g / EN, y / BOY));
  OX = Math.round((g - K * EN) / 2);
  OY = Math.round((y - K * BOY) / 2);
  /* Tavan 2,5 (Coin Drop ve Wheel Rush ile ayni). */
  const o = Math.min(2.5, devicePixelRatio || 1);
  tuval.width = Math.round(g * o);
  tuval.height = Math.round(y * o);
  tuval.style.width = g + 'px';
  tuval.style.height = y + 'px';
  ctx.setTransform(o, 0, 0, o, 0, 0);
  sabitKatman = null; sabitBeyaz = null;
}

function yeniOyun() {
  d = motorYeni();
  basladi = false; durdu = false;
  yazilar = []; anim = null; yuruAdim = 0;
  clearState(GAME_ID);
  perde.hidden = true;
  yaz();
  sonKare = performance.now();
}

function yaz() {
  skorEl.textContent = d.skor;
  canEl.textContent = d.can;
}

/* ---------- dongu ---------- */
function dongu(simdi) {
  const dt = Math.min(48, simdi - sonKare) / 16.6667;
  sonKare = simdi;
  if (anim && simdi >= anim.bitis) animBitti();
  if (d && !d.bitti && !durdu && basladi && !anim) {
    const once = surekli(d.oyuncu);
    const olaylar = adim(d, dt);
    const sonra = surekli(d.oyuncu);
    const dx = Math.abs(sonra.x - once.x);
    const yol = Math.hypot(Math.min(dx, EN - dx), sonra.y - once.y);
    if (yol < 1) yuruAdim += yol;            /* olum/seviye sicramasi sayilmaz */
    olaylariIsle(olaylar, simdi);
  }
  ciz(simdi);
  requestAnimationFrame(dongu);
}

function animBitti() {
  const tur = anim.tur;
  anim = null;
  if (tur === 'olum' || tur === 'seviye') basladi = false;
  if (tur === 'bitti') oyunBitti();
}

function olaylariIsle(olaylar, simdi) {
  if (!olaylar.length) return;
  for (const e of olaylar) {
    switch (e.tur) {
      case 'yem': break;
      case 'buyuk': haptic.success(); break;
      case 'bekci':
        haptic.success();
        anim = { tur: 'bekci', bas: simdi, bitis: simdi + 550, x: e.x, y: e.y, puan: e.puan };
        yazilar.push({ x: e.x, y: e.y, metin: String(e.puan), bas: simdi, bitis: simdi + 1100 });
        break;
      case 'meyve':
        haptic.success();
        yazilar.push({ x: e.x, y: e.y, metin: String(e.puan), bas: simdi, bitis: simdi + 1400 });
        break;
      case 'ekCan': haptic.success(); break;
      case 'olum':
      case 'bitti':
        haptic.error();
        yazilar = [];
        anim = { tur: e.tur, bas: simdi, bitis: simdi + 1500, x: e.x, y: e.y };
        break;
      case 'seviye':
        haptic.success();
        yazilar = [];
        anim = { tur: 'seviye', bas: simdi, bitis: simdi + 1800 };
        break;
    }
  }
  yaz();
}

/* ---------- cizim ---------- */
const duvarMi = (tx, ty) => HARITA[ty]?.[tx] === '#';

/* DUVARLAR — BIRLESIK HATLAR, AYRI KARELER DEGIL.

   Once her duvar karesi kendi basina, 1 piksel bosluk birakilarak
   doldurulmus bir kare olarak ciziliyordu. Sonuc labirent degil
   DAMA TAHTASI gibi duruyordu: koridorlarin nerede bittigi
   okunmuyordu ve oyun ucuz goruyordu.

   Gercek Pac-Man duvari doldurmaz, SINIRINI cizer: duvar kutlesinin
   disa bakan kenarlari boyunca tek bir parlak hat gider ve koseler
   yuvarlaktir. Burada yapilan da bu, ve hicbir gorsel dosyasi
   gerekmiyor - yalnizca komsuluk bilgisi:

     - Bir kenar, KOMSUSU DUVAR DEGILSE ciziliyor (yani dis sinir).
     - Komsusu duvarsa hat kutucuk kenarina kadar UZATILIYOR ki yan
       karenin hattiyla kesintisiz birlessin.
     - Iki komsu da bossa aradaki kose YUVARLATILIYOR (dis kose).
     - Iki komsu duvar ama CAPRAZ komsu bossa, ic kose yuvarlatiliyor;
       bunlar koridor aglarinin donus noktalari.

   Her yay tek bir kenarin sorumlulugunda: ust kenar ust iki koseyi,
   alt kenar alt iki koseyi ciziyor. Yoksa her kose iki kez cizilir ve
   hat o noktalarda kalinlasir. */
function duvarlariCiz(c, renk = '#4a74d8') {
  const ic = Math.max(1.2, K * 0.2);          /* hattin kutucuk kenarina uzakligi */
  const r = Math.min(ic * 1.7, K * 0.3);      /* kose yaricapi */

  c.strokeStyle = renk;
  c.lineWidth = Math.max(1.3, K * 0.1);
  c.lineCap = 'round';
  c.lineJoin = 'round';

  for (let ty = 0; ty < BOY; ty++) {
    for (let tx = 0; tx < EN; tx++) {
      if (!duvarMi(tx, ty)) continue;
      const px = OX + tx * K, py = OY + ty * K;
      const U = duvarMi(tx, ty - 1), D = duvarMi(tx, ty + 1);
      const L = duvarMi(tx - 1, ty), R = duvarMi(tx + 1, ty);
      const x0 = px + ic, x1 = px + K - ic, y0 = py + ic, y1 = py + K - ic;

      c.beginPath();

      if (!U) {
        c.moveTo(L ? px : x0 + r, y0);
        c.lineTo(R ? px + K : x1 - r, y0);
        if (!L) { c.moveTo(x0 + r, y0); c.quadraticCurveTo(x0, y0, x0, y0 + r); }
        if (!R) { c.moveTo(x1 - r, y0); c.quadraticCurveTo(x1, y0, x1, y0 + r); }
      }
      if (!D) {
        c.moveTo(L ? px : x0 + r, y1);
        c.lineTo(R ? px + K : x1 - r, y1);
        if (!L) { c.moveTo(x0 + r, y1); c.quadraticCurveTo(x0, y1, x0, y1 - r); }
        if (!R) { c.moveTo(x1 - r, y1); c.quadraticCurveTo(x1, y1, x1, y1 - r); }
      }
      if (!L) {
        c.moveTo(x0, U ? py : y0 + r);
        c.lineTo(x0, D ? py + K : y1 - r);
      }
      if (!R) {
        c.moveTo(x1, U ? py : y0 + r);
        c.lineTo(x1, D ? py + K : y1 - r);
      }

      /* Ic koseler: iki komsu duvar, capraz komsu bos. Hat kutucugun
         KOSESINDEN donuyor, boylece iki koridor birlesiyor. */
      if (U && L && !duvarMi(tx - 1, ty - 1)) { c.moveTo(px, y0); c.quadraticCurveTo(x0, y0, x0, py); }
      if (U && R && !duvarMi(tx + 1, ty - 1)) { c.moveTo(px + K, y0); c.quadraticCurveTo(x1, y0, x1, py); }
      if (D && L && !duvarMi(tx - 1, ty + 1)) { c.moveTo(px, y1); c.quadraticCurveTo(x0, y1, x0, py + K); }
      if (D && R && !duvarMi(tx + 1, ty + 1)) { c.moveTo(px + K, y1); c.quadraticCurveTo(x1, y1, x1, py + K); }

      c.stroke();
    }
  }
}

/* SABIT KATMAN: zemin, duvarlar ve kapi hicbir karede degismiyor.
   Eskiden her karede ~250 duvar karesinin hatlari bastan ciziliyordu.
   Bir kez ayri tuvale cizilir, her karede tek drawImage. */
function sabitKur(renk) {
  const k = document.createElement('canvas');
  k.width = tuval.width; k.height = tuval.height;
  const c = k.getContext('2d');
  const g = parseFloat(tuval.style.width), y = parseFloat(tuval.style.height);
  c.setTransform(tuval.width / g, 0, 0, tuval.height / y, 0, 0);
  c.fillStyle = '#080a12';
  c.fillRect(0, 0, g, y);
  duvarlariCiz(c, renk);
  c.fillStyle = '#6f7fa8';
  for (let ty = 0; ty < BOY; ty++) for (let tx = 0; tx < EN; tx++) {
    if (HARITA[ty][tx] === '-') c.fillRect(OX + tx * K + 1, OY + ty * K + K / 2 - 2, K - 2, 3);
  }
  return k;
}
function sabitCiz(beyaz = false) {
  if (!sabitKatman) sabitKatman = sabitKur('#4a74d8');
  if (beyaz && !sabitBeyaz) sabitBeyaz = sabitKur('#f2f4ff');
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(beyaz ? sabitBeyaz : sabitKatman, 0, 0);
  ctx.restore();
}

/* Meyve: gorsel dosyasi yok, ilkel sekillerle. Seviyeye gore tur. */
const MEYVE_RENK = {
  kiraz: '#e0283c', cilek: '#ee3b4b', seftali: '#f6a25a', elma: '#e2382e',
  uzum: '#8f5bd6', yildiz: '#f5d142', can: '#f2c230', anahtar: '#9fd3ff',
};
function meyveCiz(m, simdi) {
  /* Kaybolmadan 2 sn once yanip soner */
  if (m.kalanMs < 2000 && Math.floor(simdi / 150) % 2) return;
  meyveSekil(m.ad, OX + m.x * K + K / 2, OY + m.y * K + K / 2, K * 0.42);
}
function meyveSekil(ad, cx, cy, r) {
  const m = { ad };
  ctx.save();
  ctx.fillStyle = MEYVE_RENK[m.ad] || '#e0283c';
  ctx.strokeStyle = '#3f8f3a'; ctx.lineWidth = Math.max(1, K * 0.08); ctx.lineCap = 'round';
  if (m.ad === 'kiraz') {
    ctx.beginPath(); ctx.moveTo(cx - r * 0.45, cy + r * 0.2); ctx.quadraticCurveTo(cx, cy - r, cx + r * 0.5, cy - r * 0.9);
    ctx.moveTo(cx + r * 0.4, cy + r * 0.3); ctx.quadraticCurveTo(cx + r * 0.3, cy - r * 0.3, cx + r * 0.5, cy - r * 0.9); ctx.stroke();
    for (const [ox, oy] of [[-0.45, 0.35], [0.4, 0.45]]) {
      ctx.beginPath(); ctx.arc(cx + ox * r, cy + oy * r, r * 0.42, 0, 7); ctx.fill();
    }
  } else if (m.ad === 'uzum') {
    for (const [ox, oy] of [[-0.35, -0.2], [0.35, -0.2], [0, 0.15], [-0.35, 0.5], [0.35, 0.5], [0, 0.85]]) {
      ctx.beginPath(); ctx.arc(cx + ox * r, cy + oy * r - r * 0.2, r * 0.3, 0, 7); ctx.fill();
    }
  } else {
    ctx.beginPath(); ctx.arc(cx, cy + r * 0.1, r * 0.78, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx, cy - r * 0.6); ctx.lineTo(cx + r * 0.15, cy - r * 1.0); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.arc(cx - r * 0.2, cy - r * 0.05, r * 0.14, 0, 7); ctx.fill();
  ctx.restore();
}

/* Yenen bekcinin gozleri: yalnizca iki goz, gittigi yone bakar. */
function gozCiz(px, py, yon) {
  const r = K * 0.22, ara = K * 0.26, bak = K * 0.08;
  for (const s of [-1, 1]) {
    const gx = px + s * ara, gy = py - K * 0.05;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(gx, gy, r * 0.85, r, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#2b48c9';
    ctx.beginPath(); ctx.arc(gx + yon.x * bak, gy + yon.y * bak, r * 0.5, 0, 7); ctx.fill();
  }
}

function ciz(simdi) {
  const g = parseFloat(tuval.style.width), y = parseFloat(tuval.style.height);
  const seviyeAnim = anim?.tur === 'seviye';
  const olumAnim = anim?.tur === 'olum' || anim?.tur === 'bitti';
  /* Seviye sonu: bos labirent 4 kez beyaz-mavi yanip soner (orijinal). */
  sabitCiz(seviyeAnim && Math.floor((simdi - anim.bas) / 220) % 2 === 1);
  if (!d) return;

  /* yemler (seviye sonunda labirent bos gorunur) */
  if (!seviyeAnim) {
    for (let ty = 0; ty < BOY; ty++) {
      for (let tx = 0; tx < EN; tx++) {
        const h = d.harita[ty][tx];
        if (h !== '.' && h !== 'o') continue;
        const px = OX + tx * K + K / 2, py = OY + ty * K + K / 2;
        if (h === '.') {
          ctx.fillStyle = '#f0c879';
          ctx.beginPath(); ctx.arc(px, py, Math.max(1.4, K * 0.11), 0, 7); ctx.fill();
        } else if (Math.floor(simdi / 230) % 2 || !basladi) {
          /* buyuk yem orijinaldeki gibi yanip soner */
          ctx.fillStyle = '#ffd98a';
          ctx.beginPath(); ctx.arc(px, py, K * 0.32, 0, 7); ctx.fill();
        }
      }
    }
  }

  if (d.meyve && !anim) meyveCiz(d.meyve, simdi);

  const konum = (v) => {
    const s = surekli(v);
    return { px: OX + s.x * K + K / 2, py: OY + s.y * K + K / 2 };
  };
  const boy = K * 1.5;
  const flasla = d.korkuKalan > 0 && d.korkuKalan < d.ayar.flas * 2 * FLAS_MS
    && Math.floor(d.korkuKalan / FLAS_MS) % 2 === 1;

  /* --- bekciler: olum ve seviye canlandirmasinda gizli (orijinal) --- */
  if (!olumAnim && !seviyeAnim) {
    d.bekciler.forEach((b, i) => {
      if ((b.durum === 'goz' || b.durum === 'giriyor') && anim?.tur === 'bekci') return;  /* donmada yerinde puan var */
      const { px, py: py0 } = konum(b);
      /* Evde asagi yukari sallanir; disarida hafifce suzulur. */
      const faz = i * 1.7;
      const py = py0 + (b.durum === 'ev' ? Math.sin(simdi / 170 + faz) * K * 0.22
        : Math.sin(simdi / 120 + faz) * K * 0.05);
      if (b.durum === 'goz' || b.durum === 'giriyor') { gozCiz(px, py, b.yon); return; }
      let gr = gorseller[b.id];
      if (b.korkmus) gr = (flasla ? flasGorsel[b.id] : korkmusGorsel[b.id]) || gr;
      if (gr && (gr.width || gr.naturalWidth)) ctx.drawImage(gr, px - boy / 2, py - boy / 2, boy, boy);
    });
  }

  /* --- ejderha --- */
  const gr = gorseller.ejderha;
  if (gr?.complete && gr.naturalWidth && !seviyeAnim) {
    ctx.save();
    if (olumAnim) {
      /* Yakalanma: kisa donma, sonra donerek kuculup kaybolur. */
      const t = Math.min(1, Math.max(0, (simdi - anim.bas - 250) / 1100));
      ctx.translate(OX + anim.x * K + K / 2, OY + anim.y * K + K / 2);
      ctx.rotate(t * Math.PI * 4);
      ctx.scale(1 - t * 0.95, 1 - t * 0.95);
      ctx.globalAlpha = 1 - t * t;
    } else {
      const { px, py } = konum(d.oyuncu);
      const o = d.oyuncu;
      const hareketli = basladi && !anim && !d.bitti
        && (o.ilerleme > 0 || gecilirMi(o.x + o.yon.x, o.y + o.yon.y));
      /* Yurume: her karede bir kez zipla, kanatlar esner; gidilen yone egil. */
      const ritim = yuruAdim * Math.PI;
      const zipla = hareketli ? -Math.abs(Math.sin(ritim)) * K * 0.14 : Math.sin(simdi / 420) * K * 0.03;
      const egim = hareketli ? o.yon.x * 0.16 : 0;
      const en = hareketli ? 1 + Math.sin(ritim * 2) * 0.06 : 1;
      const dikey = hareketli && o.yon.y !== 0;
      ctx.translate(px, py + zipla);
      ctx.rotate(egim);
      ctx.scale(en * (dikey ? 0.94 : 1), dikey ? 1.06 : 1);
    }
    ctx.drawImage(gr, -boy / 2, -boy / 2, boy, boy);
    ctx.restore();
  }

  /* --- ucusan puan yazilari (yukari suzulerek soner) --- */
  yazilar = yazilar.filter((w) => w.bitis > simdi);
  ctx.textAlign = 'center';
  for (const w of yazilar) {
    const t = (simdi - (w.bas || simdi)) / (w.bitis - (w.bas || simdi));
    ctx.globalAlpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
    ctx.font = `800 ${Math.max(10, K * 0.7)}px system-ui, sans-serif`;
    const wx = OX + w.x * K + K / 2, wy = OY + w.y * K - K * 0.35 - t * K * 0.8;
    /* Koyu kenarlik: yazi ejderhanin ya da duvarin ustune binse de okunsun */
    ctx.lineWidth = Math.max(2.5, K * 0.22); ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(8, 10, 18, 0.92)';
    ctx.strokeText(w.metin, wx, wy);
    ctx.fillStyle = '#7fe0ff';
    ctx.fillText(w.metin, wx, wy);
  }
  ctx.globalAlpha = 1;

  /* --- alt serit: yedek canlar (kucuk ejderhalar) ve seviye meyvesi --- */
  const altY = OY + BOY * K;
  const bosluk = y - altY;
  if (bosluk >= K) {
    const ik = Math.min(K * 1.15, bosluk - 4);
    const cy = altY + Math.min(bosluk / 2, ik * 0.75);
    const yedek = Math.max(0, d.can - 1);
    if (gr?.complete && gr.naturalWidth) {
      for (let i = 0; i < Math.min(yedek, 6); i++) ctx.drawImage(gr, OX + i * ik * 1.05, cy - ik / 2, ik, ik);
    }
    meyveSekil(d.ayar.meyve.ad, OX + EN * K - ik / 2, cy, ik * 0.4);
  }

  if (!basladi && !d.bitti && !anim) {
    /* Seridi bekci evinin ALTINA koy (orijinaldeki "READY!" yeri);
       ortada durunca evdeki bekcileri ortuyordu. */
    const sy = OY + 13.2 * K;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, sy, g, 50);
    ctx.fillStyle = '#ffd98a';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.fillText(t('seviye', { n: d.seviye }), g / 2, sy + 20);
    ctx.fillStyle = '#fff';
    ctx.font = '600 14px system-ui, sans-serif';
    /* Seviyenin ortasinda (olum ya da arka plandan donus) "devam" der. */
    ctx.fillText(t(d.yenenYem > 0 ? 'devam' : 'basla'), g / 2, sy + 39);
  }
}

/* ---------- bitis ---------- */
async function oyunBitti() {
  const skor = d.skor;
  const kendi = t('yourScore', { score: skor });
  perdeBaslik.textContent = t('gameOver');
  perdeMetin.textContent = kendi;
  perdeBtn.textContent = t('playAgain');
  perdeIkon.className = 'overlay-ikon ik-bitti';
  perde.hidden = false;

  const sonuc = await submitScore(GAME_ID, skor, Math.floor(skor / POINTS_DIVISOR));
  rekor = sonuc.best;
  bestEl.textContent = rekor;
  const { earned } = await sonuc.odeme;
  const satirlar = [kendi];
  if (sonuc.isRecord) satirlar.push(t('newRecord'));
  if (earned > 0) satirlar.push(t('earnedPoints', { points: earned }));
  if (!perde.hidden && satirlar.length > 1) perdeMetin.innerHTML = mhHtml(satirlar.join(' · '));
}
