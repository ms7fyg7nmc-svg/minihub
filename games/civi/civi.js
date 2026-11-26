/* SANSLI CIVILER - top civilerin arasindan dusuyor, dustugu kova odulu
   veriyor (plinko). 26 Kasim 2026'da bastan yazildi.

   OYUN NEDEN DURUST

   Topun yolu GERCEKTEN rastgele: 12 sıranın her birinde yazi-tura
   atiliyor (oran.js tur()) ve top o yone sapiyor. Hicbir yerde "sonucu
   once sec, topu oraya surukle" yok; animasyon atilan zarlari TAKIP
   ediyor. Kova dagilimi 12 adimlik binom dagiliminin kendisi ve
   `node test-sans.mjs` bunu dogruluyor.

   PARA

   Bahis FIS ile (js/fis.js). Fis $MH ile alinabiliyor ama hicbir yoldan
   $MH'ye geri donmuyor - kazanilan fis yalnizca bu iki oyunda gecer.

   GEOMETRI (klasik plinko)

   r. sirada r+3 civi var: en ustte 3, en altta 14. Top ilk sirada
   ortadaki civiye vuruyor; her vurusta yarim adim saga ya da sola
   kayiyor. 12 vurustan sonra x = (saga sayisi - 6) adim; 13 kova tam
   alt siradaki 14 civinin ARALARINA oturuyor. Eski cizimde tepede tek
   civi vardi ve kovalar civi sirasiyla hizali degildi. */

import { initTelegram, haptic, showBackButton, backToHubOnResume } from '../../js/tg.js?v332';
import { registerTexts, t, applyStaticTexts, locale } from '../../js/i18n-hook.js?v332';
import { SFX, soundToggleHtml, mountSoundToggle } from '../../js/audio.js?v332';
import {
  fisHazirla, fisOku, fisEkle, bahisAl, kasaBagla, kasaHtml, dukkanAc, fisDegisince, BAHISLER,
} from '../../js/fis.js?v332';
import { SATIR, CARPAN, tur as turAt } from './oran.js?v332';

const GAME_ID = 'civi';

/* Tahta arka plani (26 Kasim 2026, Scenario - FLUX.2 Klein, 1 CU):
   altin art-deco cerceveli lacivert kadife. Yuklenince sabit katman
   yeniden kuruluyor; yuklenmezse eski kodla cizilen zemin kaliyor. */
const tahta = new Image();
tahta.onload = () => { sabitKatman = null; };
tahta.src = 'assets/tahta.webp?v332';
const REKOR_ANAHTAR = 'mh_civi_rekor';

/* Zamanlama (ms): ilk dusus, cividen civiye, son cividen kovaya. */
const ILK_SURE = 260;
const SATIR_SURE = 112;
const SON_SURE = 170;
const TOPLAM_SURE = ILK_SURE + (SATIR - 1) * SATIR_SURE + SON_SURE;
/* Ayni anda havada en cok kac top (hizli dokunusta kilitlenmesin). */
const EN_COK_TOP = 24;

/* Kova renkleri: ortadan kenara soguktan sicaga. */
const KOVA_RENK = [
  '#ff4d4d', '#ff7a3d', '#ffab2e', '#ffd54a', '#9fd36a',
  '#4ecb8b', '#3f8fd4', '#4ecb8b', '#9fd36a', '#ffd54a',
  '#ffab2e', '#ff7a3d', '#ff4d4d',
];

registerTexts(GAME_ID, {
  title: 'Şanslı Çiviler',
  subtitle: 'Topu bırak, kovayı bekle',
  best: 'EN BÜYÜK',
  bet: 'BAHİS',
  drop: 'Bırak',
  backToHub: "Hub'a dön",
  hint: 'Bahsini seç, topu bırak. Her sıra bir yazı-tura.',
  son: 'Son atışlar',
  fairTitle: 'Nasıl çalışıyor?',
  fairText: 'Top 12 sıranın her birinde adil bir yazı-tura atıyor: 4096 eşit olasılıklı yol. Sonuç önceden seçilmiyor — ekranda gördüğün sekmeler gerçek. Uzun vadede geri ödeme %96,8.',
  ok: 'Tamam',
});

/* ---------- ekran ogeleri ---------- */

const tuval = document.getElementById('tuval');
const ctx = tuval.getContext('2d');
const rekorEl = document.getElementById('best');
const gecmisEl = document.getElementById('gecmis');
const birakBtn = document.getElementById('drop');
const bahisSerit = document.getElementById('bets');
const perde = document.getElementById('overlay');
const perdeBaslik = document.getElementById('overlay-title');
const perdeMetin = document.getElementById('overlay-text');
const perdeBtn = document.getElementById('overlay-btn');
const perdeIkon = document.getElementById('overlay-ikon');

/* ---------- durum ---------- */

let G = 0, Y = 0, cx = 0;            /* tuval CSS olculeri, orta */
let adim = 0, satirY = 0, ust = 0;    /* civi araligi, sira araligi, ilk sira y */
let pinR = 3, topR = 6, kovaUst = 0, kovaYuk = 0, kovaEn = 0;
let bahis = BAHISLER[1];
let rekor = 0;
let hazir = false;                    /* fis kasasi yuklenmeden bahis yok */
let toplar = [];
let gecmis = [];
const civiIsik = new Map();           /* "r,k" -> parlama bitis zamani */
const kovaVurus = new Map();          /* kova -> vurus zamani */
let yazilar = [];                     /* kovanin ustunde yukselen "+kazanc" */
let jetonlar = [];                    /* buyuk kazancta sacilan jetonlar */
let sabitKatman = null;               /* zemin + civiler (bkz. sabitCiz) */
let etiketBoyu = 12;                  /* kova yazisinin sigdigi punto */

/* ---------- kurulum ---------- */

initTelegram();
applyStaticTexts();
showBackButton(eveDon);
backToHubOnResume();
document.querySelector('.head-right').insertAdjacentHTML('afterbegin', soundToggleHtml());
mountSoundToggle(document.getElementById('sound-toggle'));
document.getElementById('scores').insertAdjacentHTML('afterbegin', kasaHtml());

rekor = rekorOku();
rekorEl.textContent = sayi(rekor);

bahisleriCiz();
birakBtn.disabled = true;
document.getElementById('back-link').addEventListener('click', (e) => { e.preventDefault(); eveDon(); });
birakBtn.addEventListener('click', birak);
tuval.addEventListener('pointerdown', (e) => { e.preventDefault(); birak(); });
perdeBtn.addEventListener('click', () => { haptic.tap(); perde.hidden = true; });
document.getElementById('fair').addEventListener('click', () => {
  haptic.tap();
  perdeIkon.className = 'overlay-ikon ik-kasa';
  perdeBaslik.textContent = t('fairTitle');
  perdeMetin.textContent = t('fairText');
  perdeBtn.textContent = t('ok');
  perde.hidden = false;
});
document.addEventListener('langchange', () => { applyStaticTexts(); bahisleriCiz(); sabitKatman = null; });

/* Havadaki toplarin kazanci kaybolmasin: bahis birakinca dustu, sonuc
   zaten atildi. Hub'a donus, uygulamayi kapatma ya da arka plana atma
   (animasyon durur, uzun donuste sayfa hub'a yonlenir) aninda indir. */
document.addEventListener('visibilitychange', () => { if (document.hidden) havadakileriIndir(); });
addEventListener('pagehide', havadakileriIndir);

addEventListener('resize', olcule);
if (window.ResizeObserver) new ResizeObserver(olcule).observe(tuval.parentElement);
olcule();
requestAnimationFrame(dongu);

fisHazirla().then(() => {
  hazir = true;
  kasaBagla();
  fisDegisince(bahisleriTazele);
  bahisleriTazele();
  birakBtn.disabled = false;
});

function eveDon() {
  havadakileriIndir();
  window.location.href = '../../index.html';
}

function rekorOku() {
  try {
    const n = Math.floor(Number(localStorage.getItem(REKOR_ANAHTAR)));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

function rekorYaz(n) {
  try { localStorage.setItem(REKOR_ANAHTAR, String(n)); } catch { /* gizli pencere */ }
}

function sayi(n) {
  return Number(n || 0).toLocaleString(locale());
}

function carpanYazi(m) {
  return `${m.toLocaleString(locale(), { maximumFractionDigits: 1 })}×`;
}

/* ---------- olculer ---------- */

function olcule() {
  const alan = tuval.parentElement;
  G = Math.max(220, alan.clientWidth);
  Y = Math.max(260, alan.clientHeight);
  const o = Math.min(2.5, devicePixelRatio || 1);
  tuval.width = Math.round(G * o);
  tuval.height = Math.round(Y * o);
  tuval.style.width = G + 'px';
  tuval.style.height = Y + 'px';
  ctx.setTransform(o, 0, 0, o, 0, 0);
  sabitKatman = null;

  /* Genislik: alt sirada 14 civi, uclari 13 adim aralikli + pay. */
  /* Yan pay: tahta resmindeki altin cerceve cizgileri kenardan ~%8
     iceride; dis civiler cizginin ustune binmesin. */
  const pay = Math.max(10, G * 0.085);
  adim = (G - 2 * pay) / 13.6;
  /* Yukseklik: tepede topun bekledigi yer, 12 sira, kova, alt pay. */
  const hesapla = () => {
    kovaYuk = Math.max(22, Math.min(40, adim * 0.92));
    const kullan = Y - pay * 2 - kovaYuk - adim * 1.1;
    satirY = Math.min(adim * 1.02, kullan / (SATIR - 1 + 0.95));
  };
  hesapla();
  /* Alcak sahnede siralar fazla sikisirsa civi araligini da daralt:
     ucgen yassilasmasin. */
  if (satirY < adim * 0.72) {
    adim = satirY / 0.72;
    hesapla();
  }
  pinR = Math.max(2, Math.min(4.5, adim * 0.11));
  topR = Math.max(4, Math.min(8.5, adim * 0.25));
  kovaEn = adim * 0.9;
  cx = G / 2;
  const yukseklik = adim * 1.1 + (SATIR - 1) * satirY + satirY * 0.95 + kovaYuk;
  ust = (Y - yukseklik) / 2 + adim * 1.1;
  kovaUst = ust + (SATIR - 1) * satirY + satirY * 0.95;

  /* Kova yazisinin puntosu: en genis yazi ("0,5×") kovaya sigana kadar. */
  ctx.save();
  etiketBoyu = Math.min(13, kovaEn * 0.42);
  const enGenis = CARPAN.map(carpanYazi).reduce((a, b) => (b.length > a.length ? b : a));
  for (; etiketBoyu > 6; etiketBoyu -= 0.5) {
    ctx.font = `800 ${etiketBoyu}px system-ui, sans-serif`;
    if (ctx.measureText(enGenis).width <= kovaEn * 0.86) break;
  }
  ctx.restore();
}

const civiX = (r, k) => cx + (k - (r + 2) / 2) * adim;
const civiY = (r) => ust + r * satirY;
const kovaX = (k) => cx + (k - 6) * adim;

/* ---------- bahis ---------- */

function bahisleriCiz() {
  bahisSerit.innerHTML = '';
  for (const b of BAHISLER) {
    const d = document.createElement('button');
    d.type = 'button';
    d.className = 'bet';
    d.dataset.tutar = b;
    d.textContent = sayi(b);
    d.addEventListener('click', () => {
      bahis = b;
      haptic.tap();
      bahisleriTazele();
    });
    bahisSerit.appendChild(d);
  }
  bahisleriTazele();
}

function bahisleriTazele() {
  const kasa = fisOku();
  for (const d of bahisSerit.querySelectorAll('.bet')) {
    const b = Number(d.dataset.tutar);
    d.classList.toggle('secili', b === bahis);
    d.classList.toggle('yetersiz', kasa < b);
  }
}

/* ---------- tur ---------- */

function birak() {
  if (!hazir) return;
  if (toplar.length >= EN_COK_TOP) return;
  if (!bahisAl(bahis)) {
    haptic.error();
    dukkanAc({ bitti: true });
    return;
  }
  /* ISTE RASTGELELIK: 12 bagimsiz yazi-tura. Sonuc buradan cikiyor,
     baska hicbir yerden. Animasyon bu yolu takip ediyor. */
  const { yol, kova } = turAt();
  /* Her siradaki yatay konum (adim biriminde): s0 = 0, her vurusta +-0,5. */
  const s = [0];
  for (const saga of yol) s.push(s[s.length - 1] + (saga ? 0.5 : -0.5));
  toplar.push({ s, kova, bahis, bas: performance.now(), sonVurus: -1, iz: [] });
  SFX.coinDrop();
  haptic.tap('light');
}

function topIndi(top) {
  const carpan = CARPAN[top.kova];
  const kazanc = Math.round(top.bahis * carpan);
  if (kazanc > 0) fisEkle(kazanc);

  gecmis.unshift(carpan);
  if (gecmis.length > 14) gecmis.pop();
  gecmisCiz();

  kovaVurus.set(top.kova, performance.now());
  yazilar.push({
    x: kovaX(top.kova), y: kovaUst - 6, yas: 0,
    metin: `+${sayi(kazanc)}`, renk: carpan > 1 ? '#8ff0bd' : carpan === 1 ? '#e6e9f5' : '#b9bdd3',
  });

  if (kazanc > rekor) {
    rekor = kazanc;
    rekorEl.textContent = sayi(rekor);
    rekorYaz(rekor);
  }

  if (carpan >= 5) {
    jetonPatlat(kovaX(top.kova), kovaUst, carpan >= 15 ? 26 : 14);
    SFX.coinBig();
    haptic.success();
  } else if (carpan >= 1) {
    SFX.coin();
    haptic.tap('light');
  } else {
    SFX.place();
  }
}

function havadakileriIndir() {
  const hepsi = toplar;
  toplar = [];
  for (const top of hepsi) topIndi(top);
}

function gecmisCiz() {
  gecmisEl.innerHTML = '';
  for (const m of gecmis) {
    const el = document.createElement('span');
    el.className = `gec ${m >= 5 ? 'buyuk' : m >= 1 ? 'orta' : 'kotu'}`;
    el.textContent = carpanYazi(m);
    gecmisEl.appendChild(el);
  }
}

function jetonPatlat(x, y, adet) {
  for (let i = 0; i < adet; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
    const h = 140 + Math.random() * 220;
    jetonlar.push({
      x, y, vx: Math.cos(a) * h, vy: Math.sin(a) * h,
      r: 3 + Math.random() * 3, don: Math.random() * 6, yas: 0, omur: 0.9 + Math.random() * 0.5,
    });
  }
}

/* ---------- topun yolu ----------

   t ms sonra topun yeri. Uc parca: tepeden ilk civiye serbest dusus,
   cividen civiye zipla, son cividen kovaya. Top civinin USTUNE oturuyor
   (merkezler arasi civi + top yaricapi). */
function topYeri(top, t) {
  const otur = pinR + topR;
  if (t < ILK_SURE) {
    const p = t / ILK_SURE;
    return { x: cx, y: ust - adim * 1.0 + (adim * 1.0 - otur) * p * p, sira: -1 };
  }
  const t2 = t - ILK_SURE;
  const r = Math.floor(t2 / SATIR_SURE);
  if (r < SATIR - 1) {
    const p = (t2 % SATIR_SURE) / SATIR_SURE;
    const x0 = cx + top.s[r] * adim, x1 = cx + top.s[r + 1] * adim;
    const y0 = civiY(r) - otur, y1 = civiY(r + 1) - otur;
    return { x: x0 + (x1 - x0) * p, y: y0 + (y1 - y0) * p - satirY * 0.42 * 4 * p * (1 - p), sira: r };
  }
  const p = Math.min(1, (t2 - (SATIR - 1) * SATIR_SURE) / SON_SURE);
  const x0 = cx + top.s[SATIR - 1] * adim, x1 = kovaX(top.kova);
  const y0 = civiY(SATIR - 1) - otur, y1 = kovaUst + kovaYuk * 0.3;
  return { x: x0 + (x1 - x0) * p, y: y0 + (y1 - y0) * p * p - satirY * 0.3 * 4 * p * (1 - p), sira: SATIR - 1 };
}

/* ---------- dongu ---------- */

let sonKare = performance.now();

function dongu(simdi) {
  const dt = Math.min(0.05, (simdi - sonKare) / 1000);
  sonKare = simdi;

  ctx.clearRect(0, 0, G, Y);
  sabitCiz();
  civiIsiklariCiz(simdi);
  kovalariCiz(simdi);
  toplariIsleVeCiz(simdi);
  jetonlariCiz(dt);
  yazilariCiz(dt);
  requestAnimationFrame(dongu);
}

function toplariIsleVeCiz(simdi) {
  const kalan = [];
  for (const top of toplar) {
    const t = simdi - top.bas;
    if (t >= TOPLAM_SURE) { topIndi(top); continue; }
    kalan.push(top);
    const p = topYeri(top, t);

    /* Yeni civiye vurdu: civiyi parlat, tik sesi. */
    if (p.sira > top.sonVurus) {
      top.sonVurus = p.sira;
      const k = top.s[p.sira] + (p.sira + 2) / 2;
      civiIsik.set(`${p.sira},${Math.round(k)}`, simdi + 260);
    }

    top.iz.push({ x: p.x, y: p.y });
    if (top.iz.length > 6) top.iz.shift();
    for (let i = 0; i < top.iz.length - 1; i++) {
      const o = top.iz[i];
      const g = (i + 1) / top.iz.length;
      ctx.globalAlpha = g * 0.3;
      ctx.fillStyle = '#f5b942';
      ctx.beginPath();
      ctx.arc(o.x, o.y, topR * (0.35 + 0.5 * g), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    topCiz(p.x, p.y);
  }
  toplar = kalan;
}

/* ---------- cizim ----------

   Isik sol ustten: civinin parlak noktasi solda ust. Duz renk yok;
   civide ve topta kuresel, kovada dikey gecis. */

const ISIK = { x: -0.34, y: -0.38 };

/* Zemin isigi ve 150 civi hic degismiyor: bir kez ayri tuvale
   cizilip her karede tek drawImage ile basiliyor. */
function sabitCiz() {
  if (!sabitKatman) {
    sabitKatman = document.createElement('canvas');
    sabitKatman.width = tuval.width;
    sabitKatman.height = tuval.height;
    const c = sabitKatman.getContext('2d');
    c.setTransform(tuval.width / G, 0, 0, tuval.height / Y, 0, 0);

    if (tahta.complete && tahta.naturalWidth > 0) {
      /* Cerceve kenarlarda kalsin diye resim sahneye GERILIYOR (kirpilmiyor). */
      c.drawImage(tahta, 0, 0, G, Y);
    }
    const huzme = c.createRadialGradient(cx, ust - adim, 0, cx, ust - adim, Y * 0.6);
    huzme.addColorStop(0, 'rgba(255, 225, 160, 0.10)');
    huzme.addColorStop(1, 'rgba(255, 225, 160, 0)');
    c.fillStyle = huzme;
    c.fillRect(0, 0, G, Y);

    /* Topun ciktigi agiz: tepede kucuk bir huni. */
    c.fillStyle = 'rgba(255, 255, 255, 0.07)';
    c.beginPath();
    c.ellipse(cx, ust - adim * 1.0, topR * 2.2, topR * 0.9, 0, 0, Math.PI * 2);
    c.fill();

    for (let r = 0; r < SATIR; r++) {
      for (let k = 0; k <= r + 2; k++) civiCiz(c, civiX(r, k), civiY(r), 1);
    }
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(sabitKatman, 0, 0);
  ctx.restore();
}

function civiCiz(c, x, y, isik) {
  const hale = c.createRadialGradient(x, y, pinR * 0.4, x, y, pinR * (2.4 + isik));
  hale.addColorStop(0, `rgba(255, 240, 205, ${0.18 * isik})`);
  hale.addColorStop(1, 'rgba(255, 240, 205, 0)');
  c.fillStyle = hale;
  c.beginPath();
  c.arc(x, y, pinR * (2.4 + isik), 0, Math.PI * 2);
  c.fill();

  const govde = c.createRadialGradient(x + ISIK.x * pinR, y + ISIK.y * pinR, pinR * 0.15, x, y, pinR);
  govde.addColorStop(0, '#ffffff');
  govde.addColorStop(0.55, '#e4e8f5');
  govde.addColorStop(1, '#8e94ad');
  c.fillStyle = govde;
  c.beginPath();
  c.arc(x, y, pinR, 0, Math.PI * 2);
  c.fill();
}

function civiIsiklariCiz(simdi) {
  for (const [anahtar, bitis] of civiIsik) {
    const kalan = (bitis - simdi) / 260;
    if (kalan <= 0) { civiIsik.delete(anahtar); continue; }
    const [r, k] = anahtar.split(',').map(Number);
    const x = civiX(r, k), y = civiY(r);
    const g = ctx.createRadialGradient(x, y, 0, x, y, pinR * 4);
    g.addColorStop(0, `rgba(255, 214, 120, ${0.85 * kalan})`);
    g.addColorStop(1, 'rgba(255, 214, 120, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, pinR * 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function kovalariCiz(simdi) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let k = 0; k < CARPAN.length; k++) {
    const vurus = kovaVurus.get(k);
    const gecen = vurus ? (simdi - vurus) / 1000 : 9;
    /* Vurusta kova asagi itiliyor ve yaylanarak geri geliyor. */
    const it = gecen < 0.5 ? Math.sin(gecen * 18) * Math.exp(-gecen * 9) * kovaYuk * 0.22 : 0;
    const parla = gecen < 0.6 ? 1 - gecen / 0.6 : 0;
    const x = kovaX(k) - kovaEn / 2, y = kovaUst + Math.max(0, it), en = kovaEn, boy = kovaYuk;
    const renk = KOVA_RENK[k];

    ctx.save();
    ctx.shadowColor = parla > 0 ? renk : 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = parla > 0 ? 18 * parla : 6;
    ctx.shadowOffsetY = parla > 0 ? 0 : 2;
    const g = ctx.createLinearGradient(0, y, 0, y + boy);
    g.addColorStop(0, acik(renk, 0.25 + parla * 0.4));
    g.addColorStop(1, koyu(renk, 0.25));
    ctx.fillStyle = g;
    yuvarlak(x, y, en, boy, Math.min(7, en * 0.3));
    ctx.fill();
    ctx.restore();

    /* Ust kenar parlakligi. */
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    yuvarlak(x + 2, y + 1.5, en - 4, 2, 1);
    ctx.fill();

    ctx.font = `800 ${etiketBoyu}px system-ui, sans-serif`;
    ctx.fillStyle = k === 6 ? '#ffffff' : '#1c1208';
    ctx.fillText(carpanYazi(CARPAN[k]), x + en / 2, y + boy * 0.56);
  }
}

function topCiz(x, y) {
  const hale = ctx.createRadialGradient(x, y, topR * 0.6, x, y, topR * 2.4);
  hale.addColorStop(0, 'rgba(255, 196, 80, 0.35)');
  hale.addColorStop(1, 'rgba(255, 196, 80, 0)');
  ctx.fillStyle = hale;
  ctx.beginPath();
  ctx.arc(x, y, topR * 2.4, 0, Math.PI * 2);
  ctx.fill();

  const g = ctx.createRadialGradient(x + ISIK.x * topR, y + ISIK.y * topR, topR * 0.1, x, y, topR);
  g.addColorStop(0, '#fff6d6');
  g.addColorStop(0.45, '#ffc94a');
  g.addColorStop(1, '#b86f10');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, topR, 0, Math.PI * 2);
  ctx.fill();
}

function jetonlariCiz(dt) {
  for (const j of jetonlar) {
    j.yas += dt;
    j.x += j.vx * dt;
    j.y += j.vy * dt;
    j.vy += 520 * dt;
    j.don += dt * 9;
    const kalan = 1 - j.yas / j.omur;
    ctx.globalAlpha = Math.max(0, kalan);
    ctx.fillStyle = '#ffd04a';
    ctx.beginPath();
    ctx.ellipse(j.x, j.y, j.r * Math.abs(Math.cos(j.don)) + 0.6, j.r, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  jetonlar = jetonlar.filter((j) => j.yas < j.omur);
}

function yazilariCiz(dt) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.max(11, etiketBoyu + 1)}px system-ui, sans-serif`;
  for (const y of yazilar) {
    y.yas += dt;
    const kalan = 1 - y.yas / 1.0;
    ctx.globalAlpha = Math.max(0, kalan);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.strokeText(y.metin, y.x, y.y - y.yas * 34);
    ctx.fillStyle = y.renk;
    ctx.fillText(y.metin, y.x, y.y - y.yas * 34);
  }
  ctx.globalAlpha = 1;
  yazilar = yazilar.filter((y) => y.yas < 1.0);
}

/* ---------- yardimcilar ---------- */

function yuvarlak(x, y, en, boy, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + en, y, x + en, y + boy, r);
  ctx.arcTo(x + en, y + boy, x, y + boy, r);
  ctx.arcTo(x, y + boy, x, y, r);
  ctx.arcTo(x, y, x + en, y, r);
  ctx.closePath();
}

function rgb(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}
function acik(hex, k) {
  const [r, g, b] = rgb(hex);
  return `rgb(${Math.round(r + (255 - r) * k)},${Math.round(g + (255 - g) * k)},${Math.round(b + (255 - b) * k)})`;
}
function koyu(hex, k) {
  const [r, g, b] = rgb(hex);
  return `rgb(${Math.round(r * (1 - k))},${Math.round(g * (1 - k))},${Math.round(b * (1 - k))})`;
}
