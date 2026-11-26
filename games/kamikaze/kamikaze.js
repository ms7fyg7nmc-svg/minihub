/* KAMIKAZE - ucak tirmaniyor, carpan buyuyor, bir yerde dusuyor (crash).
   Oyuncunun tek karari: ne zaman cekilecegi. 26 Kasim 2026'da bastan
   yazildi.

   NEDEN DURUST

   Dusus noktasi TUR BASLARKEN bir kez cekiliyor (oran.js dususNoktasi)
   ve sonra degismiyor: bahis, kasa, gecmis, "Cek" dugmesine yaklasmak -
   hicbiri etkilemiyor. Formul 0,97 / (1 - U): oyuncu hangi carpanda
   cekerse ceksin beklenen geri odeme %97 (test-sans.mjs dogruluyor).

   ESKI SURUMDEN FARKLAR

   - Sonuc 1,6 sn'de kendiliginden siliniyordu; oyuncu ne oldugunu
     gormeden ekran 1,00x'e donuyordu. Artik sonuc sahnede kaliyor,
     bir sonraki kalkisa kadar.
   - Cektikten sonra tur bitiyordu; ucagin nerede dusecegi hic
     gorulmuyordu. Artik ucak dusene kadar uçmaya devam ediyor
     ("Sonuca atla" hizlandiriyor). Durustlugu gosteren sey bu.
   - Grafik olcegi kendini ayarliyor: ucak hep sahnede, carpan
     cizgileri etiketli.
   - TUR ZAMANI KARE ZAMANI: arka plana atilinca tur DURUYOR. Dusus
     noktasi onceden belli oldugu icin duraklamak oyuncuya bilgi
     kazandirmiyor; ama telefonu cebine koyan oyuncu bahsini kaybetmiyor. */

import { initTelegram, haptic, showBackButton, backToHubOnResume } from '../../js/tg.js?v332';
import { registerTexts, t, applyStaticTexts, locale } from '../../js/i18n-hook.js?v332';
import { SFX, soundToggleHtml, mountSoundToggle } from '../../js/audio.js?v332';
import {
  fisHazirla, fisOku, fisEkle, bahisAl, kasaBagla, kasaHtml, dukkanAc, fisDegisince, BAHISLER,
} from '../../js/fis.js?v332';
import { TAVAN, dususNoktasi, carpanAt } from './oran.js?v332';

const GAME_ID = 'kamikaze';

/* GORSELLER (26 Kasim 2026, Scenario - FLUX.2 Klein, 2 CU): ucak ve
   gokyuzu. Yuklenmezse kodla cizilen eski ucak/gokyuzu kullaniliyor. */
const gorsel = {};
for (const ad of ['ucak', 'gok']) {
  const g = new Image();
  g.src = `assets/${ad}.webp?v332`;
  gorsel[ad] = g;
}
const hazirMi = (ad) => gorsel[ad].complete && gorsel[ad].naturalWidth > 0;
const REKOR_ANAHTAR = 'mh_kamikaze_rekor';
/* "Sonuca atla" basilinca tur zamani bu kat hizli akiyor. */
const ATLA_HIZ = 7;

registerTexts(GAME_ID, {
  title: 'Kamikaze',
  subtitle: 'Düşmeden çek',
  best: 'EN BÜYÜK',
  bet: 'BAHİS',
  takeoff: 'Kalk',
  cashout: 'Çek {tutar}',
  next: 'Sonuca atla',
  backToHub: "Hub'a dön",
  hint: 'Uçak tırmandıkça çarpan büyüyor. Düşmeden önce çek.',
  son: 'Son turlar',
  crashed: '{carpan}× noktasında düştü',
  cashed: '{carpan}× noktasında çektin · +{tutar}',
  lost: '−{tutar} fiş',
  fairTitle: 'Nasıl çalışıyor?',
  fairText: 'Düşüş noktası tur başlarken bir kez çekiliyor ve sonra değişmiyor: bahsin, kasan ve geçmişin hiçbir etkisi yok. Formül: 0,97 ÷ (1 − rastgele). Hangi çarpanda çekersen çek, uzun vadede geri ödeme %97.',
  ok: 'Tamam',
});

/* ---------- ekran ogeleri ---------- */

const tuval = document.getElementById('tuval');
const ctx = tuval.getContext('2d');
const rekorEl = document.getElementById('best');
const gecmisEl = document.getElementById('gecmis');
const anaBtn = document.getElementById('main-btn');
const bahisSerit = document.getElementById('bets');
const perde = document.getElementById('overlay');
const perdeBaslik = document.getElementById('overlay-title');
const perdeMetin = document.getElementById('overlay-text');
const perdeBtn = document.getElementById('overlay-btn');
const perdeIkon = document.getElementById('overlay-ikon');

/* ---------- durum ---------- */

let G = 0, Y = 0;
let sol = 0, sag = 0, alt = 0, tepe = 0;   /* grafik alani */
let bahis = BAHISLER[1];
let rekor = 0;
let hazir = false;

/* 'hazir' = pistte bekliyor, 'ucus' = havada, 'sonuc' = tur bitti */
let durum = 'hazir';
/* { bahis, dusus, zaman, hiz, cekildi: null | { carpan, tutar } } */
let tur = null;
/* Bitmis turun ozeti: { dusus, cekildi, bahis, tavan, x, y, an } */
let sonuc = null;
let carpan = 1;
let olcekT = 5, olcekM = 1.6;               /* grafigin ekrandaki araligi */
let parcalar = [];                          /* duman, kivilcim */
let enkaz = null;                           /* dusen ucak */
let sarsinti = 0;
let yildizlar = [];
let bulutlar = [];
let gecmis = [];
let sonTutar = -1;
let sonKare = performance.now();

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
anaBtn.disabled = true;
anaBtn.addEventListener('click', anaDugme);
document.getElementById('back-link').addEventListener('click', (e) => { e.preventDefault(); eveDon(); });
perdeBtn.addEventListener('click', () => { haptic.tap(); perde.hidden = true; });
document.getElementById('fair').addEventListener('click', () => {
  haptic.tap();
  perdeIkon.className = 'overlay-ikon ik-kasa';
  perdeBaslik.textContent = t('fairTitle');
  perdeMetin.textContent = t('fairText');
  perdeBtn.textContent = t('ok');
  perde.hidden = false;
});
document.addEventListener('langchange', () => { applyStaticTexts(); bahisleriCiz(); dugmeyiTazele(); });

addEventListener('resize', olcule);
if (window.ResizeObserver) new ResizeObserver(olcule).observe(tuval.parentElement);
olcule();
requestAnimationFrame(dongu);

fisHazirla().then(() => {
  hazir = true;
  kasaBagla();
  fisDegisince(bahisleriTazele);
  bahisleriTazele();
  dugmeyiTazele();
});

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
  try { localStorage.setItem(REKOR_ANAHTAR, String(n)); } catch { /* gizli pencere */ }
}

/* function bildirimi (const degil): dosyanin ustundeki kurulum bunlari
   tanimlanmadan once cagiriyor; const olunca TDZ hatasi veriyordu. */
function sayi(n) {
  return Number(n || 0).toLocaleString(locale());
}
/* Gosterilen carpan hicbir zaman gercegin ustune cikmasin: asagi yuvarla. */
function bicim(m) {
  return (Math.floor(m * 100) / 100).toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/* ---------- olculer ---------- */

function olcule() {
  const alan = tuval.parentElement;
  G = Math.max(220, alan.clientWidth);
  Y = Math.max(240, alan.clientHeight);
  const o = Math.min(2.5, devicePixelRatio || 1);
  tuval.width = Math.round(G * o);
  tuval.height = Math.round(Y * o);
  tuval.style.width = G + 'px';
  tuval.style.height = Y + 'px';
  ctx.setTransform(o, 0, 0, o, 0, 0);

  sol = 40;
  sag = G - 22;
  alt = Y * 0.86;
  tepe = Y * 0.34;

  yildizlar = [];
  for (let i = 0; i < 70; i++) {
    yildizlar.push({ x: Math.random() * G, y: Math.random() * Y * 0.8, r: 0.5 + Math.random() * 1.1, p: Math.random() });
  }
  bulutlar = [];
  for (let i = 0; i < 8; i++) {
    bulutlar.push({ x: Math.random(), y: 0.5 + Math.random() * 0.45, r: 0.14 + Math.random() * 0.2, d: 0.35 + Math.random() * 0.65 });
  }
}

const gx = (tz) => sol + (tz / olcekT) * (sag - sol);
const gy = (m) => alt - ((m - 1) / (olcekM - 1)) * (alt - tepe);
const ucakBoyu = () => Math.max(30, Math.min(54, G * 0.13));

/* ---------- bahis ve dugme ---------- */

function bahisleriCiz() {
  bahisSerit.innerHTML = '';
  for (const b of BAHISLER) {
    const d = document.createElement('button');
    d.type = 'button';
    d.className = 'bet';
    d.dataset.tutar = b;
    d.textContent = sayi(b);
    d.addEventListener('click', () => {
      if (durum === 'ucus') return;      /* bu turun bahsi zaten dustu */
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
    d.classList.toggle('kilit', durum === 'ucus');
  }
}

function dugmeyiTazele() {
  anaBtn.classList.remove('cekme', 'atla');
  anaBtn.disabled = !hazir;
  if (durum === 'ucus' && !tur.cekildi) {
    anaBtn.classList.add('cekme');
    sonTutar = Math.round(tur.bahis * carpan);
    anaBtn.textContent = t('cashout', { tutar: sayi(sonTutar) });
  } else if (durum === 'ucus') {
    anaBtn.classList.add('atla');
    anaBtn.textContent = t('next');
    anaBtn.disabled = tur.hiz > 1;
  } else {
    anaBtn.textContent = t('takeoff');
  }
  bahisleriTazele();
}

/* Tur biter bitmez dugme "Cek"ten "Kalk"a donuyor. Tam dusus aninda
   "Cek"e (ya da "Sonuca atla"ya) basan parmak, istemeden YENI bir bahis
   yatiriyordu. Bitisten sonraki kisa sure dokunus yok sayiliyor. */
const BITIS_KILIDI = 700;

function anaDugme() {
  if (!hazir) return;
  if (durum === 'sonuc' && performance.now() - sonuc.an < BITIS_KILIDI) return;
  if (durum === 'ucus') {
    if (!tur.cekildi) cek();
    else { tur.hiz = ATLA_HIZ; haptic.tap(); dugmeyiTazele(); }
    return;
  }
  kalk();
}

/* ---------- tur ---------- */

function kalk() {
  if (!bahisAl(bahis)) {
    haptic.error();
    dukkanAc({ bitti: true });
    return;
  }
  /* ISTE RASTGELELIK: dusus noktasi burada, bir kez. */
  tur = { bahis, dusus: dususNoktasi(), zaman: 0, hiz: 1, cekildi: null };
  durum = 'ucus';
  carpan = 1;
  sonuc = null;
  enkaz = null;
  olcekT = 5;
  olcekM = 1.6;
  SFX.pour();
  haptic.tap();
  dugmeyiTazele();
}

function cek() {
  if (durum !== 'ucus' || tur.cekildi) return;
  const tutar = Math.round(tur.bahis * carpan);
  fisEkle(tutar);
  tur.cekildi = { carpan, tutar };
  if (tutar > rekor) {
    rekor = tutar;
    rekorEl.textContent = sayi(rekor);
    rekorYaz(rekor);
  }
  SFX.coinBig();
  haptic.success();
  dugmeyiTazele();
}

function bitir(tavan) {
  const p = ucakYeri();
  sonuc = {
    dusus: tavan ? TAVAN : tur.dusus,
    cekildi: tur.cekildi,
    bahis: tur.bahis,
    tavan,
    x: p.x, y: p.y,
    an: performance.now(),
  };
  durum = 'sonuc';
  gecmisEkle(sonuc.dusus);
  if (tavan) {
    SFX.coinBig();
  } else {
    patlat(p.x, p.y);
    enkaz = { x: p.x, y: p.y, vx: 60, vy: -40, aci: p.aci, don: 2.6, yas: 0 };
    sarsinti = 1;
    if (!tur.cekildi) { SFX.gameOver(); haptic.error(); } else SFX.place();
  }
  dugmeyiTazele();
}

function gecmisEkle(m) {
  gecmis.unshift(m);
  if (gecmis.length > 14) gecmis.pop();
  gecmisEl.innerHTML = '';
  for (const g of gecmis) {
    const el = document.createElement('span');
    el.className = `gec ${g >= 10 ? 'buyuk' : g >= 2 ? 'orta' : 'kotu'}`;
    el.textContent = `${bicim(g)}×`;
    gecmisEl.appendChild(el);
  }
}

/* ---------- dongu ---------- */

function dongu(simdi) {
  /* Tur zamani kare zamaniyla akiyor; arka planda kare yok -> tur durur. */
  const dt = Math.min(0.1, (simdi - sonKare) / 1000);
  sonKare = simdi;

  if (durum === 'ucus') {
    tur.zaman += dt * tur.hiz;
    const m = carpanAt(tur.zaman);
    if (m >= tur.dusus) {
      carpan = tur.dusus;
      bitir(false);
    } else if (m >= TAVAN) {
      carpan = TAVAN;
      if (!tur.cekildi) cek();
      bitir(true);
    } else {
      carpan = m;
      if (!tur.cekildi) {
        const tutar = Math.round(tur.bahis * carpan);
        /* Yalnizca tutar degisince yaz: her karede yazmak dugmeyi
           yeniden olcturup sayfayi yeniden duzenliyordu. */
        if (tutar !== sonTutar) {
          sonTutar = tutar;
          anaBtn.textContent = t('cashout', { tutar: sayi(tutar) });
        }
      }
      dumanBirak(dt);
    }
    /* Olcek yumusakca buyusun: ucak hep sahnenin sag ustune dogru. */
    const hedefT = Math.max(5, tur.zaman / 0.8);
    const hedefM = Math.max(1.6, 1 + (carpan - 1) / 0.74);
    olcekT += (hedefT - olcekT) * Math.min(1, dt * 5);
    olcekM += (hedefM - olcekM) * Math.min(1, dt * 5);
  }

  parcalariIsle(dt);
  if (enkaz) enkazIsle(dt);
  sarsinti = Math.max(0, sarsinti - dt * 3);

  ciz(simdi);
  requestAnimationFrame(dongu);
}

function ucakYeri() {
  if (durum === 'hazir' || !tur) return { x: sol + ucakBoyu() * 0.55, y: alt - ucakBoyu() * 0.2, aci: 0 };
  const x = gx(tur.zaman), y = gy(carpan);
  const dtz = 0.05;
  const x0 = gx(Math.max(0, tur.zaman - dtz)), y0 = gy(carpanAt(Math.max(0, tur.zaman - dtz)));
  /* Egim sinirli: olcek degisirken egri ucta dikleşip ucak dimdik
     yukari bakiyordu. En fazla ~50 derece tirmanis. */
  return { x, y, aci: Math.max(-0.88, Math.min(0, Math.atan2(y - y0, Math.max(0.01, x - x0)))) };
}

function dumanBirak(dt) {
  const p = ucakYeri();
  const s = ucakBoyu();
  if (Math.random() < dt * 30) {
    parcalar.push({
      tur: 'iz', x: p.x - Math.cos(p.aci) * s * 0.5, y: p.y - Math.sin(p.aci) * s * 0.5,
      vx: -20 - Math.random() * 20, vy: 6 + Math.random() * 10, r: 2 + Math.random() * 2, yas: 0, omur: 0.9,
    });
  }
}

function patlat(x, y) {
  for (let i = 0; i < 30; i++) {
    const a = Math.random() * Math.PI * 2;
    const h = 90 + Math.random() * 260;
    parcalar.push({ tur: 'kivilcim', x, y, vx: Math.cos(a) * h, vy: Math.sin(a) * h, r: 2 + Math.random() * 3.2, yas: 0, omur: 0.45 + Math.random() * 0.45 });
  }
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2;
    const h = 15 + Math.random() * 60;
    parcalar.push({ tur: 'duman', x, y, vx: Math.cos(a) * h, vy: Math.sin(a) * h - 25, r: 10 + Math.random() * 16, yas: 0, omur: 1 + Math.random() * 0.8 });
  }
}

function parcalariIsle(dt) {
  for (const p of parcalar) {
    p.yas += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.tur === 'kivilcim') p.vy += 420 * dt;
    else p.vy -= 8 * dt;
  }
  parcalar = parcalar.filter((p) => p.yas < p.omur);
}

function enkazIsle(dt) {
  enkaz.yas += dt;
  enkaz.vy += 380 * dt;
  enkaz.x += enkaz.vx * dt;
  enkaz.y += enkaz.vy * dt;
  enkaz.aci += enkaz.don * dt;
  if (Math.random() < dt * 40) {
    parcalar.push({ tur: 'duman', x: enkaz.x, y: enkaz.y, vx: -10, vy: -15, r: 5 + Math.random() * 5, yas: 0, omur: 0.8 });
  }
  if (enkaz.y > Y + 60) enkaz = null;
}

/* ---------- CIZIM ----------

   Sira, uzaktan yakina: gokyuzu -> yildiz -> bulut -> izgara -> egri ->
   ucak -> parcalar -> carpan ve sonuc yazilari. Tek piksel gorsel
   indirilmiyor; ucak dahil hepsi kodla. */

function ciz(simdi) {
  ctx.save();
  if (sarsinti > 0) ctx.translate((Math.random() - 0.5) * 8 * sarsinti, (Math.random() - 0.5) * 8 * sarsinti);
  const yukseklik = Math.min(1, Math.log(Math.max(1, carpan)) / Math.log(30));
  gokCiz(yukseklik, simdi);
  izgaraCiz();
  if (durum !== 'hazir') egriCiz();
  if (durum === 'hazir') pistCiz();
  parcalariCiz();
  if (durum !== 'sonuc') {
    const p = ucakYeri();
    ucakCiz(p.x, p.y, p.aci, simdi, durum === 'hazir' ? 0.35 : 1);
  } else if (enkaz) {
    ucakCiz(enkaz.x, enkaz.y, enkaz.aci, simdi, 0);
  } else if (sonuc.tavan) {
    /* Tavan: ucak sagdan cikip gidiyor. */
    const g = (simdi - sonuc.an) / 1000;
    ucakCiz(sonuc.x + g * G * 0.8, sonuc.y - g * Y * 0.25, -0.3, simdi, 1);
  }
  yazilariCiz();
  ctx.restore();
}

function gokCiz(yuk, simdi) {
  if (hazirMi('gok')) {
    /* Gokyuzu resmi genislige oturuyor (boyu ~2 ekran). Yerde ALT kismi
       (dag ve gun batimi), ucak yukseldikce (carpanin logaritmasi) resim
       asagi kayip ust kismi (yildizli gece) aciliyor. */
    const r = gorsel.gok;
    const boy = Math.max(Y, G * (r.naturalHeight / r.naturalWidth));
    ctx.drawImage(r, 0, (Y - boy) * (1 - yuk), G, boy);
    const z = ctx.createLinearGradient(0, alt, 0, Y);
    z.addColorStop(0, 'rgba(0, 0, 0, 0.15)');
    z.addColorStop(1, 'rgba(0, 0, 0, 0.5)');
    ctx.fillStyle = z;
    ctx.fillRect(0, alt, G, Y - alt);
    return;
  }
  const g = ctx.createLinearGradient(0, 0, 0, Y);
  g.addColorStop(0, karistir([24, 30, 66], [4, 5, 16], yuk));
  g.addColorStop(0.6, karistir([40, 44, 90], [8, 10, 26], yuk));
  g.addColorStop(1, karistir([96, 60, 96], [16, 16, 38], yuk));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, G, Y);

  const guc = 1 - yuk;
  if (guc > 0.02) {
    const u = ctx.createRadialGradient(G * 0.15, alt, 0, G * 0.15, alt, Y * 0.62);
    u.addColorStop(0, `rgba(255, 152, 86, ${0.38 * guc})`);
    u.addColorStop(0.45, `rgba(214, 96, 128, ${0.16 * guc})`);
    u.addColorStop(1, 'rgba(214, 96, 128, 0)');
    ctx.fillStyle = u;
    ctx.fillRect(0, 0, G, Y);
  }

  for (const s of yildizlar) {
    const titre = 0.65 + 0.35 * Math.sin(simdi / 420 + s.p * 9);
    ctx.globalAlpha = (0.15 + yuk * 0.85) * (0.25 + 0.75 * s.p) * titre;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  /* Bulutlar yukseldikce asagi kayip soluyor: altlarinda kaliyoruz. */
  for (const b of bulutlar) {
    const y = b.y * Y * 0.8 + yuk * b.d * Y * 0.9;
    if (y > Y || yuk > 0.95) continue;
    const r = b.r * G;
    const saydam = (1 - yuk) * (0.035 + 0.05 * b.d);
    const gr = ctx.createRadialGradient(b.x * G, y, 0, b.x * G, y, r);
    gr.addColorStop(0, `rgba(216, 226, 255, ${saydam})`);
    gr.addColorStop(1, 'rgba(216, 226, 255, 0)');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.ellipse(b.x * G, y, r, r * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  /* Zemin */
  const z = ctx.createLinearGradient(0, alt, 0, Y);
  z.addColorStop(0, 'rgba(0, 0, 0, 0.25)');
  z.addColorStop(1, 'rgba(0, 0, 0, 0.6)');
  ctx.fillStyle = z;
  ctx.fillRect(0, alt, G, Y - alt);
}

/* Yatay carpan cizgileri: 1x, 1,5x, 2x... adim araliga gore secilir. */
function izgaraCiz() {
  const aralik = olcekM - 1;
  const adimlar = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50];
  const adim = adimlar.find((a) => aralik / a <= 4.5) || 50;
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let v = 1; v <= olcekM + 1e-9; v = Math.round((v + adim) * 1000) / 1000) {
    const y = gy(v);
    if (y < tepe - 4) break;
    ctx.strokeStyle = v === 1 ? 'rgba(255, 200, 140, 0.35)' : 'rgba(255, 255, 255, 0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sol, y);
    ctx.lineTo(sag, y);
    ctx.stroke();
    ctx.fillStyle = 'rgba(220, 226, 255, 0.55)';
    ctx.fillText(`${v.toLocaleString(locale(), { maximumFractionDigits: 2 })}×`, sol - 6, y);
  }
}

function pistCiz() {
  /* Pist: zemindeki kesikli cizgiler. Ucak kalkistan once burada. */
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 9]);
  ctx.beginPath();
  ctx.moveTo(sol, alt + 6);
  ctx.lineTo(sag, alt + 6);
  ctx.stroke();
  ctx.setLineDash([]);
}

function egriCiz() {
  const tz = tur ? tur.zaman : 0;
  if (tz <= 0) return;
  const n = 64;
  const nok = [];
  for (let i = 0; i <= n; i++) {
    const z = (tz * i) / n;
    nok.push([gx(z), gy(Math.min(carpanAt(z), carpan))]);
  }
  const kirmizi = durum === 'sonuc' && !sonuc.tavan;
  const yesil = !kirmizi && tur.cekildi;
  const ana = kirmizi ? '#ff5a4d' : yesil ? '#5fe0a0' : '#ffb43f';

  ctx.beginPath();
  ctx.moveTo(nok[0][0], alt);
  for (const [x, y] of nok) ctx.lineTo(x, y);
  ctx.lineTo(nok[n][0], alt);
  ctx.closePath();
  /* Dolgu egrinin TEPESINDEN zemine sonuyor; sabit bir ust sinirdan
     baslayinca yalnizca ucagin alti parliyor, dikey bir serit gibi
     duruyordu. */
  const dolgu = ctx.createLinearGradient(0, Math.min(nok[n][1], alt - 1), 0, alt);
  dolgu.addColorStop(0, kirmizi ? 'rgba(255,90,77,0.20)' : yesil ? 'rgba(95,224,160,0.18)' : 'rgba(255,180,63,0.20)');
  dolgu.addColorStop(1, 'rgba(255,180,63,0.02)');
  ctx.fillStyle = dolgu;
  ctx.fill();

  ctx.save();
  ctx.shadowColor = ana;
  ctx.shadowBlur = 12;
  ctx.strokeStyle = ana;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  nok.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
  ctx.restore();

  /* Cekilen nokta: egri uzerinde yesil bir isaret. */
  if (tur.cekildi) {
    const cz = Math.log(tur.cekildi.carpan) / Math.log(carpanAt(1));
    const x = gx(Math.min(cz, tz)), y = gy(tur.cekildi.carpan);
    ctx.fillStyle = '#5fe0a0';
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

/* PERVANELI UCAK - saga bakiyor, kodla. `pervane` 0 = durgun, 1 = tam devir. */
function ucakCiz(x, y, aci, simdi, pervane) {
  const s = ucakBoyu();
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(aci);

  if (hazirMi('ucak')) {
    const r = gorsel.ucak;
    const en = s * 1.55, boy = en * (r.naturalHeight / r.naturalWidth);
    ctx.drawImage(r, -en / 2, -boy / 2, en, boy);
    /* Donen pervane: resimdeki pervanenin uzerine yari saydam disk. */
    if (pervane > 0.5) {
      ctx.fillStyle = `rgba(235, 240, 255, ${0.28 + 0.1 * Math.sin(simdi / 25)})`;
      ctx.beginPath();
      ctx.ellipse(en * 0.43, 0, en * 0.03, boy * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  /* golge/hale */
  const hale = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 0.9);
  hale.addColorStop(0, 'rgba(255, 200, 120, 0.18)');
  hale.addColorStop(1, 'rgba(255, 200, 120, 0)');
  ctx.fillStyle = hale;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.9, 0, Math.PI * 2);
  ctx.fill();

  /* kuyruk dikmesi */
  ctx.fillStyle = '#a8441a';
  ctx.beginPath();
  ctx.moveTo(-s * 0.5, -s * 0.02);
  ctx.lineTo(-s * 0.34, -s * 0.04);
  ctx.lineTo(-s * 0.47, -s * 0.26);
  ctx.closePath();
  ctx.fill();

  /* govde */
  const govde = ctx.createLinearGradient(0, -s * 0.1, 0, s * 0.1);
  govde.addColorStop(0, '#ffb36b');
  govde.addColorStop(0.5, '#e8742c');
  govde.addColorStop(1, '#a8441a');
  ctx.fillStyle = govde;
  ctx.beginPath();
  ctx.moveTo(-s * 0.52, -s * 0.03);
  ctx.quadraticCurveTo(-s * 0.1, -s * 0.13, s * 0.36, -s * 0.09);
  ctx.quadraticCurveTo(s * 0.48, -s * 0.06, s * 0.48, 0);
  ctx.quadraticCurveTo(s * 0.48, s * 0.07, s * 0.36, s * 0.09);
  ctx.quadraticCurveTo(-s * 0.1, s * 0.11, -s * 0.52, s * 0.02);
  ctx.closePath();
  ctx.fill();

  /* beyaz serit */
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillRect(-s * 0.3, -s * 0.1, s * 0.05, s * 0.2);

  /* kanat (alt kanat, govdenin altina tasan) */
  ctx.fillStyle = '#c45a22';
  ctx.beginPath();
  ctx.moveTo(-s * 0.06, s * 0.03);
  ctx.lineTo(s * 0.16, s * 0.03);
  ctx.lineTo(s * 0.06, s * 0.24);
  ctx.lineTo(-s * 0.16, s * 0.24);
  ctx.closePath();
  ctx.fill();

  /* kokpit */
  ctx.fillStyle = '#1d2a4a';
  ctx.beginPath();
  ctx.ellipse(s * 0.1, -s * 0.1, s * 0.11, s * 0.06, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = 'rgba(160, 200, 255, 0.55)';
  ctx.beginPath();
  ctx.ellipse(s * 0.13, -s * 0.12, s * 0.04, s * 0.02, 0, 0, Math.PI * 2);
  ctx.fill();

  /* burun ve pervane */
  ctx.fillStyle = '#d9dde8';
  ctx.beginPath();
  ctx.arc(s * 0.49, 0, s * 0.05, 0, Math.PI * 2);
  ctx.fill();
  const faz = Math.sin(simdi / (pervane > 0.5 ? 18 : 90));
  ctx.fillStyle = `rgba(230, 235, 250, ${0.35 + 0.35 * pervane})`;
  ctx.beginPath();
  ctx.ellipse(s * 0.53, 0, s * 0.025, s * 0.22 * (pervane > 0.5 ? 1 : Math.abs(faz)), 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function parcalariCiz() {
  for (const p of parcalar) {
    const kalan = 1 - p.yas / p.omur;
    if (p.tur === 'kivilcim') {
      ctx.globalAlpha = kalan;
      ctx.fillStyle = kalan > 0.5 ? '#ffe7a3' : '#ff8a3d';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * kalan, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const r = p.r * (1 + (1 - kalan) * 1.4);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      const a = (p.tur === 'iz' ? 0.22 : 0.4) * kalan;
      g.addColorStop(0, `rgba(190, 190, 205, ${a})`);
      g.addColorStop(1, 'rgba(190, 190, 205, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function yazilariCiz() {
  const buyuk = Math.max(34, Math.min(66, G * 0.17));
  const ust = Y * 0.15;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let metin = `${bicim(carpan)}×`;
  let renk = '#ffffff';
  if (durum === 'sonuc') {
    metin = `${bicim(sonuc.dusus)}×`;
    renk = sonuc.tavan ? '#ffd34d' : '#ff5a4d';
  } else if (durum === 'ucus' && tur.cekildi) {
    renk = '#d8ffe9';
  }
  ctx.font = `900 ${buyuk}px system-ui, sans-serif`;
  ctx.save();
  ctx.shadowColor = durum === 'sonuc' && !sonuc.tavan ? 'rgba(255, 70, 60, 0.7)' : 'rgba(255, 210, 140, 0.45)';
  ctx.shadowBlur = 22;
  ctx.fillStyle = renk;
  ctx.fillText(metin, G / 2, ust);
  ctx.restore();

  const satir = (m, y, r) => {
    ctx.font = `800 ${Math.max(12, Math.min(15, G * 0.04))}px system-ui, sans-serif`;
    const en = ctx.measureText(m).width + 22;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    hap(G / 2 - en / 2, y - 13, en, 26, 13);
    ctx.fill();
    ctx.fillStyle = r;
    ctx.fillText(m, G / 2, y + 0.5);
  };
  const y1 = ust + buyuk * 0.62;
  if (durum === 'ucus' && tur.cekildi) {
    satir(t('cashed', { carpan: bicim(tur.cekildi.carpan), tutar: sayi(tur.cekildi.tutar) }), y1, '#8ff0bd');
  } else if (durum === 'sonuc') {
    /* Cekmeden dustuyse buyuk kirmizi sayi zaten dusus noktasi: tek
       satir yeter. Cektiyse kirmizi sayinin ne oldugunu da soyle. */
    if (sonuc.cekildi) {
      satir(t('cashed', { carpan: bicim(sonuc.cekildi.carpan), tutar: sayi(sonuc.cekildi.tutar) }), y1, '#8ff0bd');
      if (!sonuc.tavan) satir(t('crashed', { carpan: bicim(sonuc.dusus) }), y1 + 32, '#ffd0c8');
    } else {
      satir(t('lost', { tutar: sayi(sonuc.bahis) }), y1, '#ff9c8d');
    }
  }
}

function hap(x, y, en, boy, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + en, y, x + en, y + boy, r);
  ctx.arcTo(x + en, y + boy, x, y + boy, r);
  ctx.arcTo(x, y + boy, x, y, r);
  ctx.arcTo(x, y, x + en, y, r);
  ctx.closePath();
}

function karistir(a, b, p) {
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * p));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
