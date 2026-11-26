
import { initTelegram, haptic, showBackButton, backToHubOnResume } from '../../js/tg.js?v332';
import { submitScore, getBest, clearState, settleAbandonedRun } from '../../js/store.js?v332';
import { registerTexts, t, applyStaticTexts, mhHtml } from '../../js/i18n-hook.js?v332';
import { SFX, soundToggleHtml, mountSoundToggle } from '../../js/audio.js?v332';
import { yarimBirakmaOnayi } from '../../js/onay.js?v332';

const GAME_ID = 'kule';

/* DENGE SAYILARI — hepsi burada, baska dosyaya dokunmadan ayarlanir. */
const POINTS_DIVISOR = 12;   /* yalnizca MISAFIR modunda; gercek odeme sunucudan */
const SCORE_CAP = 5000;      /* sunucudaki tavanla ayni olmali (bot/worker.js OYUN_ODEME) */
const BLOK_PUAN = 10;        /* her yerlesen blok */
const TAM_PUAN = 25;         /* tam ustune oturtma ek puani */
const TAM_ESIK = 4;          /* kac piksele kadar "tam" sayilir */
const TAM_ODUL = 6;          /* ust uste tam vurusta geri verilen genislik */
const BLOK_Y = 26;           /* bir blogun yuksekligi */
const BAS_GENISLIK = 0.62;   /* ilk blok, alanin yuzde kaci */
const HIZ_BAS = 2.1;
const HIZ_ARTIS = 0.055;     /* her blokta */
const HIZ_TAVAN = 6.4;
const UST_BOSLUK = 7;        /* kulenin tepesi ekranin kacinci blogunda dursun */

registerTexts(GAME_ID, {
  title: 'Kule',
  subtitle: 'Dokun ve bloğu bırak',
  score: 'SKOR',
  best: 'REKOR',
  kat: 'KAT',
  newGame: 'Yeni oyun',
  backToHub: "Hub'a dön",
  hint: 'Blok kayarken dokun. Taşan kısım kesilir.',
  gameOver: 'Kule devrildi',
  playAgain: 'Yeniden oyna',
  yourScore: 'Skorun: {score}',
  newRecord: 'Yeni rekor!',
  earnedPoints: '+{points} $MH kazandın.',
  tamVurus: 'Tam isabet!',
});

/* ===================================================================
   CIZIM (26 Kasim 2026'da bastan yazildi).

   Eski gorunum: bos lacivert zemin + Kenney taş kutucuklari. Kule
   havada yuzen iki gri levha gibi duruyordu; yer yoktu, yukseldikce
   hicbir sey degismiyordu. Simdi her sey KODLA:

     gokyuzu (kata gore gun batimi -> alacakaranlik -> gece -> uzay)
     gunes, yildiz, ay
     iki kat dag silueti (paralaks), tepe ve temel
     surukleyen bulutlar (dunyaya bagli, kamera gecince asagi kayiyor)
     taş orgulu bloklar, kemerli pencereler (gece yaniyor)
     her 6 katta mesale, her 10 katta sancak
     toz, kirik parca, tam isabet parlamasi; bitiste mazgalli tac + bayrak

   Oyun kurallarina dokunulmadi: blok boyu, hiz, puan, kamera ayni. */

/* Cizim durumu. Dosyanin BASINDA: olcule() kurulumda cagriliyor ve
   asagida tanimli bir let'e dokunursa TDZ hatasi verir. */
let yildizlar = [];
let daglar = [];         /* [{ tuval, carpan }] uzaktan yakina */
let bulutlar = [];
let parcaciklar = [];
let sonCizim = performance.now();
/* TAS LEVHALAR (26 Kasim 2026, Scenario - FLUX.2 Klein, 1 CU): hub'daki
   oyun karesinin parlak, renkli taslari. Kat sirasi alttan: mor, mavi,
   yesil, sari, turuncu, kirmizi (karedeki gokkusagi). Yuklenmezse kodla
   cizilen tas orgusu kullaniliyor. */
const LEVHA_SIRA = ['mor', 'mavi', 'yesil', 'sari', 'turuncu', 'kirmizi'];
const levhalar = LEVHA_SIRA.map((ad) => {
  const g = new Image();
  g.src = `assets/levha-${ad}.webp?v332`;
  return g;
});
const levhaHazir = () => levhalar.every((g) => g.complete && g.naturalWidth > 0);

const ZEMIN_PAY = 40;                  /* yerin tuvalin altindan yuksekligi */
const KUSAKLAR = [
  { kat: 0,  ust: '#5d6fb8', orta: '#d9849a', alt: '#f6b07a' },   /* gun batimi */
  { kat: 12, ust: '#33427e', orta: '#6c5d9e', alt: '#b77a9c' },   /* alacakaranlik */
  { kat: 26, ust: '#1c2656', orta: '#2f3a72', alt: '#4c4d86' },   /* bulutlar */
  { kat: 45, ust: '#0b1030', orta: '#141c45', alt: '#1d2758' },   /* gece */
  { kat: 75, ust: '#03040c', orta: '#080b22', alt: '#0e1338' },   /* uzay */
];

const tuval = document.getElementById('tuval');
const ctx = tuval.getContext('2d');
const skorEl = document.getElementById('score');
const katEl = document.getElementById('kat');
const bestEl = document.getElementById('best');
const perde = document.getElementById('overlay');
const perdeBaslik = document.getElementById('overlay-title');
const perdeMetin = document.getElementById('overlay-text');
const perdeBtn = document.getElementById('overlay-btn');
const perdeIkon = document.getElementById('overlay-ikon');
const tamEl = document.getElementById('tam-yazi');

let G = 0, Y = 0;            /* tuvalin CSS olculeri */
let bloklar = [];            /* yerlesmis bloklar, tabandan yukari */
let aktif = null;            /* kayan blok */
let dusenler = [];           /* kesilip dusen parcalar (yalnizca gorsel) */
let kamera = 0;              /* kac piksel yukari kaydirildi */
let kameraHedef = 0;
let skor = 0, rekor = 0, tamSeri = 0;
let bitti = false, durdu = false;
let sonKare = 0;

/* ---------- kurulum ---------- */
initTelegram();
applyStaticTexts();
showBackButton(eveDon);
backToHubOnResume();
document.querySelector('.head-right').insertAdjacentHTML('afterbegin', soundToggleHtml());
mountSoundToggle(document.getElementById('sound-toggle'));

document.getElementById('back-link').addEventListener('click', (e) => { e.preventDefault(); eveDon(); });
document.getElementById('new-game').addEventListener('click', () => { haptic.tap(); yeniOyun(); });
perdeBtn.addEventListener('click', () => { haptic.tap(); yeniOyun(); });

/* Tek girdi: ekrana dokunmak. Perde acikken oyunu ilerletmesin. */
const birak = (e) => {
  if (bitti || durdu || perde.hidden === false) return;
  e.preventDefault();
  blogBirak();
};
tuval.addEventListener('pointerdown', birak);
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'Enter') birak(e);
});

/* Gelistirme kancasi: YALNIZCA localhost'ta (tarayici testi kuleyi
   yuksege cikarip gorseli sinayabilsin). Yayindaki adreste calismaz. */
if (location.hostname === 'localhost') window.__kule = () => ({ bloklar, aktif, birak: blogBirak });

addEventListener('resize', olcule);
document.addEventListener('langchange', () => applyStaticTexts());
olcule();
getBest(GAME_ID).then((b) => { rekor = b || 0; bestEl.textContent = rekor; });
yeniOyun();
/* Dongu BIR KEZ basliyor. Onceden yeniOyun() icindeydi: her "Yeniden
   oyna" bir dongu daha aciyordu, blok iki kat hizlaniyordu ve ikinci
   oyunda ilk dokunusta kule deviriliyordu. Testte yakalandi. */
requestAnimationFrame(dongu);

async function eveDon() {
  /* Oyun basladiysa ve bitmediyse yarim birakma onayi - diger oyunlarla
     ayni davranis. Onaylarsa skor sunucuya "birakildi" olarak gidiyor. */
  if (!bitti && bloklar.length > 1) {
    durdu = true;
    const cik = await yarimBirakmaOnayi(t);
    durdu = false;
    /* Vazgectiyse oyun kaldigi yerden devam etsin; sonKare sifirlanmazsa
       bekleme suresi tek dev bir dt olarak geliyor ve blok firliyordu. */
    if (!cik) { sonKare = performance.now(); return; }
    await settleAbandonedRun(GAME_ID, skor, Math.floor(skor / POINTS_DIVISOR));
  }
  window.location.href = '../../index.html';
}

function olcule() {
  /* clientWidth/Height kullaniliyor, getBoundingClientRect DEGIL:
     .cerceveli siniflari 14px'lik bir border-image ekliyor ve rect o
     cerceveyi DE olcuyor; tuval her kenardan 14px tasip kirpiliyordu. */
  const alan = tuval.parentElement;
  G = Math.max(200, alan.clientWidth);
  Y = Math.max(260, alan.clientHeight);
  /* Tavan 2,5 (Coin Drop ve Wheel Rush ile ayni). 3 kat yogunluklu
     telefonda 3 ile her karede %44 fazla piksel boyaniyordu; 2,5'ta
     cizgi keskinligi gozle ayirt edilmiyor. */
  const o = Math.min(2.5, devicePixelRatio || 1);
  tuval.width = Math.round(G * o);
  tuval.height = Math.round(Y * o);
  tuval.style.width = G + 'px';
  tuval.style.height = Y + 'px';
  ctx.setTransform(o, 0, 0, o, 0, 0);
  daglar = [];   /* olcu degisti: manzara yeniden kurulsun */
}

/* ---------- oyun ---------- */
function yeniOyun() {
  bloklar = [];
  dusenler = [];
  skor = 0; tamSeri = 0;
  bitti = false; durdu = false;
  kamera = 0; kameraHedef = 0;
  clearState(GAME_ID);
  perde.hidden = true;
  tamEl.hidden = true;

  const g = Math.round(G * BAS_GENISLIK);
  bloklar.push({ x: Math.round((G - g) / 2), g, kat: 0 });
  yeniAktif();
  skorYaz();
  sonKare = performance.now();
}

function yeniAktif() {
  const alt = bloklar[bloklar.length - 1];
  const hiz = Math.min(HIZ_TAVAN, HIZ_BAS + bloklar.length * HIZ_ARTIS);
  /* Her blok donusumlu olarak soldan ve sagdan gelsin; hep ayni yandan
     gelmesi oyunu ezberlenebilir yapiyordu. */
  const soldan = bloklar.length % 2 === 1;
  aktif = {
    g: alt.g,
    /* Blok EKRAN KENARINDA doguyor, disarisinda degil.
       Once x = -g (tamamen ekran disi) idi: iceri kaymasi ~1,8 saniye
       suruyordu ve o sure boyunca dokunmak ortusme sifir oldugu icin
       oyunu ANINDA bitiriyordu - oyuncuya hicbir isaret vermeden.
       Testte iki kez bu yuzden ilk dokunusta kaybedildi. Artik blok her
       an gorunur ve her dokunusun bir karsiligi var. */
    x: soldan ? 0 : G - alt.g,
    yon: soldan ? 1 : -1,
    hiz,
    kat: bloklar.length,
  };
}

function blogBirak() {
  const alt = bloklar[bloklar.length - 1];
  const sol = Math.max(aktif.x, alt.x);
  const sag = Math.min(aktif.x + aktif.g, alt.x + alt.g);
  const ortak = sag - sol;

  if (ortak <= 0) { oyunBitti(); return; }

  const kayma = aktif.x - alt.x;
  const tam = Math.abs(kayma) <= TAM_ESIK;

  if (tam) {
    /* TAM ISABET: hic kesilmiyor, uzerine blok alta gore hizalaniyor ve
       genislik biraz GERI VERILIYOR. Geri verme olmadan kule yalnizca
       daralabiliyordu, yani uzun oyun matematiksel olarak imkansizdi. */
    tamSeri++;
    const g = Math.min(bloklar[0].g, alt.g + TAM_ODUL);
    bloklar.push({ x: Math.round(alt.x - (g - alt.g) / 2), g, kat: aktif.kat, tam: true });
    skor += BLOK_PUAN + TAM_PUAN * Math.min(5, tamSeri);
    tamGoster();
    SFX.match();
    haptic.success();
  } else {
    tamSeri = 0;
    /* Tasan parca kesilip dusuyor - yalnizca gorsel, oyuna etkisi yok. */
    const parcaX = kayma > 0 ? sag : aktif.x;
    const parcaG = Math.abs(kayma);
    dusenler.push({ x: parcaX, g: parcaG, kat: aktif.kat, vy: 0, don: (kayma > 0 ? 1 : -1) * 0.04, aci: 0 });
    bloklar.push({ x: sol, g: ortak, kat: aktif.kat });
    skor += BLOK_PUAN;
    SFX.place();
    haptic.tap();
  }

  skor = Math.min(SCORE_CAP, skor);
  yerlesti(bloklar[bloklar.length - 1], tam);
  skorYaz();

  /* Kule ekranin UST_BOSLUK'uncu blogunu gecince kamera yukari kayiyor. */
  const tepe = bloklar.length;
  kameraHedef = Math.max(0, (tepe - UST_BOSLUK) * BLOK_Y);

  if (bloklar[bloklar.length - 1].g < 6) { oyunBitti(); return; }
  yeniAktif();
}

let tamZaman = 0;
function tamGoster() {
  tamEl.textContent = tamSeri > 1 ? `${t('tamVurus')} ×${Math.min(5, tamSeri)}` : t('tamVurus');
  tamEl.hidden = false;
  tamZaman = performance.now();
}

function skorYaz() {
  skorEl.textContent = skor;
  katEl.textContent = Math.max(0, bloklar.length - 1);
}

/* ---------- dongu ---------- */
function dongu(simdi) {
  const dt = Math.min(48, simdi - sonKare) / 16.6667;   /* 60 fps birimi */
  sonKare = simdi;

  if (!bitti && !durdu && aktif) {
    aktif.x += aktif.yon * aktif.hiz * dt;
    /* Kenara gelince geri donsun; disari tamamen cikarsa oyuncu bekler. */
    if (aktif.yon > 0 && aktif.x + aktif.g > G) { aktif.x = G - aktif.g; aktif.yon = -1; }
    if (aktif.yon < 0 && aktif.x < 0) { aktif.x = 0; aktif.yon = 1; }
  }

  kamera += (kameraHedef - kamera) * Math.min(1, 0.12 * dt);

  for (const d of dusenler) {
    d.vy += 0.9 * dt;
    d.dusme = (d.dusme || 0) + d.vy * dt;
    d.aci += d.don * dt;
  }
  dusenler = dusenler.filter((d) => (d.dusme || 0) < Y + 200);

  if (tamEl.hidden === false && simdi - tamZaman > 900) tamEl.hidden = true;

  ciz();
  requestAnimationFrame(dongu);
}

/* ---------- cizim ---------- */
function kusak(kat) {
  let a = KUSAKLAR[0], b = KUSAKLAR[0];
  for (let i = 0; i < KUSAKLAR.length; i++) {
    if (kat >= KUSAKLAR[i].kat) { a = KUSAKLAR[i]; b = KUSAKLAR[i + 1] || KUSAKLAR[i]; }
  }
  const aralik = Math.max(1, b.kat - a.kat);
  return { a, b, k: Math.min(1, Math.max(0, (kat - a.kat) / aralik)) };
}

const rgbDizi = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const karistir = (c1, c2, k) => {
  const [r1, g1, b1] = rgbDizi(c1), [r2, g2, b2] = rgbDizi(c2);
  return `rgb(${Math.round(r1 + (r2 - r1) * k)},${Math.round(g1 + (g2 - g1) * k)},${Math.round(b1 + (b2 - b1) * k)})`;
};

/* Gece orani 0-1: pencereler, mesaleler ve yildizlar buna bakiyor. */
const geceOrani = (kat) => Math.min(1, Math.max(0, (kat - 10) / 32));

/* Tohumlu rastgele: daglar ve yildizlar her olculemede ayni yerde. */
function tohum(s) { return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }


function manzaraKur() {
  const r = tohum(77);
  yildizlar = [];
  for (let i = 0; i < 80; i++) yildizlar.push({ x: r() * G, y: r() * Y, b: 0.6 + r() * 1.3, f: r() * 6 });

  /* Iki dag katmani: uzak (acik, yuksek), yakin (koyu, alcak). Her biri
     bir kez ayri tuvale ciziliyor. */
  const o = Math.min(2.5, devicePixelRatio || 1);
  daglar = [
    { yuk: Y * 0.34, renk: ['#8c6f9e', '#5e4d7a'], carpan: 0.25, sivri: 0.55, n: 5 },
    { yuk: Y * 0.22, renk: ['#4b3f68', '#2c2645'], carpan: 0.5, sivri: 0.35, n: 7 },
  ].map((d, i) => {
    const t = document.createElement('canvas');
    t.width = Math.round(G * o);
    t.height = Math.round(d.yuk * o);
    const c = t.getContext('2d');
    c.scale(o, o);
    const rr = tohum(101 + i * 17);
    c.beginPath();
    c.moveTo(0, d.yuk);
    const adim = G / d.n;
    let x = 0;
    c.lineTo(0, d.yuk * (0.35 + rr() * 0.3));
    while (x < G) {
      const tepeX = x + adim * (0.3 + rr() * 0.4);
      c.lineTo(tepeX, d.yuk * (rr() * d.sivri));
      x += adim;
      c.lineTo(x, d.yuk * (0.45 + rr() * 0.35));
    }
    c.lineTo(G, d.yuk);
    c.closePath();
    const g = c.createLinearGradient(0, 0, 0, d.yuk);
    g.addColorStop(0, d.renk[0]);
    g.addColorStop(1, d.renk[1]);
    c.fillStyle = g;
    c.fill();
    return { tuval: t, yuk: d.yuk, carpan: d.carpan };
  });

  /* Bulutlar DUNYADA duruyor: yerden 250-2600 px yukarida. Kamera
     yukseldikce asagi kayip gidiyorlar - yukseldigini hissettiren bu. */
  bulutlar = [];
  for (let i = 0; i < 14; i++) {
    bulutlar.push({ x: r() * G, h: 250 + r() * 2350, en: 60 + r() * 90, hiz: (r() - 0.5) * 8, a: 0.35 + r() * 0.35 });
  }
}

/* ---------- efektler ---------- */

function yerlesti(bl, tam) {
  const y = ekranY(bl.kat) + BLOK_Y;
  /* Toz: kucuk, soluk ve kisa omurlu. Ilk hali (14 parcacik, 0,6-1 sn)
     ust uste konan bloklarda yanlarda gri toplar gibi birikiyordu. */
  for (let i = 0; i < (tam ? 4 : 6); i++) {
    const solda = i % 2 === 0;
    parcaciklar.push({
      tur: 'toz', x: solda ? bl.x + 2 : bl.x + bl.g - 2, y: y - 2,
      vx: (solda ? -1 : 1) * (25 + Math.random() * 45), vy: -6 - Math.random() * 14,
      r: 1.6 + Math.random() * 2, yas: 0, omur: 0.35 + Math.random() * 0.2,
    });
  }
  bl.oturma = performance.now();
  if (tam) {
    bl.parla = performance.now();
    for (let i = 0; i < 12; i++) {
      parcaciklar.push({
        tur: 'kivilcim', x: bl.x + Math.random() * bl.g, y: y - BLOK_Y,
        vx: (Math.random() - 0.5) * 60, vy: -40 - Math.random() * 60, r: 1.5 + Math.random() * 1.5, yas: 0, omur: 0.7,
      });
    }
  }
}

function parcaciklariIsle(dt) {
  for (const p of parcaciklar) {
    p.yas += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += (p.tur === 'kivilcim' ? 60 : 30) * dt;
    p.vx *= 0.96;
  }
  parcaciklar = parcaciklar.filter((p) => p.yas < p.omur);
}

const ekranY = (katNo) => Y - ZEMIN_PAY - (katNo + 1) * BLOK_Y + kamera;

/* ---------- ana cizim ---------- */

function ciz() {
  const simdi = performance.now();
  const dt = Math.min(0.05, (simdi - sonCizim) / 1000);
  sonCizim = simdi;
  if (!daglar.length) manzaraKur();

  const kat = Math.max(0, bloklar.length - 1);
  const gece = geceOrani(kat);
  gokCiz(kat, gece, simdi);
  bulutCiz(dt, gece);
  yerCiz(gece);

  for (const d of dusenler) {
    ctx.save();
    ctx.translate(d.x + d.g / 2, ekranY(d.kat) + (d.dusme || 0) + BLOK_Y / 2);
    ctx.rotate(d.aci);
    ctx.globalAlpha = Math.max(0, 1 - (d.dusme || 0) / (Y * 0.8));
    blokCiz(-d.g / 2, -BLOK_Y / 2, d.g, d.kat, gece, false, simdi);
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  for (const bl of bloklar) {
    const y = ekranY(bl.kat);
    if (y > Y + BLOK_Y || y < -BLOK_Y * 2) continue;
    blokCiz(bl.x, y, bl.g, bl.kat, gece, bl, simdi);
  }
  /* Mesale ve sancak bloklarin ustune: komsu blok ortmesin. */
  for (const bl of bloklar) {
    const y = ekranY(bl.kat);
    if (y > Y + BLOK_Y * 2 || y < -BLOK_Y * 3) continue;
    if (bl.kat > 0 && bl.kat % 6 === 0 && !levhaHazir()) mesaleCiz(bl, y, gece, simdi);
    if (bl.kat > 0 && bl.kat % 10 === 0) sancakCiz(bl, y, simdi);
  }

  const tepe = bloklar[bloklar.length - 1];
  if (bitti && tepe) tacCiz(tepe, ekranY(tepe.kat), kat, gece, simdi);

  if (aktif && !bitti) {
    const y = ekranY(aktif.kat);
    /* Kayan blogun zemine dusen golgesi: hizalamayi KOLAYLASTIRMIYOR
       (kenar cizgisi yok), sadece blogun havada oldugunu gosteriyor. */
    ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
    ctx.fillRect(aktif.x + 4, y + BLOK_Y, aktif.g - 8, 3);
    blokCiz(aktif.x, y, aktif.g, aktif.kat, gece, false, simdi);
  }

  parcaciklariIsle(dt);
  parcaciklariCiz();
}

function gokCiz(kat, gece, simdi) {
  const { a, b, k } = kusak(kat);
  const g = ctx.createLinearGradient(0, 0, 0, Y);
  g.addColorStop(0, karistir(a.ust, b.ust, k));
  g.addColorStop(0.6, karistir(a.orta, b.orta, k));
  g.addColorStop(1, karistir(a.alt, b.alt, k));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, G, Y);

  /* Yildizlar gece acilir, titrer. */
  if (gece > 0.05) {
    ctx.fillStyle = '#ffffff';
    for (const s of yildizlar) {
      ctx.globalAlpha = gece * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(simdi / 500 + s.f)));
      ctx.fillRect(s.x, s.y, s.b, s.b);
    }
    ctx.globalAlpha = 1;
  }

  /* Gunes: ufka yakin, kule yukseldikce asagi kayip batiyor. */
  const gunesY = Y - ZEMIN_PAY - Y * 0.2 + kamera * 0.35;
  if (gunesY < Y + 60) {
    const r = Math.min(G, Y) * 0.12;
    const hale = ctx.createRadialGradient(G * 0.72, gunesY, r * 0.4, G * 0.72, gunesY, r * 4);
    hale.addColorStop(0, `rgba(255, 210, 150, ${0.45 * (1 - gece)})`);
    hale.addColorStop(1, 'rgba(255, 210, 150, 0)');
    ctx.fillStyle = hale;
    ctx.fillRect(0, 0, G, Y);
    ctx.fillStyle = `rgba(255, 228, 180, ${0.9 * (1 - gece)})`;
    ctx.beginPath();
    ctx.arc(G * 0.72, gunesY, r, 0, Math.PI * 2);
    ctx.fill();
  }

  /* Ay: gece yukseklerde, sabit. */
  if (gece > 0.5) {
    const ay = (gece - 0.5) * 2;
    const ax = G * 0.24, ayy = Y * 0.16, r = Math.min(G, Y) * 0.06;
    const hale = ctx.createRadialGradient(ax, ayy, r, ax, ayy, r * 4);
    hale.addColorStop(0, `rgba(200, 215, 255, ${0.25 * ay})`);
    hale.addColorStop(1, 'rgba(200, 215, 255, 0)');
    ctx.fillStyle = hale;
    ctx.fillRect(0, 0, G, Y);
    ctx.fillStyle = `rgba(236, 240, 255, ${ay})`;
    ctx.beginPath();
    ctx.arc(ax, ayy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(190, 198, 225, ${0.6 * ay})`;
    ctx.beginPath();
    ctx.arc(ax - r * 0.3, ayy - r * 0.2, r * 0.22, 0, Math.PI * 2);
    ctx.arc(ax + r * 0.35, ayy + r * 0.3, r * 0.15, 0, Math.PI * 2);
    ctx.fill();
  }
}

function bulutCiz(dt, gece) {
  const zemin = Y - ZEMIN_PAY + kamera;
  for (const b of bulutlar) {
    b.x += b.hiz * dt;
    if (b.x < -b.en) b.x = G + b.en;
    if (b.x > G + b.en) b.x = -b.en;
    /* Bulutlar kuleden biraz yavas kayiyor (0,8): uzakta olduklari belli olsun. */
    const y = zemin - b.h * 0.8 - (kamera * 0.2);
    if (y < -60 || y > Y + 40) continue;
    const renk = gece > 0.5 ? '170, 180, 220' : '255, 236, 238';
    ctx.fillStyle = `rgba(${renk}, ${b.a * (1 - gece * 0.6)})`;
    ctx.beginPath();
    ctx.ellipse(b.x, y, b.en * 0.5, b.en * 0.16, 0, 0, Math.PI * 2);
    ctx.ellipse(b.x - b.en * 0.18, y - b.en * 0.09, b.en * 0.22, b.en * 0.14, 0, 0, Math.PI * 2);
    ctx.ellipse(b.x + b.en * 0.12, y - b.en * 0.12, b.en * 0.26, b.en * 0.17, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function yerCiz(gece) {
  const zemin = Y - ZEMIN_PAY + kamera;
  /* Daglar: yerle birlikte ama daha yavas asagi kayiyor (paralaks). */
  for (const d of daglar) {
    const y = Y - ZEMIN_PAY - d.yuk + 6 + kamera * d.carpan;
    if (y > Y) continue;
    ctx.globalAlpha = 1 - gece * 0.45;
    ctx.drawImage(d.tuval, 0, y, G, d.yuk);
  }
  ctx.globalAlpha = 1;
  if (zemin > Y + 10) return;

  /* Tepe: kavisli cimen, altinda toprak. */
  const g = ctx.createLinearGradient(0, zemin - 10, 0, zemin + ZEMIN_PAY);
  g.addColorStop(0, karistir('#5c9c52', '#24402f', gece));
  g.addColorStop(0.25, karistir('#3f7a3f', '#1a3024', gece));
  g.addColorStop(1, karistir('#3a2a22', '#15100f', gece));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, zemin + 4);
  ctx.quadraticCurveTo(G * 0.5, zemin - 12, G, zemin + 4);
  ctx.lineTo(G, Y + 40);
  ctx.lineTo(0, Y + 40);
  ctx.closePath();
  ctx.fill();

  /* Temel: ilk blogun altinda daha genis tas kaide. */
  const ilk = bloklar[0];
  if (ilk) {
    const x = ilk.x - 10, en = ilk.g + 20;
    ctx.fillStyle = karistir('#6f6a63', '#2f2c2a', gece);
    ctx.fillRect(x, zemin - 2, en, 12);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.fillRect(x, zemin - 2, en, 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    for (let i = 1; i < 6; i++) ctx.fillRect(x + (en * i) / 6, zemin, 1, 10);
  }
}

/* ---------- blok ---------- */

/* Tas rengi: uc tonlu dizi (kum, gul, kul) katlari birbirinden ayiriyor;
   gece kararan bir isik ustune biniyor. */
const TASLAR = [[36, 42, 66], [18, 34, 64], [28, 14, 62], [44, 30, 60]];
function tasRengi(kat, gece, ek = 0) {
  const [h, s, l] = TASLAR[kat % TASLAR.length];
  return `hsl(${h} ${s}% ${Math.max(14, l - gece * 26 + ek)}%)`;
}

function blokCiz(x, y, g, kat, gece, bl, simdi) {
  if (g <= 0) return;
  const k = BLOK_Y;
  /* Oturma: yeni yerlesen blok bir an basiliyor ve geri geliyor. */
  let bas = 0;
  if (bl && bl.oturma) {
    const t = (simdi - bl.oturma) / 1000;
    if (t < 0.25) bas = Math.sin(t / 0.25 * Math.PI) * 2.5;
  }
  if (levhaHazir()) {
    levhaCiz(x, y + bas, g, k - bas, kat, gece);
    if (bl && bl.parla) parilti(x, y + bas, g, k - bas, simdi - bl.parla);
    return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y + bas, g, k - bas);
  ctx.clip();

  const govde = ctx.createLinearGradient(0, y, 0, y + k);
  govde.addColorStop(0, tasRengi(kat, gece, 10));
  govde.addColorStop(0.5, tasRengi(kat, gece, 0));
  govde.addColorStop(1, tasRengi(kat, gece, -10));
  ctx.fillStyle = govde;
  ctx.fillRect(x, y, g, k);

  /* Tas orgusu: ortada yatay derz, iki sirada kaydirilmis dikey derzler. */
  const tasEn = k * 1.35;
  const derz = 'rgba(30, 18, 12, 0.32)';
  const isik = 'rgba(255, 255, 255, 0.10)';
  ctx.fillStyle = derz;
  ctx.fillRect(x, y + k / 2 - 0.5, g, 1);
  ctx.fillStyle = isik;
  ctx.fillRect(x, y + k / 2 + 0.5, g, 1);
  for (let sira = 0; sira < 2; sira++) {
    const kay = ((kat + sira) % 2) * tasEn * 0.5;
    const y0 = y + sira * (k / 2);
    for (let xx = x - kay + tasEn; xx < x + g; xx += tasEn) {
      ctx.fillStyle = derz;
      ctx.fillRect(xx, y0, 1, k / 2);
      ctx.fillStyle = isik;
      ctx.fillRect(xx + 1, y0, 1, k / 2);
    }
  }

  /* Kemerli pencereler: tek katlarda, blok yeterince genisse. Gece
     icleri yaniyor. */
  if (kat % 2 === 1 && g > 54) {
    const adet = Math.floor(g / 44);
    const ara = g / adet;
    for (let i = 0; i < adet; i++) {
      const px = x + ara * (i + 0.5);
      const pe = 7, pb = k * 0.55, py = y + k * 0.24;
      const ic = gece > 0.15
        ? `rgba(255, ${190 + Math.round(30 * Math.sin(simdi / 300 + i + kat))}, 110, ${0.35 + gece * 0.6})`
        : 'rgba(24, 16, 30, 0.85)';
      if (gece > 0.15) {
        const h = ctx.createRadialGradient(px, py + pb / 2, 1, px, py + pb / 2, 14);
        h.addColorStop(0, `rgba(255, 190, 100, ${0.35 * gece})`);
        h.addColorStop(1, 'rgba(255, 190, 100, 0)');
        ctx.fillStyle = h;
        ctx.fillRect(px - 14, py - 6, 28, pb + 12);
      }
      ctx.fillStyle = ic;
      ctx.beginPath();
      ctx.moveTo(px - pe / 2, py + pb);
      ctx.lineTo(px - pe / 2, py + pe / 2);
      ctx.arc(px, py + pe / 2, pe / 2, Math.PI, 0);
      ctx.lineTo(px + pe / 2, py + pb);
      ctx.closePath();
      ctx.fill();
    }
  }

  /* Kenar isigi ve golgesi: ustte ince parlak, altta koyu, yanlarda koyu. */
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fillRect(x, y, g, 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
  ctx.fillRect(x, y + k - 3, g, 3);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
  ctx.fillRect(x, y, 2, k);
  ctx.fillRect(x + g - 2, y, 2, k);

  /* Tam isabet: blogun uzerinden gecen altin parilti. */
  if (bl && bl.parla) {
    const t = (simdi - bl.parla) / 600;
    if (t < 1) {
      const sx = x - 30 + (g + 60) * t;
      const p = ctx.createLinearGradient(sx - 24, 0, sx + 24, 0);
      p.addColorStop(0, 'rgba(255, 220, 120, 0)');
      p.addColorStop(0.5, 'rgba(255, 230, 150, 0.75)');
      p.addColorStop(1, 'rgba(255, 220, 120, 0)');
      ctx.fillStyle = p;
      ctx.fillRect(x, y, g, k);
    }
  }
  ctx.restore();

  if (bl && bl.tam) {
    ctx.strokeStyle = 'rgba(255, 205, 105, 0.6)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + bas + 0.5, g - 1, k - bas - 1);
  }
}

/* Levhayi uc parcada ciz: iki uc kendi oraninda, orta blok genisligine
   gerilir. Kesilip daralan blokta da yuvarlak uclar bozulmuyor. */
function levhaCiz(x, y, g, boy, kat, gece) {
  const r = levhalar[kat % levhalar.length];
  const k = boy / r.naturalHeight;
  const ucKaynak = Math.round(r.naturalWidth * 0.18);
  const ucHedef = ucKaynak * k;
  /* Gece taslar kararsin (destekleyen tarayicida; desteklemeyen aynen cizer). */
  if (gece > 0) ctx.filter = `brightness(${(1 - gece * 0.38).toFixed(2)}) saturate(${(1 - gece * 0.2).toFixed(2)})`;
  if (g <= ucHedef * 2) {
    ctx.drawImage(r, x, y, g, boy);
  } else {
    ctx.drawImage(r, 0, 0, ucKaynak, r.naturalHeight, x, y, ucHedef, boy);
    ctx.drawImage(r, r.naturalWidth - ucKaynak, 0, ucKaynak, r.naturalHeight, x + g - ucHedef, y, ucHedef, boy);
    ctx.drawImage(r, ucKaynak, 0, r.naturalWidth - ucKaynak * 2, r.naturalHeight, x + ucHedef - 0.5, y, g - ucHedef * 2 + 1, boy);
  }
  ctx.filter = 'none';
}

/* Tam isabette levhanin uzerinden gecen altin parilti. */
function parilti(x, y, g, boy, gecen) {
  const t = gecen / 600;
  if (t >= 1) return;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 2, y + 2, g - 4, boy - 4, 6);
  ctx.clip();
  const sx = x - 30 + (g + 60) * t;
  const p = ctx.createLinearGradient(sx - 24, 0, sx + 24, 0);
  p.addColorStop(0, 'rgba(255, 240, 180, 0)');
  p.addColorStop(0.5, 'rgba(255, 245, 200, 0.8)');
  p.addColorStop(1, 'rgba(255, 240, 180, 0)');
  ctx.fillStyle = p;
  ctx.fillRect(x, y, g, boy);
  ctx.restore();
}

/* ---------- susler ---------- */

function mesaleCiz(bl, y, gece, simdi) {
  const sagda = Math.floor(bl.kat / 6) % 2 === 0;
  const x = sagda ? bl.x + bl.g + 1 : bl.x - 1;
  const yon = sagda ? 1 : -1;
  const my = y + BLOK_Y * 0.45;
  /* tutamak */
  ctx.strokeStyle = '#3b2a1e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, my + 4);
  ctx.lineTo(x + yon * 6, my - 2);
  ctx.stroke();
  /* alev: iki katmanli, titreyen */
  const titre = 0.8 + 0.2 * Math.sin(simdi / 70 + bl.kat) + 0.1 * Math.sin(simdi / 31);
  const ax = x + yon * 7, ay = my - 5;
  const hale = ctx.createRadialGradient(ax, ay, 1, ax, ay, 26 * titre);
  hale.addColorStop(0, `rgba(255, 170, 70, ${0.25 + gece * 0.35})`);
  hale.addColorStop(1, 'rgba(255, 170, 70, 0)');
  ctx.fillStyle = hale;
  ctx.fillRect(ax - 28, ay - 28, 56, 56);
  ctx.fillStyle = '#ff8a2a';
  ctx.beginPath();
  ctx.ellipse(ax, ay - 2, 3.4, 6.5 * titre, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffe08a';
  ctx.beginPath();
  ctx.ellipse(ax, ay, 1.8, 3.6 * titre, 0, 0, Math.PI * 2);
  ctx.fill();
}

function sancakCiz(bl, y, simdi) {
  if (bl.g < 40) return;
  const cx = bl.x + bl.g / 2;
  const en = 16, boy = BLOK_Y * 1.25;
  const dal = Math.sin(simdi / 400 + bl.kat) * 1.5;
  ctx.fillStyle = '#b8323a';
  ctx.beginPath();
  ctx.moveTo(cx - en / 2, y + 2);
  ctx.lineTo(cx + en / 2, y + 2);
  ctx.lineTo(cx + en / 2 + dal, y + boy);
  ctx.lineTo(cx + dal, y + boy - 6);
  ctx.lineTo(cx - en / 2 + dal, y + boy);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e6b84a';
  ctx.fillRect(cx - en / 2, y + 2, en, 2);
  ctx.font = '800 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffe9b0';
  ctx.fillText(String(bl.kat), cx + dal * 0.5, y + boy * 0.45);
}

/* Oyun bitince kulenin tepesine mazgalli tac ve bayrak. Oyun SIRASINDA
   cizilmiyor: kayan blok tam o satirda ve ustunu ortuyordu. */
function tacCiz(bl, y, kat, gece, simdi) {
  const disEn = 9, disBoy = levhaHazir() ? 0 : 8;
  const adet = Math.max(3, Math.floor(bl.g / (disEn * 2)));
  const ara = (bl.g - disEn) / (adet - 1);
  for (let i = 0; i < adet && disBoy > 0; i++) {
    const x = bl.x + i * ara;
    ctx.fillStyle = tasRengi(kat, gece, 6);
    ctx.fillRect(x, y - disBoy, disEn, disBoy);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(x, y - disBoy, disEn, 1.5);
  }
  const dx = bl.x + bl.g / 2;
  ctx.strokeStyle = '#d9d4c8';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(dx, y - disBoy);
  ctx.lineTo(dx, y - disBoy - 34);
  ctx.stroke();
  const dal = Math.sin(simdi / 220) * 3;
  ctx.fillStyle = '#d8434a';
  ctx.beginPath();
  ctx.moveTo(dx, y - disBoy - 34);
  ctx.quadraticCurveTo(dx + 12, y - disBoy - 32 + dal, dx + 22, y - disBoy - 29 + dal);
  ctx.lineTo(dx, y - disBoy - 22);
  ctx.closePath();
  ctx.fill();
}

function parcaciklariCiz() {
  for (const p of parcaciklar) {
    const kalan = 1 - p.yas / p.omur;
    if (p.tur === 'kivilcim') {
      ctx.fillStyle = `rgba(255, 220, 120, ${kalan})`;
      ctx.fillRect(p.x, p.y, p.r, p.r);
    } else {
      ctx.fillStyle = `rgba(255, 246, 230, ${0.35 * kalan})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (1.5 - kalan * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/* ---------- bitis ---------- */
async function oyunBitti() {
  if (bitti) return;
  bitti = true;
  aktif = null;
  SFX.gameOver();
  haptic.error();

  /* Perde sunucuyu BEKLEMIYOR: skor elimizde, once onu gosteriyoruz;
     rekor ve kazanilan $MH satirlari arkasindan ekleniyor. (Ayni cozum:
     tripletile, wheelrush.) */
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

  /* Oyuncu bu arada "Yeniden oyna"ya basmis olabilir. */
  if (!perde.hidden && satirlar.length > 1) {
    perdeMetin.innerHTML = mhHtml(satirlar.join(' · '));
    if (sonuc.isRecord) perdeIkon.className = 'overlay-ikon ik-rekor';
  }
}
