/* KAMIKAZE - ucak tirmaniyor, carpan buyuyor, bir yerde dusuyor.
   Oyuncunun tek karari: ne zaman cekilecegi.

   NEDEN DURUST

   Dusus noktasi TUR BASLARKEN belirleniyor ve oyuncunun ne yaptigina
   bakmadan sabit kaliyor. Yani:

     - Bahsin buyuk olmasi dusme noktasini erkene almiyor.
     - "Cek" dugmesine yaklasmak ucagi dusurmuyor.
     - Oyuncu kazanmaya basladi diye oran degismiyor.

   Bu tur oyunlarin kotu uygulamalarinda tam bunlar yapilir; burada
   yapilmiyor ve kod tek bakista gosteriyor: dusus noktasi
   `dususNoktasi()` ile bir kez uretiliyor, hicbir yerde bahse, kasaya
   ya da oyuncunun gecmisine bakilmiyor.

   FORMUL VE KASA PAYI

     dusus = 0,97 / (1 - U),   U ~ duzgun dagilim [0,1)

   Oyuncu hedefi T'de cekmeye calisirsa kazanma olasiligi tam olarak
   0,97/T oluyor, beklenen geri odeme T x 0,97/T = 0,97. Yani HANGI
   hedefi secerse secsin kasa payi %3 - "dogru strateji" diye bir sey
   yok, cesaret meselesi. test-sans.mjs bunu dogruluyor.

   1,00x'te dusme olasiligi %3,9 (U < 0,0396): ucak kalkar kalkmaz
   dusen tur. Bu formulun dogal sonucu, eklenmis bir ceza degil. */

import { initTelegram, haptic, showBackButton, backToHubOnResume } from '../../js/tg.js?v331';
import { registerTexts, t, applyStaticTexts } from '../../js/i18n-hook.js?v331';
import { SFX, soundToggleHtml, mountSoundToggle } from '../../js/audio.js?v331';
import { surumKontrol } from '../../js/guncel.js?v331';
import { fisOku, fisEkle, bahisAl, kasaBagla, kasaHtml, BAHISLER } from '../../js/fis.js?v331';
/* Sans matematigi AYRI dosyada (oran.js): tarayiciya dokunmadigi icin
   `node test-sans.mjs` ayni sayilari okuyup kasa payini denetliyor. */
import { TAVAN, dususNoktasi, carpanAt } from './oran.js?v331';

const GAME_ID = 'kamikaze';

surumKontrol();

/* Dusus sonrasi perdenin acik kalma suresi, ms. */
const BEKLE = 1600;

const REKOR_ANAHTAR = 'mh_kamikaze_rekor';

registerTexts(GAME_ID, {
  title: 'Kamikaze',
  subtitle: 'Düşmeden çek',
  fis: 'FİŞ',
  best: 'EN BÜYÜK',
  bet: 'BAHİS',
  takeoff: 'Kalk',
  cashout: 'Çek {tutar}',
  refill: 'Fiş yükle',
  backToHub: "Hub'a dön",
  hint: 'Uçak tırmandıkça çarpan büyüyor. Düşmeden önce çek.',
  crashed: 'Düştü',
  crashedText: '{carpan}× — bu turda uçak orada düştü.',
  cashed: 'Çektin!',
  cashedText: '{carpan}× · +{tutar} fiş',
  noFis: 'Fişin bitti',
  noFisText: '"Fiş yükle" düğmesi kasanı yeniden dolduruyor. Bedava, sınırsız — fişler oyun içi, $MH değil.',
  refillBtn: 'Fiş yükle',
  fairTitle: 'Nasıl çalışıyor?',
  fairText: 'Düşüş noktası tur başlarken bir kez çekiliyor ve sonra değişmiyor: bahsin, kasan ve geçmişin hiçbir etkisi yok. Formül 0,97 ÷ (1 − rastgele). Hangi çarpanda çekersen çek kasa payı %3.',
  ok: 'Tamam',
});

/* ---------- ekran ogeleri ---------- */

const tuval = document.getElementById('tuval');
const ctx = tuval.getContext('2d');
const rekorEl = document.getElementById('best');
const gecmisEl = document.getElementById('gecmis');
const anaBtn = document.getElementById('main-btn');
const yenileBtn = document.getElementById('refill');
const bahisSerit = document.getElementById('bets');
const perde = document.getElementById('overlay');
const perdeBaslik = document.getElementById('overlay-title');
const perdeMetin = document.getElementById('overlay-text');
const perdeBtn = document.getElementById('overlay-btn');
const perdeIkon = document.getElementById('overlay-ikon');

let G = 0, Y = 0;
let bahis = BAHISLER[1];
let rekor = 0;
let gecmis = [];
let kasaCiz = () => {};

/* Tur durumu. 'bos' = bekliyor, 'ucus' = havada, 'bitti' = sonuc perdesi */
let durum = 'bos';
let tur = null;             /* { bahis, dusus, baslangic } */
let carpan = 1;
let iz = [];                /* ucagin gectigi noktalar */
let parcalar = [];          /* patlama */
let sarsinti = 0;
let yildizlar = [];
/* Bulutlar da yildizlar gibi BIR KEZ uretiliyor; her karede rastgele
   konan bulut titreyen bir gurultuye donuyordu.

   Bildirim burada, cizim bolumunde DEGIL: olcule() acilista
   bulutlariKur() cagiriyor ve `let` bildirimi dosyanin altinda
   kalirsa o cagri TDZ hatasi veriyor (fonksiyon hoist edilir, let
   edilmez). Oyun bembeyaz aciliyordu. */
let bulutlar = [];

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
anaBtn.addEventListener('click', anaDugme);
document.getElementById('fair').addEventListener('click', () => {
  haptic.tap();
  perdeIkon.className = 'overlay-ikon ik-kasa';
  perdeBaslik.textContent = t('fairTitle');
  perdeMetin.textContent = t('fairText');
  perdeBtn.textContent = t('ok');
  perdeBtn.onclick = null;
  perde.hidden = false;
});
perdeBtn.addEventListener('click', () => { haptic.tap(); perde.hidden = true; });

addEventListener('resize', olcule);
document.addEventListener('langchange', () => { bahisleriCiz(); dugmeleriTazele(); });
olcule();
dugmeleriTazele();
requestAnimationFrame(dongu);

function eveDon() {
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
  try {
    localStorage.setItem(REKOR_ANAHTAR, String(n));
  } catch {
  }
}

function olcule() {
  const alan = tuval.parentElement;
  G = Math.max(220, alan.clientWidth);
  Y = Math.max(220, alan.clientHeight);
  /* Tavan 2,5 (Coin Drop ve Wheel Rush ile ayni). 3 kat yogunluklu
     telefonda 3 ile her karede %44 fazla piksel boyaniyordu; 2,5'ta
     cizgi keskinligi gozle ayirt edilmiyor. */
  const o = Math.min(2.5, devicePixelRatio || 1);
  tuval.width = Math.round(G * o);
  tuval.height = Math.round(Y * o);
  tuval.style.width = G + 'px';
  tuval.style.height = Y + 'px';
  ctx.setTransform(o, 0, 0, o, 0, 0);

  /* Yildizlar ve bulutlar sahne olcusune gore BIR KEZ dagitiliyor;
     her karede yeniden rastgele konmasi titreme yapiyordu. */
  bulutlariKur();
  yildizlar = [];
  for (let i = 0; i < 64; i++) {
    yildizlar.push({
      x: Math.random() * G,
      y: Math.random() * Y * 0.8,
      r: 0.5 + Math.random() * 1.1,
      p: Math.random(),
    });
  }
}

/* ---------- tur ---------- */

function anaDugme() {
  if (durum === 'ucus') { cek(); return; }
  kalk();
}

/* Sonuc perdesindeki dugme "Kalk" yaziyor ama yalnizca perdeyi
   kapatiyordu: oyuncu yaziyi okuyup basiyor, hicbir sey olmuyordu.
   Artik gercekten kalkis yapiyor. */
function perdedenKalk() {
  haptic.tap();
  yeniTur();
  kalk();
}

function kalk() {
  if (!bahisAl(bahis)) {
    perdeIkon.className = 'overlay-ikon ik-kasa';
    perdeBaslik.textContent = t('noFis');
    perdeMetin.textContent = t('noFisText');
    perdeBtn.textContent = t('refillBtn');
    perdeBtn.onclick = () => { haptic.tap(); yenileBtn.click(); };
    perde.hidden = false;
    return;
  }
  perdeBtn.onclick = null;
  perde.hidden = true;

  tur = { bahis, dusus: dususNoktasi(), baslangic: performance.now() };
  durum = 'ucus';
  carpan = 1;
  sonTutar = -1;   /* yeni tur: dugme ilk karede mutlaka yazilsin */
  iz = [];
  parcalar = [];
  SFX.pour();
  haptic.tap();
  dugmeleriTazele();
}

function cek() {
  if (durum !== 'ucus' || !tur) return;
  const m = carpan;
  const kazanc = Math.round(tur.bahis * m);
  fisEkle(kazanc);
  durum = 'bitti';

  if (kazanc > rekor) {
    rekor = kazanc;
    rekorEl.textContent = rekor.toLocaleString();
    rekorYaz(rekor);
  }

  gecmisEkle(m, true);
  SFX.coinBig();
  haptic.success();

  perdeIkon.className = 'overlay-ikon ik-tamam';
  perdeBaslik.textContent = t('cashed');
  perdeMetin.textContent = t('cashedText', { carpan: bicim(m), tutar: kazanc.toLocaleString() });
  perdeBtn.textContent = t('takeoff');
  perde.hidden = false;
  perdeBtn.onclick = perdedenKalk;

  tur = null;
  dugmeleriTazele();
  setTimeout(() => { if (durum === 'bitti') yeniTur(); }, BEKLE);
}

function dustu() {
  const m = tur.dusus;
  durum = 'bitti';
  gecmisEkle(m, false);
  SFX.gameOver();
  haptic.error();
  sarsinti = 1;

  /* Patlama: ucagin son konumundan sacilan parcalar. */
  const son = iz[iz.length - 1] || { x: G / 2, y: Y / 2 };
  /* Iki tur parcacik: hizli ve parlak KIVILCIM, yavas ve agir DUMAN.
     Tek tur kullanildiginda patlama havai fisek gibi duruyordu;
     dumanin geride kalmasi carpmaya agirlik veriyor. */
  for (let i = 0; i < 30; i++) {
    const a = Math.random() * Math.PI * 2;
    const h = 90 + Math.random() * 280;
    parcalar.push({
      tur: 'kivilcim',
      x: son.x, y: son.y,
      vx: Math.cos(a) * h, vy: Math.sin(a) * h,
      r: 2.2 + Math.random() * 3.4,
      yas: 0, omur: 0.45 + Math.random() * 0.45,
    });
  }
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * Math.PI * 2;
    const h = 20 + Math.random() * 70;
    parcalar.push({
      tur: 'duman',
      x: son.x, y: son.y,
      vx: Math.cos(a) * h, vy: Math.sin(a) * h - 30,
      r: 10 + Math.random() * 16,
      yas: 0, omur: 0.9 + Math.random() * 0.7,
    });
  }

  perdeIkon.className = 'overlay-ikon ik-kaza';
  perdeBaslik.textContent = t('crashed');
  perdeMetin.textContent = t('crashedText', { carpan: bicim(m) });
  perdeBtn.textContent = t('takeoff');
  perde.hidden = false;
  perdeBtn.onclick = perdedenKalk;

  tur = null;
  dugmeleriTazele();
  setTimeout(() => { if (durum === 'bitti') yeniTur(); }, BEKLE);
}

function yeniTur() {
  durum = 'bos';
  carpan = 1;
  iz = [];
  perde.hidden = true;
  dugmeleriTazele();
}

function gecmisEkle(m, kazandi) {
  gecmis.unshift({ m, kazandi });
  if (gecmis.length > 12) gecmis.pop();
  gecmisEl.innerHTML = gecmis
    .map((g) => {
      const sinif = g.m >= 10 ? 'buyuk' : g.m >= 2 ? 'orta' : 'kucuk';
      return `<span class="gec ${sinif}">${bicim(g.m)}×</span>`;
    })
    .join('');
}

function bicim(n) {
  return n.toFixed(2).replace('.', ',');
}

/* ---------- dugmeler ---------- */

function bahisleriCiz() {
  bahisSerit.innerHTML = '';
  for (const b of BAHISLER) {
    const d = document.createElement('button');
    d.type = 'button';
    d.className = 'bet' + (b === bahis ? ' secili' : '');
    d.textContent = b;
    d.addEventListener('click', () => {
      /* Ucus sirasinda bahis degismiyor: bu turun bahsi zaten
         kasadan dustu, degistirmek yanlis odeme olurdu. */
      if (durum === 'ucus') return;
      bahis = b;
      haptic.tap();
      bahisleriCiz();
      dugmeleriTazele();
    });
    bahisSerit.appendChild(d);
  }
}

function dugmeleriTazele() {
  if (durum === 'ucus') {
    anaBtn.classList.add('cekme');
    anaBtn.disabled = false;
    anaBtn.textContent = t('cashout', { tutar: Math.round(tur.bahis * carpan).toLocaleString() });
  } else {
    anaBtn.classList.remove('cekme');
    anaBtn.disabled = fisOku() < bahis;
    anaBtn.textContent = t('takeoff');
  }
  for (const d of bahisSerit.querySelectorAll('.bet')) {
    d.classList.toggle('yetersiz', fisOku() < Number(d.textContent));
    d.classList.toggle('kilit', durum === 'ucus');
  }
  kasaCiz();
}

/* ---------- cizim ---------- */

let sonKare = performance.now();
let sonTutar = -1;          /* cek dugmesine en son yazilan tutar */

function dongu(simdi) {
  const dt = Math.min(0.05, (simdi - sonKare) / 1000);
  sonKare = simdi;

  if (durum === 'ucus') {
    const t_s = (simdi - tur.baslangic) / 1000;
    carpan = carpanAt(t_s);

    if (carpan >= tur.dusus) {
      /* Gosterilen carpan dusus noktasini gecmesin. */
      carpan = tur.dusus;
      izEkle(t_s);
      dustu();
    } else if (carpan >= TAVAN) {
      carpan = TAVAN;
      cek();
    } else {
      izEkle(t_s);
      /* Dugmedeki tutar carpanla birlikte buyuyor. */
      /* Yalnizca TUTAR DEGISINCE yazilir. Eskiden her karede (60/sn)
         yaziliyordu; ayni metni yazmak bile dugmeyi yeniden olcturup
         sayfayi yeniden duzenliyor. Tutar saniyede birkac kez degisiyor. */
      const tutar = Math.round(tur.bahis * carpan);
      if (tutar !== sonTutar) {
        sonTutar = tutar;
        anaBtn.textContent = t('cashout', { tutar: tutar.toLocaleString() });
      }
    }
  }

  parcalariIsle(dt);
  sarsinti = Math.max(0, sarsinti - dt * 3);

  ciz(simdi);
  requestAnimationFrame(dongu);
}

/* Ucagin konumu. Iki eksen de doyuma giden egri: ucak hicbir zaman
   kenardan tasmiyor, ama hep ilerliyormus gibi duruyor. Klasik
   "tirmanan egri" gorunumu buradan geliyor. */
function ucakYeri(t_s) {
  const ilerle = 1 - Math.exp(-t_s / 5.5);
  const tirman = 1 - Math.exp(-t_s / 7.5);
  return {
    x: G * 0.10 + G * 0.74 * ilerle,
    y: Y * 0.90 - Y * 0.72 * tirman,
  };
}

function izEkle(t_s) {
  const p = ucakYeri(t_s);
  iz.push(p);
  if (iz.length > 400) iz.shift();
}

function parcalariIsle(dt) {
  for (const p of parcalar) {
    p.yas += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 420 * dt;      /* yercekimi */
  }
  parcalar = parcalar.filter((p) => p.yas < p.omur);
}

/* ---------- SAHNE ----------

   Tek piksel gorsel indirilmiyor. Derinlik su siralamadan geliyor,
   uzaktan yakina: ufuk isigi -> yildizlar -> uzak bulut katmani ->
   yakin bulut katmani -> egri -> ucak -> patlama -> carpan.

   Katmanlar FARKLI HIZDA kayiyor (paralaks): uzak bulutlar yavas,
   yakin bulutlar hizli. Ucak aslinda yerinde duruyor ve dunya
   altindan geciyor - "yukseliyorum" hissi bundan geliyor. */

function bulutlariKur() {
  bulutlar = [];
  for (let i = 0; i < 9; i++) {
    bulutlar.push({
      x: Math.random(),               /* 0-1, genislige gore */
      /* Ust bolge BOS birakiliyor (0,45'ten basliyor): bulutlar
         carpanin arkasina gelince sayinin cevresinde gri lekeler
         gibi duruyordu, gozle bakinca hemen belli oldu. */
      y: 0.45 + Math.random() * 0.5,
      r: 0.14 + Math.random() * 0.20,
      /* Uzak bulut (derinlik 0,35) yavas kayiyor, yakin (1,0) hizli. */
      derinlik: 0.35 + Math.random() * 0.65,
    });
  }
}

function ciz(simdi) {
  ctx.save();
  if (sarsinti > 0) {
    ctx.translate((Math.random() - 0.5) * 8 * sarsinti, (Math.random() - 0.5) * 8 * sarsinti);
  }

  /* Yukseklik 0-1: butun katmanlar buna bakiyor. Logaritmik, cunku
     carpan ussel buyuyor; dogrusal alinirsa gokyuzu ilk saniyede
     kararip sonra hic degismiyordu. */
  const yukseklik = Math.min(1, Math.log(Math.max(1, carpan)) / Math.log(25));

  gokCiz(yukseklik, simdi);
  bulutCiz(yukseklik);
  izCiz();
  if (durum === 'ucus') ucakCiz(simdi);
  parcalariCiz();
  carpanCiz(simdi);
  ctx.restore();
}

function gokCiz(yukseklik, simdi) {
  /* Uc duraklı gecis: yerde sicak alacakaranlik, tepede uzay. */
  const g = ctx.createLinearGradient(0, 0, 0, Y);
  g.addColorStop(0, karistir([22, 28, 62], [4, 5, 16], yukseklik));
  g.addColorStop(0.55, karistir([38, 42, 86], [8, 10, 26], yukseklik));
  g.addColorStop(1, karistir([92, 60, 96], [16, 16, 38], yukseklik));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, G, Y);

  /* UFUK ISIGI: sol altta batan gunes. Yukseldikce soluyor - yere
     olan baglantiyi koparan sey bu. */
  const guc = 1 - yukseklik;
  if (guc > 0.02) {
    const u = ctx.createRadialGradient(G * 0.16, Y * 0.93, 0, G * 0.16, Y * 0.93, Y * 0.62);
    u.addColorStop(0, `rgba(255, 152, 86, ${0.40 * guc})`);
    u.addColorStop(0.45, `rgba(214, 96, 128, ${0.18 * guc})`);
    u.addColorStop(1, 'rgba(214, 96, 128, 0)');
    ctx.fillStyle = u;
    ctx.fillRect(0, 0, G, Y);
  }

  /* YILDIZLAR: yukseldikce aciliyor, her biri kendi hizinda
     titresiyor (sabit parlaklik cansiz duruyordu). */
  for (const s of yildizlar) {
    const titre = 0.65 + 0.35 * Math.sin(simdi / 420 + s.p * 9);
    ctx.globalAlpha = yukseklik * (0.25 + 0.75 * s.p) * titre;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  /* YER: alt seritte koyu bir zemin ve uzerinde ince isik cizgisi.
     Ucagin nereden kalktigi belli olsun. */
  const yer = Y * 0.9;
  const z = ctx.createLinearGradient(0, yer, 0, Y);
  z.addColorStop(0, 'rgba(0, 0, 0, 0.22)');
  z.addColorStop(1, 'rgba(0, 0, 0, 0.55)');
  ctx.fillStyle = z;
  ctx.fillRect(0, yer, G, Y - yer);

  const cizgi = ctx.createLinearGradient(0, 0, G, 0);
  cizgi.addColorStop(0, 'rgba(255, 190, 120, 0.05)');
  cizgi.addColorStop(0.3, `rgba(255, 190, 120, ${0.34 * guc + 0.08})`);
  cizgi.addColorStop(1, 'rgba(255, 190, 120, 0.05)');
  ctx.fillStyle = cizgi;
  ctx.fillRect(0, yer, G, 1.2);
}

/* Bulutlar: ic ice uc elips, yumusak kenarli. Yukseldikce hem
   soluyor hem asagi kayiyor - altlarinda kaliyoruz. */
function bulutCiz(yukseklik) {
  if (yukseklik > 0.92) return;
  for (const b of bulutlar) {
    const kayma = yukseklik * b.derinlik * Y * 0.85;
    const y = b.y * Y * 0.78 + kayma;
    if (y > Y) continue;
    const x = b.x * G;
    const r = b.r * G;
    /* Cok sonuk: bulut bir NESNE degil, atmosferin kalinligi.
       0,16'da gri leke gibi duruyordu. */
    const saydam = (1 - yukseklik) * (0.035 + 0.055 * b.derinlik);
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(216, 226, 255, ${saydam})`);
    gr.addColorStop(1, 'rgba(216, 226, 255, 0)');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function karistir(a, b, p) {
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * p));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/* Egri: altinda sicak bir alan, uzerinde parlayan bir cizgi.
   Dusunce ikisi de kirmiziya donuyor. */
function izCiz() {
  if (iz.length < 2) return;
  const dustuMu = durum !== 'ucus';
  const ana = dustuMu ? '#ff5a4d' : '#ffb43f';
  const ucu = dustuMu ? '#ff8a7a' : '#ffe9a8';

  const yer = Y * 0.9;
  ctx.beginPath();
  ctx.moveTo(iz[0].x, yer);
  for (const p of iz) ctx.lineTo(p.x, p.y);
  ctx.lineTo(iz[iz.length - 1].x, yer);
  ctx.closePath();
  const dolgu = ctx.createLinearGradient(0, Y * 0.15, 0, yer);
  dolgu.addColorStop(0, dustuMu ? 'rgba(255,90,77,0.32)' : 'rgba(255,180,63,0.34)');
  dolgu.addColorStop(1, 'rgba(255,180,63,0)');
  ctx.fillStyle = dolgu;
  ctx.fill();

  /* Iki gecisli cizgi: dipte koyu, ucta parlak - uzunlugu boyunca
     sicaklik degisiyor, duz bir cubuk gibi durmuyor. */
  const son = iz[iz.length - 1];
  const cizgi = ctx.createLinearGradient(iz[0].x, iz[0].y, son.x, son.y);
  cizgi.addColorStop(0, ana);
  cizgi.addColorStop(1, ucu);

  ctx.save();
  ctx.shadowColor = dustuMu ? 'rgba(255,90,77,0.8)' : 'rgba(255,180,63,0.75)';
  ctx.shadowBlur = 14;
  ctx.strokeStyle = cizgi;
  ctx.lineWidth = 3.2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(iz[0].x, iz[0].y);
  for (const p of iz) ctx.lineTo(p.x, p.y);
  ctx.stroke();
  ctx.restore();
}

/* Ucak: kagit ucak silueti, uc yuzeyi ayri tonda - tek renk ucgen
   yassi duruyordu. Arkasinda sonen bir alev konisi var. */
function ucakCiz(simdi) {
  const son = iz[iz.length - 1];
  const onceki = iz[Math.max(0, iz.length - 6)];
  if (!son) return;
  const aci = Math.atan2(son.y - onceki.y, son.x - onceki.x);
  const b = Math.max(10, Math.min(18, G * 0.05));

  ctx.save();
  ctx.translate(son.x, son.y);
  ctx.rotate(aci);

  /* Motor alevi: nabiz atiyor. */
  const nabiz = 0.8 + 0.2 * Math.sin(simdi / 55);
  const alev = ctx.createLinearGradient(-b * 0.7, 0, -b * 2.2 * nabiz, 0);
  alev.addColorStop(0, 'rgba(255, 214, 120, 0.75)');
  alev.addColorStop(1, 'rgba(255, 120, 40, 0)');
  ctx.fillStyle = alev;
  ctx.beginPath();
  ctx.moveTo(-b * 0.6, -b * 0.26);
  ctx.lineTo(-b * 2.2 * nabiz, 0);
  ctx.lineTo(-b * 0.6, b * 0.26);
  ctx.closePath();
  ctx.fill();

  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;

  /* Ust kanat: aydinlik yuz. */
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(b, 0);
  ctx.lineTo(-b * 0.8, -b * 0.62);
  ctx.lineTo(-b * 0.34, 0);
  ctx.closePath();
  ctx.fill();

  ctx.shadowColor = 'transparent';

  /* Alt kanat: golgede kalan yuz. */
  ctx.fillStyle = '#b9c2d9';
  ctx.beginPath();
  ctx.moveTo(b, 0);
  ctx.lineTo(-b * 0.34, 0);
  ctx.lineTo(-b * 0.8, b * 0.62);
  ctx.closePath();
  ctx.fill();

  /* Govde cizgisi: iki yuzu ayiran keskin kenar. */
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(b, 0);
  ctx.lineTo(-b * 0.34, 0);
  ctx.stroke();

  ctx.restore();
}

function parcalariCiz() {
  for (const p of parcalar) {
    const kalan = 1 - p.yas / p.omur;
    if (kalan <= 0) continue;
    const r = p.r * (0.4 + 0.6 * kalan);
    ctx.globalAlpha = Math.min(1, kalan * 1.4);
    if (p.tur === 'duman') {
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      g.addColorStop(0, 'rgba(90, 86, 96, 0.5)');
      g.addColorStop(1, 'rgba(60, 56, 66, 0)');
      ctx.fillStyle = g;
    } else {
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      g.addColorStop(0, '#fff6d0');
      g.addColorStop(0.45, kalan > 0.5 ? '#ffc24a' : '#ff6a3d');
      g.addColorStop(1, 'rgba(255, 90, 60, 0)');
      ctx.fillStyle = g;
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function carpanCiz(simdi) {
  const yazi = Math.max(34, Math.min(70, G * 0.2));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${yazi}px system-ui, -apple-system, sans-serif`;

  const dustuMu = durum === 'bitti' && parcalar.length > 0;
  const metin = bicim(carpan) + '×';
  /* Ucus sirasinda hafif bir nabiz: sayinin buyudugu gozle de belli
     olsun. Sahte bir aciliyet degil, sadece canli durmasi. */
  const nabiz = durum === 'ucus' ? 1 + 0.018 * Math.sin(simdi / 150) : 1;

  ctx.save();
  ctx.translate(G / 2, Y * 0.3);
  ctx.scale(nabiz, nabiz);

  /* Hale: sayinin arkasinda yumusak bir isik, zeminden ayirsin. */
  ctx.shadowColor = dustuMu ? 'rgba(255, 80, 64, 0.85)' : 'rgba(150, 190, 255, 0.55)';
  ctx.shadowBlur = 26;
  ctx.fillStyle = dustuMu ? '#ff6b5c' : '#ffffff';
  ctx.fillText(metin, 0, 0);
  ctx.shadowColor = 'transparent';

  /* Ust yariya ince bir metalik gecis: duz beyaz yerine hacim. */
  const gecis = ctx.createLinearGradient(0, -yazi * 0.52, 0, yazi * 0.52);
  if (dustuMu) {
    gecis.addColorStop(0, '#ffb3a6');
    gecis.addColorStop(0.55, '#ff6b5c');
    gecis.addColorStop(1, '#c73a2c');
  } else {
    gecis.addColorStop(0, '#ffffff');
    gecis.addColorStop(0.55, '#e8eefc');
    gecis.addColorStop(1, '#9fb0d4');
  }
  /* KOYU KONTUR. Yalnizca hale + acik gecis kullanildiginda, gun
     batimi renkleri acik oldugu icin yazinin ALT yarisi (gecisin
     koyu ucu) zemine karisiyordu - gozle bakinca goruldu. Ince bir
     koyu kontur her zeminde ayiriyor. */
  ctx.lineWidth = Math.max(2, yazi * 0.055);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = dustuMu ? 'rgba(60, 10, 6, 0.55)' : 'rgba(10, 14, 34, 0.55)';
  ctx.strokeText(metin, 0, 0);

  ctx.fillStyle = gecis;
  ctx.fillText(metin, 0, 0);
  ctx.restore();
}
