/* SANSLI CIVILER - top civilerin arasindan dusuyor, dustugu kova odulu
   veriyor. Bilinen "plinko" mekanigi.

   OYUN NEDEN DURUST

   Topun yolu GERCEKTEN rastgele: 12 satirin her birinde yazi-tura
   atiliyor (Math.random() < 0.5) ve top o yone sapiyor. Hicbir yerde
   "sonucu once sec, sonra topu oraya goturt" yok; animasyon atilan
   zarlari TAKIP ediyor, yonlendirmiyor.

   Bu onemli, cunku bu tur oyunlarin yaygin uygulamasi tersidir: once
   kazanc belirlenir, sonra top oraya surulur. O zaman ekranda gordugun
   sekme bir tiyatro olur. Burada sekme gercek karar.

   Sonuc: kova dagilimi 12 adimlik yazi-tura dagiliminin (binom) ta
   kendisi. 4096 esit olasi yoldan kacinin hangi kovaya dustugu
   asagida PAY dizisinde yaziyor ve test-sans.mjs bunu dogruluyor. */

import { initTelegram, haptic, showBackButton, backToHubOnResume } from '../../js/tg.js?v331';
import { registerTexts, t, applyStaticTexts } from '../../js/i18n-hook.js?v331';
import { SFX, soundToggleHtml, mountSoundToggle } from '../../js/audio.js?v331';
import { surumKontrol } from '../../js/guncel.js?v331';
import { fisOku, fisEkle, bahisAl, kasaBagla, kasaHtml, BAHISLER } from '../../js/fis.js?v331';
/* Sans matematigi AYRI dosyada (oran.js): tarayiciya dokunmadigi icin
   `node test-sans.mjs` ayni sayilari okuyup kasa payini denetliyor. */
import { SATIR, CARPAN, tur as turAt } from './oran.js?v331';

const GAME_ID = 'civi';

/* Surum tazeleyici: oteki oyunlarda store.js'i yuklemenin yan etkisi
   olarak calisiyor. Bu oyun sunucuyla hic konusmadigi icin store.js'e
   ihtiyaci yok; tazeleyiciyi dogrudan cagiriyor ki yeni surum cikinca
   oyuncu eski dosyalarla kalmasin. */
surumKontrol();

/* ---------- GORUNUM SAYILARI ----------

   Oranlar burada DEGIL, oran.js'te. Burada yalnizca cizimle ilgili
   olanlar duruyor. */

/* Kova renkleri: ortadan kenara dogru soguktan sicaga. Oyuncu carpani
   okumadan da nerenin iyi oldugunu goruyor. */
const KOVA_RENK = [
  '#ff4d4d', '#ff7a3d', '#ffab2e', '#ffd54a', '#9fd36a',
  '#4ecb8b', '#3f8fd4', '#4ecb8b', '#9fd36a', '#ffd54a',
  '#ffab2e', '#ff7a3d', '#ff4d4d',
];

const SATIR_SURE = 95;      /* bir satir inmesi, ms */
const ZIPLAMA = 0.3;        /* sekerken yukari kalkma, satir yuksekliginin kati */
const EN_COK_TOP = 24;      /* ayni anda havada - hizli dokunusta kilitlenmesin */
const REKOR_ANAHTAR = 'mh_civi_rekor';

registerTexts(GAME_ID, {
  title: 'Şanslı Çiviler',
  subtitle: 'Topu bırak, kovayı bekle',
  fis: 'FİŞ',
  best: 'EN BÜYÜK',
  bet: 'BAHİS',
  drop: 'Bırak',
  refill: 'Fiş yükle',
  backToHub: "Hub'a dön",
  hint: 'Bahsini seç, topu bırak. Top kendi yolunu kendi buluyor.',
  noFis: 'Fişin bitti',
  noFisText: '"Fiş yükle" düğmesi kasanı yeniden dolduruyor. Bedava, sınırsız — fişler oyun içi, $MH değil.',
  refillBtn: 'Fiş yükle',
  fairTitle: 'Nasıl çalışıyor?',
  fairText: 'Top her sırada yazı-tura atıyor: 12 sıra, 4096 olası yol. Sonuç önceden seçilmiyor — ekranda gördüğün sekmeler gerçek. Uzun vadede kasa payı %3,2.',
  ok: 'Tamam',
});

/* ---------- ekran ogeleri ---------- */

const tuval = document.getElementById('tuval');
const ctx = tuval.getContext('2d');
const rekorEl = document.getElementById('best');
const gecmisEl = document.getElementById('gecmis');
const birakBtn = document.getElementById('drop');
const yenileBtn = document.getElementById('refill');
const bahisSerit = document.getElementById('bets');
const perde = document.getElementById('overlay');
const perdeBaslik = document.getElementById('overlay-title');
const perdeMetin = document.getElementById('overlay-text');
const perdeBtn = document.getElementById('overlay-btn');
const perdeIkon = document.getElementById('overlay-ikon');

let G = 0, Y = 0;           /* tuvalin CSS olculeri */
let ust = 0, adim = 0, satirY = 0, kovaY = 0, kovaYuk = 0;
let bahis = BAHISLER[1];
let rekor = 0;
let toplar = [];
let gecmis = [];
let parlayan = new Map();   /* kova indeksi -> parlamanin bitis zamani */
let kasaCiz = () => {};
let sabitKatman = null;    /* zemin + civiler, bkz. sabitCiz() */

/* ---------- kurulum ---------- */

initTelegram();
applyStaticTexts();
showBackButton(eveDon);
backToHubOnResume();
document.querySelector('.head-right').insertAdjacentHTML('afterbegin', soundToggleHtml());
mountSoundToggle(document.getElementById('sound-toggle'));
document.querySelector('.scores').insertAdjacentHTML('afterbegin', kasaHtml(t('fis')));

rekor = rekorOku();
rekorEl.textContent = rekor.toLocaleString();

kasaCiz = kasaBagla({
  yenileBtn,
  yenilendi: () => {
    perde.hidden = true;
    dugmeleriTazele();
  },
});

bahisleriCiz();
document.getElementById('back-link').addEventListener('click', (e) => { e.preventDefault(); eveDon(); });
birakBtn.addEventListener('click', () => birakmayiDene());
tuval.addEventListener('pointerdown', (e) => { e.preventDefault(); birakmayiDene(); });
perdeBtn.addEventListener('click', () => { haptic.tap(); perde.hidden = true; });
document.getElementById('fair').addEventListener('click', () => {
  haptic.tap();
  perdeIkon.className = 'overlay-ikon ik-kasa';
  perdeBaslik.textContent = t('fairTitle');
  perdeMetin.textContent = t('fairText');
  perdeBtn.textContent = t('ok');
  /* Bir onceki perde "fis bitti" ise dugmeye kasa doldurma takilmis
     olabilir; bu perdede dugme yalnizca kapatiyor. */
  perdeBtn.onclick = null;
  perde.hidden = false;
});

addEventListener('resize', olcule);
document.addEventListener('langchange', () => { bahisleriCiz(); dugmeleriTazele(); });
olcule();
requestAnimationFrame(dongu);

function eveDon() {
  havadakileriIndir();
  window.location.href = '../../index.html';
}

/* HAVADAKI TOPLARIN PARASI KAYBOLMASIN. Bahis top birakilinca dusuluyor,
   kazanc top kovaya inince ekleniyor (~1,2 sn sonra). Oyuncu arada
   Hub'a donerse, Telegram'i kapatirsa ya da uygulamayi arka plana atarsa
   (arka planda animasyon durur, uzun donuste sayfa hub'a yonlenir) o
   toplarin kazanci HIC eklenmiyordu. Sonuc zaten atilmis: hemen indir. */
function havadakileriIndir() {
  const hepsi = toplar;
  toplar = [];
  for (const top of hepsi) topIndi(top);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) havadakileriIndir(); });
addEventListener('pagehide', havadakileriIndir);

function rekorOku() {
  try {
    const n = Math.floor(Number(localStorage.getItem(REKOR_ANAHTAR)));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

function rekorYaz(n) {
  try {
    localStorage.setItem(REKOR_ANAHTAR, String(n));
  } catch {
  }
}

/* ---------- olculer ----------

   Civi ucgeni tuvalin genisligine gore olceklenyor: 13 kova yan yana
   sigacak kadar yer birakiliyor, kalan bosluk ust ve alt pay oluyor. */
function olcule() {
  const alan = tuval.parentElement;
  G = Math.max(220, alan.clientWidth);
  Y = Math.max(300, alan.clientHeight);
  /* Tavan 2,5 (Coin Drop ve Wheel Rush ile ayni). 3 kat yogunluklu
     telefonda 3 ile her karede %44 fazla piksel boyaniyordu; 2,5'ta
     cizgi keskinligi gozle ayirt edilmiyor. */
  const o = Math.min(2.5, devicePixelRatio || 1);
  tuval.width = Math.round(G * o);
  tuval.height = Math.round(Y * o);
  tuval.style.width = G + 'px';
  tuval.style.height = Y + 'px';
  ctx.setTransform(o, 0, 0, o, 0, 0);
  sabitKatman = null;   /* olculer degisti: sabit katman yeniden cizilecek */

  /* Yatay adim: en alt satirda SATIR+1 civi var, iki yana da yarim
     adim pay gerekiyor. */
  adim = (G - 18) / (SATIR + 1);
  kovaYuk = Math.max(26, Math.min(40, Y * 0.1));
  ust = 16;
  /* Satir yuksekligi, kovalar ve ust pay cikarildiktan sonra kalan yer. */
  satirY = (Y - ust - kovaYuk - 10) / SATIR;
  kovaY = ust + SATIR * satirY + 6;
}

/* Satir i'de k numarali civinin merkezi. k, 0..i arasinda. */
function civiX(i, k) {
  return G / 2 + (k - i / 2) * adim;
}

function civiYer(i) {
  return ust + i * satirY;
}

/* ---------- bahis seridi ---------- */

function bahisleriCiz() {
  bahisSerit.innerHTML = '';
  for (const b of BAHISLER) {
    const d = document.createElement('button');
    d.type = 'button';
    d.className = 'bet' + (b === bahis ? ' secili' : '');
    d.textContent = b;
    d.addEventListener('click', () => {
      bahis = b;
      haptic.tap();
      bahisleriCiz();
      dugmeleriTazele();
    });
    bahisSerit.appendChild(d);
  }
}

function dugmeleriTazele() {
  const yeter = fisOku() >= bahis;
  birakBtn.disabled = !yeter;
  birakBtn.textContent = t('drop');
  for (const d of bahisSerit.querySelectorAll('.bet')) {
    d.classList.toggle('yetersiz', fisOku() < Number(d.textContent));
  }
  kasaCiz();
}

/* ---------- tur ---------- */

function birakmayiDene() {
  if (toplar.length >= EN_COK_TOP) return;

  if (!bahisAl(bahis)) {
    perdeIkon.className = 'overlay-ikon ik-kasa';
    perdeBaslik.textContent = t('noFis');
    perdeMetin.textContent = t('noFisText');
    perdeBtn.textContent = t('refillBtn');
    perde.hidden = false;
    /* Perdedeki dugme de kasayi doldursun; oyuncu alttaki dugmeyi
       aramak zorunda kalmasin. */
    perdeBtn.onclick = () => {
      haptic.tap();
      yenileBtn.click();
    };
    return;
  }
  perdeBtn.onclick = null;

  /* ISTE RASTGELELIK: oran.js'teki tur() 12 bagimsiz yazi-tura atiyor.
     Sonuc buradan cikiyor, baska hicbir yerden. Animasyon bu yolu
     TAKIP ediyor, yonlendirmiyor. */
  const { yol, kova } = turAt();

  toplar.push({ yol, kova, bahis, baslangic: performance.now() });
  SFX.coinDrop();
  haptic.tap();
  dugmeleriTazele();
}

function topIndi(top) {
  const carpan = CARPAN[top.kova];
  const kazanc = Math.round(top.bahis * carpan);
  if (kazanc > 0) fisEkle(kazanc);

  gecmis.unshift({ carpan, kazanc });
  if (gecmis.length > 10) gecmis.pop();
  gecmisCiz();

  parlayan.set(top.kova, performance.now() + 420);
  jetonPatlat(top.kova, carpan);

  if (kazanc > rekor) {
    rekor = kazanc;
    rekorEl.textContent = rekor.toLocaleString();
    rekorYaz(rekor);
  }

  if (carpan >= 5) {
    SFX.coinBig();
    haptic.success();
  } else if (carpan >= 1) {
    SFX.coin();
    haptic.tap();
  } else {
    SFX.place();
  }

  dugmeleriTazele();
}

function gecmisCiz() {
  gecmisEl.innerHTML = gecmis
    .map((g) => {
      const sinif = g.carpan >= 5 ? 'buyuk' : g.carpan >= 1 ? 'orta' : 'kucuk';
      return `<span class="gec ${sinif}">${bicim(g.carpan)}×</span>`;
    })
    .join('');
}

function bicim(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ',');
}

/* ---------- CIZIM ----------

   Tek piksel gorsel indirilmiyor; "premium" gorunum su dort seyden
   geliyor ve hepsi tarayicinin kendi 2D tuvalinde bedava:

     1. ISIK YONU. Her sey sol ustten aydinlatiliyor: civinin parlak
        noktasi solda ust, golgesi sagda alt. Tutarli isik, duz
        dairelerin kabartma gorunmesini sagliyor.
     2. YUMUSAK GOLGE (shadowBlur). Kovalar ve top zemine oturmuyor,
        uzerinde duruyor.
     3. GECIS (gradient). Duz renk dolgu hicbir yerde yok; kovalarda
        dikey, topta kuresel gecis var.
     4. GEC OLAYLAR. Civiye carpma kivilcimi, kovanin sarsilmasi,
        kazanirken ucusan jetonlar - hepsi kisa omurlu parcaciklar. */

/* Isik yonu: butun golgeler ve parlamalar bu aciyi kullaniyor. */
const ISIK = { x: -0.32, y: -0.36 };

let kivilcimlar = [];   /* civiye carpma anlari */
let jetonlar = [];      /* kazanc patlamasi */
let sonCizim = performance.now();

function dongu(simdi) {
  const dt = Math.min(0.05, (simdi - sonCizim) / 1000);
  sonCizim = simdi;

  ctx.clearRect(0, 0, G, Y);
  sabitCiz();
  kivilcimlariCiz();
  kovalariCiz(simdi);
  toplariCiz(simdi);
  parcaciklariIsle(dt);
  requestAnimationFrame(dongu);
}

/* Sahnenin kendi isigi: tepede topun dustugu yere dogru hafif bir
   huzme, altta kovalarin uzerinde sicak bir yansima. CSS'teki zemin
   gecisinin uzerine biniyor. */
function zeminCiz(c) {
  const huzme = c.createRadialGradient(G / 2, 0, 0, G / 2, 0, Y * 0.55);
  huzme.addColorStop(0, 'rgba(255, 225, 160, 0.10)');
  huzme.addColorStop(1, 'rgba(255, 225, 160, 0)');
  c.fillStyle = huzme;
  c.fillRect(0, 0, G, Y);

  const yansima = c.createLinearGradient(0, kovaY - kovaYuk, 0, kovaY);
  yansima.addColorStop(0, 'rgba(255, 190, 90, 0)');
  yansima.addColorStop(1, 'rgba(255, 190, 90, 0.10)');
  c.fillStyle = yansima;
  c.fillRect(0, kovaY - kovaYuk, G, kovaYuk);
}

function civileriCiz(c) {
  const r = Math.max(2.4, Math.min(4.6, adim * 0.12));

  for (let i = 0; i < SATIR; i++) {
    const y = civiYer(i);
    for (let k = 0; k <= i; k++) {
      const x = civiX(i, k);

      /* Hale: civinin cevresine dusen yumusak isik. Ucgenin tamamina
         derinlik veren sey bu; tek basina beyaz noktalar yassi
         duruyordu. */
      const hale = c.createRadialGradient(x, y, r * 0.5, x, y, r * 2.6);
      hale.addColorStop(0, 'rgba(255, 245, 215, 0.22)');
      hale.addColorStop(1, 'rgba(255, 245, 215, 0)');
      c.fillStyle = hale;
      c.beginPath();
      c.arc(x, y, r * 2.6, 0, Math.PI * 2);
      c.fill();

      /* Govde: sol ustten aydinlanan kuresel gecis. */
      const govde = c.createRadialGradient(
        x + ISIK.x * r, y + ISIK.y * r, r * 0.15, x, y, r,
      );
      govde.addColorStop(0, '#ffffff');
      govde.addColorStop(0.55, '#e4e8f5');
      govde.addColorStop(1, '#8e94ad');
      c.fillStyle = govde;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
  }

}

/* SABIT KATMAN (20 Kasim). Zemin isigi ve 78 civi hicbir karede
   degismiyor ama her karede 156 radyal gecisle bastan ciziliyordu
   (olculdu: Mac'te kare basina ~1,4 ms; telefonda bunun 3-5 kati).
   Bir kez ayri bir tuvale cizilir, her karede tek drawImage ile basilir.
   Olculer degisince (olcule) bos birakilir ve yeniden kurulur.
   Kovalar burada DEGIL: carpinca ziplayip parliyorlar. */
function sabitCiz() {
  if (!sabitKatman) {
    sabitKatman = document.createElement('canvas');
    sabitKatman.width = tuval.width;
    sabitKatman.height = tuval.height;
    const c = sabitKatman.getContext('2d');
    c.setTransform(tuval.width / G, 0, 0, tuval.height / Y, 0, 0);
    zeminCiz(c);
    civileriCiz(c);
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(sabitKatman, 0, 0);
  ctx.restore();
}

function kivilcimlariCiz() {
  const r = Math.max(2.4, Math.min(4.6, adim * 0.12));
  /* Kivilcimlar civilerin USTUNDE: carpma ani gorunur kalsin. */
  for (const k of kivilcimlar) {
    const kalan = 1 - k.yas / k.omur;
    const yari = r * (1 + 2.4 * (1 - kalan));
    ctx.globalAlpha = kalan * 0.85;
    const p = ctx.createRadialGradient(k.x, k.y, 0, k.x, k.y, yari);
    p.addColorStop(0, 'rgba(255, 255, 255, 1)');
    p.addColorStop(0.4, 'rgba(255, 222, 140, 0.7)');
    p.addColorStop(1, 'rgba(255, 200, 80, 0)');
    ctx.fillStyle = p;
    ctx.beginPath();
    ctx.arc(k.x, k.y, yari, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function kovalariCiz(simdi) {
  const genislik = adim;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const yazi = Math.max(8, Math.min(13, adim * 0.42));

  for (let k = 0; k <= SATIR; k++) {
    const parlakBitis = parlayan.get(k) || 0;
    const parlak = parlakBitis > simdi;
    /* Carpma ani kovayi asagi bastiriyor ve geri yayliyor. */
    const bas = parlak ? Math.sin((parlakBitis - simdi) / 420 * Math.PI) * 3 : 0;
    const x = civiX(SATIR, k) - genislik / 2 + 1;
    const y = kovaY + bas;
    const g = genislik - 2;
    const renk = KOVA_RENK[k];

    /* Altta yumusak golge: kova yuzeye yapismiyor, uzerinde duruyor. */
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;

    const dolgu = ctx.createLinearGradient(0, y, 0, y + kovaYuk);
    dolgu.addColorStop(0, acikla(renk, 0.26));
    dolgu.addColorStop(0.5, renk);
    dolgu.addColorStop(1, acikla(renk, -0.3));
    ctx.fillStyle = dolgu;
    yuvarlakKutu(x, y, g, kovaYuk, 6);
    ctx.fill();
    ctx.restore();

    /* Ust kenarda ince cam parlamasi. */
    const cam = ctx.createLinearGradient(0, y, 0, y + kovaYuk * 0.45);
    cam.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
    cam.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = cam;
    yuvarlakKutu(x + 1.5, y + 1.5, g - 3, kovaYuk * 0.45, 5);
    ctx.fill();

    if (parlak) {
      const guc = (parlakBitis - simdi) / 420;
      ctx.save();
      ctx.globalAlpha = guc;
      ctx.shadowColor = renk;
      ctx.shadowBlur = 18;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.lineWidth = 2;
      yuvarlakKutu(x, y, g, kovaYuk, 6);
      ctx.stroke();
      ctx.restore();
    }

    /* Yazi: koyu kovada beyaz, acik kovada koyu; ikisinde de ince
       govde golgesi okunurlugu artiriyor. */
    const koyuZemin = k === 6;
    ctx.font = `800 ${yazi}px system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = koyuZemin ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.28)';
    ctx.fillText(bicim(CARPAN[k]) + '×', x + g / 2, y + kovaYuk / 2 + 1);
    ctx.fillStyle = koyuZemin ? '#ffffff' : '#2a1608';
    ctx.fillText(bicim(CARPAN[k]) + '×', x + g / 2, y + kovaYuk / 2);
  }
}

/* Bir rengi aydinlatir (oran > 0) ya da koyultur (oran < 0).
   Kovalarin dikey gecisi tek bir renkten tureyebilsin diye var:
   her kova icin uc renk elle yazmak on dokuz sayi demekti. */
function acikla(hex, oran) {
  const n = parseInt(hex.slice(1), 16);
  const kanal = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const y = oran >= 0 ? v + (255 - v) * oran : v * (1 + oran);
    return Math.max(0, Math.min(255, Math.round(y)));
  });
  return `rgb(${kanal[0]},${kanal[1]},${kanal[2]})`;
}

function yuvarlakKutu(x, y, g, y2, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + g, y, x + g, y + y2, r);
  ctx.arcTo(x + g, y + y2, x, y + y2, r);
  ctx.arcTo(x, y + y2, x, y, r);
  ctx.arcTo(x, y, x + g, y, r);
  ctx.closePath();
}

function toplariCiz(simdi) {
  const r = Math.max(3.6, Math.min(7.5, adim * 0.21));
  const kalan = [];

  /* Jetonlar toplarin ALTINDA cizilsin diye once onlar. */
  jetonlariCiz();

  for (const top of toplar) {
    const gecen = simdi - top.baslangic;
    const satirNo = Math.floor(gecen / SATIR_SURE);

    if (satirNo >= SATIR) {
      topIndi(top);
      continue;
    }
    kalan.push(top);

    /* Yeni bir civiye vardiysa kivilcim birak. */
    if (satirNo > (top.sonSatir ?? -1)) {
      top.sonSatir = satirNo;
      kivilcimlar.push({
        x: civiX(satirNo, topKonum(top, satirNo)),
        y: civiYer(satirNo),
        yas: 0, omur: 0.22,
      });
    }

    const p = (gecen % SATIR_SURE) / SATIR_SURE;
    const kSol = topKonum(top, satirNo);
    const kSag = topKonum(top, satirNo + 1);
    const x0 = civiX(satirNo, kSol);
    const x1 = satirNo + 1 >= SATIR ? civiX(SATIR, kSag) : civiX(satirNo + 1, kSag);
    const y0 = civiYer(satirNo);
    const y1 = satirNo + 1 >= SATIR ? kovaY : civiYer(satirNo + 1);

    const x = x0 + (x1 - x0) * p;
    const y = y0 + (y1 - y0) * p - 4 * p * (1 - p) * satirY * ZIPLAMA;

    /* IZ: topun bir onceki uc karesi, sonerek. Hiz hissini veren sey
       bu; tek daire duragan goruniyordu. */
    top.iz = top.iz || [];
    top.iz.push({ x, y });
    if (top.iz.length > 5) top.iz.shift();
    for (let i = 0; i < top.iz.length - 1; i++) {
      const o = top.iz[i];
      const guc = (i + 1) / top.iz.length;
      ctx.globalAlpha = guc * 0.28;
      ctx.fillStyle = '#f5b942';
      ctx.beginPath();
      ctx.arc(o.x, o.y, r * (0.4 + 0.5 * guc), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    topCiz(x, y, r);
  }

  toplar = kalan;
}

/* Altin top: sicak hale, kuresel gecis, tek parlama noktasi. */
function topCiz(x, y, r) {
  const hale = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 2.4);
  hale.addColorStop(0, 'rgba(255, 196, 80, 0.35)');
  hale.addColorStop(1, 'rgba(255, 196, 80, 0)');
  ctx.fillStyle = hale;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.4, 0, Math.PI * 2);
  ctx.fill();

  const govde = ctx.createRadialGradient(
    x + ISIK.x * r, y + ISIK.y * r, r * 0.1, x, y, r,
  );
  govde.addColorStop(0, '#fffbe8');
  govde.addColorStop(0.35, '#ffd977');
  govde.addColorStop(0.78, '#f0a92f');
  govde.addColorStop(1, '#a86a12');
  ctx.fillStyle = govde;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.ellipse(x + ISIK.x * r * 1.1, y + ISIK.y * r * 1.1,
              r * 0.26, r * 0.18, -0.7, 0, Math.PI * 2);
  ctx.fill();
}

function jetonlariCiz() {
  for (const j of jetonlar) {
    const kalan = 1 - j.yas / j.omur;
    ctx.globalAlpha = Math.max(0, kalan);
    const r = j.r * (0.6 + 0.4 * kalan);
    const g = ctx.createRadialGradient(j.x - r * 0.3, j.y - r * 0.3, r * 0.1, j.x, j.y, r);
    g.addColorStop(0, '#fff3cf');
    g.addColorStop(1, j.renk);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(j.x, j.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function parcaciklariIsle(dt) {
  for (const k of kivilcimlar) k.yas += dt;
  kivilcimlar = kivilcimlar.filter((k) => k.yas < k.omur);

  for (const j of jetonlar) {
    j.yas += dt;
    j.x += j.vx * dt;
    j.y += j.vy * dt;
    j.vy += 620 * dt;
  }
  jetonlar = jetonlar.filter((j) => j.yas < j.omur);
}

/* Kazanilan kovadan yukari sacilan jetonlar. Sayi carpanla buyuyor:
   0,2x'te hic yok, 50x'te avuc dolusu. */
function jetonPatlat(kova, carpan) {
  if (carpan < 1) return;
  const adet = Math.min(26, Math.round(4 + carpan * 1.6));
  const x = civiX(SATIR, kova);
  const renk = KOVA_RENK[kova];
  for (let i = 0; i < adet; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.5;
    const h = 150 + Math.random() * 260;
    jetonlar.push({
      x: x + (Math.random() - 0.5) * adim * 0.6,
      y: kovaY + kovaYuk * 0.4,
      vx: Math.cos(a) * h, vy: Math.sin(a) * h,
      r: 2.4 + Math.random() * 2.6,
      renk,
      yas: 0, omur: 0.55 + Math.random() * 0.45,
    });
  }
}

/* Topun `satirNo` satirina geldiginde kacinci civide oldugu: ilk
   satirNo adimda kac kez saga saptiysa o. */
function topKonum(top, satirNo) {
  let k = 0;
  for (let i = 0; i < satirNo; i++) if (top.yol[i]) k++;
  return k;
}
