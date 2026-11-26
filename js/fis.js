/* FIS - sans oyunlarinin (Sansli Civiler, Kamikaze) ortak kasasi.

   PARA AKISI TEK YONLU (26 Kasim 2026, Volkan'in karari)

     $MH  ->  fis      evet: 1 $MH = 1 fis, Fis kasasi penceresinden
     fis  ->  $MH      HAYIR: hicbir yolu yok, olmayacak

   Neden tek yon: ANAYASA "gercek para karsiligi sans kutusu yok" diyor
   ve $MH ileride token olacak. Fisle kazanilan hicbir sey $MH'ye
   donmedigi icin bu oyunlar bir oyun salonu gibi: $MH harcanir, karsiligi
   eglencedir. Kasa ayrica GUNLUK BEDAVA fis veriyor; $MH'si olmayan
   oyuncu da oynayabilir.

   NEREDE DURUR

   Fis artik $MH ile alindigi icin yalnizca telefonda durmasi kabul
   edilemezdi (telefon degisince satin alinan fis kaybolurdu). Kasa
   store.js'in anahtar-deger deposunda: yerel + Telegram bulutu.
   Fis sunucuya gitmiyor ve gitmesine gerek yok: fisi elle artiran biri
   hicbir sey kazanmaz, cunku fis hicbir yere cevrilmiyor.

   SATIN ALMA NEDEN "BEKLEYEN" KAYITLI

   $MH sunucudan dusuyor. Baglanti tam o anda koparsa sunucu kesmis ama
   cevap gelmemis olabilir. Bu yuzden her satin almanin kimligi (opId)
   ISTEKTEN ONCE kaydediliyor; cevap gelmezse ayni kimlikle tekrar
   deneniyor. Sunucu ayni kimligi ikinci kez kesmiyor (applyDelta), yani
   ne cift kesinti olur ne kaybolan fis. */

import { kvOku, kvYaz, spendPoints, getPoints, yeniKimlik } from './store.js?v332';
import { t, locale, mhHtml } from './i18n.js?v332';
import { haptic } from './tg.js?v332';

const ANAHTAR = 'mh_fis';
const BEKLEYEN_ANAHTAR = 'mh_fis_bekleyen';
const BEDAVA_ANAHTAR = 'mh_fis_bedava';

/* Ilk kez gelen oyuncunun kasasi. */
export const BASLANGIC = 1000;
/* Gunde bir kez alinabilen bedava fis. */
export const BEDAVA = 1000;
/* Bahis adimlari: iki oyun da ayni basamaklari kullaniyor. */
export const BAHISLER = [10, 25, 50, 100];
/* 1 $MH = 1 fis. Paket yalnizca kolaylik; birim fiyat hepsinde ayni,
   "buyuk al indirimli" gibi bir yonlendirme yok. */
export const PAKETLER = [500, 2000, 10000];

const IKON = '../../assets/coin-128.webp';

/* ------------------------------------------------------------ depo */

let bellek = null;
const dinleyiciler = new Set();

export async function fisHazirla() {
  const ham = await kvOku(ANAHTAR);
  if (ham === null || ham === undefined || ham === '') {
    bellek = BASLANGIC;
    kvYaz(ANAHTAR, bellek);
  } else {
    const n = Math.floor(Number(ham));
    bellek = Number.isFinite(n) && n >= 0 ? n : BASLANGIC;
  }
  /* Yarim kalmis bir satin alma varsa ayni kimlikle tamamla. */
  bekleyeniTamamla();
  return bellek;
}

export function fisOku() {
  return bellek ?? BASLANGIC;
}

function fisYaz(n) {
  bellek = Math.max(0, Math.floor(Number(n) || 0));
  kvYaz(ANAHTAR, bellek);
  for (const f of dinleyiciler) f(bellek);
  return bellek;
}

export function fisEkle(n) {
  return fisYaz(fisOku() + Math.max(0, Math.floor(Number(n) || 0)));
}

/* Bahsi kasadan duser; yetmezse false doner ve hicbir sey dusmez. */
export function bahisAl(tutar) {
  const n = Math.max(0, Math.floor(Number(tutar) || 0));
  if (n <= 0 || fisOku() < n) return false;
  fisYaz(fisOku() - n);
  return true;
}

export function fisDegisince(f) {
  dinleyiciler.add(f);
  return () => dinleyiciler.delete(f);
}

/* ------------------------------------------------------- bedava fis */

const bugun = () => {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

export async function bedavaHazirMi() {
  return (await kvOku(BEDAVA_ANAHTAR)) !== bugun();
}

export async function bedavaAl() {
  if (!(await bedavaHazirMi())) return false;
  kvYaz(BEDAVA_ANAHTAR, bugun());
  fisEkle(BEDAVA);
  return true;
}

/* ------------------------------------------------------ satin alma */

async function bekleyenOku() {
  try {
    const b = JSON.parse((await kvOku(BEKLEYEN_ANAHTAR)) || 'null');
    return b && b.opId && b.fis > 0 ? b : null;
  } catch {
    return null;
  }
}

async function gonder(b) {
  const sonuc = await spendPoints(b.fis, b.opId);
  if (sonuc?.ok) {
    kvYaz(BEKLEYEN_ANAHTAR, '');
    fisEkle(b.fis);
    return { ok: true, mh: sonuc.total };
  }
  if (sonuc?.ag) return { ok: false, ag: true };          /* kayit duruyor, sonra tekrar */
  kvYaz(BEKLEYEN_ANAHTAR, '');
  return { ok: false, yetersiz: true, mh: sonuc?.total };
}

async function bekleyeniTamamla() {
  const b = await bekleyenOku();
  if (b) await gonder(b);
}

let suruyor = false;
export async function fisSatinAl(adet) {
  if (suruyor) return { ok: false, mesgul: true };
  suruyor = true;
  try {
    /* Yarim kalan varsa ONCE o (ayni kimlikle); yenisi sonra. */
    const once = await bekleyenOku();
    if (once) {
      const r = await gonder(once);
      if (r.ag) return r;
    }
    const b = { opId: yeniKimlik(), fis: Math.floor(adet) };
    kvYaz(BEKLEYEN_ANAHTAR, JSON.stringify(b));
    return await gonder(b);
  } finally {
    suruyor = false;
  }
}

/* ------------------------------------------------- ortak arayuz */

const sayi = (n) => Number(n || 0).toLocaleString(locale());

/* Ust seritteki kasa kutusu. Dugme: dokununca Fis kasasi aciliyor. */
export function kasaHtml() {
  return `
    <button type="button" class="score-box fis-box" id="fis-kutu" aria-label="${t('fis.baslik')}">
      <span>${t('fis.etiket')}</span>
      <strong><b id="fis-sayi">0</b><i class="fis-arti" aria-hidden="true">+</i></strong>
    </button>`;
}

let perde = null;

function perdeKur() {
  if (perde) return perde;
  perde = document.createElement('div');
  perde.className = 'fis-perde';
  perde.hidden = true;
  perde.innerHTML = `
    <div class="fis-kart" role="dialog" aria-modal="true" aria-labelledby="fis-baslik">
      <h2 id="fis-baslik"></h2>
      <p class="fis-mevcut"><i class="fis-jeton" aria-hidden="true"></i><b></b></p>
      <p class="fis-aciklama"></p>
      <button type="button" class="fis-bedava"></button>
      <div class="fis-paketler"></div>
      <p class="fis-bakiye"></p>
      <p class="fis-durum" hidden></p>
      <button type="button" class="btn fis-kapat"></button>
    </div>`;
  document.body.appendChild(perde);
  perde.addEventListener('click', (e) => { if (e.target === perde) dukkanKapat(); });
  perde.querySelector('.fis-kapat').addEventListener('click', () => { haptic.tap(); dukkanKapat(); });
  fisDegisince(() => { if (!perde.hidden) mevcutYaz(); });
  return perde;
}

function mevcutYaz() {
  perde.querySelector('.fis-mevcut b').textContent = t('fis.adet', { n: sayi(fisOku()) });
}

function durumYaz(metin, sinif = '') {
  const el = perde.querySelector('.fis-durum');
  el.hidden = !metin;
  el.className = `fis-durum ${sinif}`;
  el.innerHTML = metin ? mhHtml(metin, IKON) : '';
}

async function bakiyeYaz() {
  const el = perde.querySelector('.fis-bakiye');
  el.innerHTML = mhHtml(t('fis.bakiye', { n: '…' }), IKON);
  const mh = await getPoints();
  el.innerHTML = mhHtml(t('fis.bakiye', { n: sayi(mh) }), IKON);
  for (const d of perde.querySelectorAll('.fis-paket')) d.classList.toggle('yetmez', mh < Number(d.dataset.adet));
}

async function bedavaYaz() {
  const d = perde.querySelector('.fis-bedava');
  const hazir = await bedavaHazirMi();
  d.disabled = !hazir;
  d.innerHTML = hazir
    ? `<span>${t('fis.bedava', { n: sayi(BEDAVA) })}</span><b>${t('fis.bedavaAl')}</b>`
    : `<span>${t('fis.bedavaYarin')}</span>`;
}

/* `bitti`: oyuncu bahis yapamadigi icin acildiysa baslik bunu soyluyor. */
export function dukkanAc({ bitti = false } = {}) {
  perdeKur();
  perde.querySelector('#fis-baslik').textContent = t(bitti ? 'fis.bitti' : 'fis.baslik');
  perde.querySelector('.fis-aciklama').innerHTML = mhHtml(t('fis.aciklama'), IKON);
  perde.querySelector('.fis-kapat').textContent = t('fis.kapat');

  const kutu = perde.querySelector('.fis-paketler');
  kutu.innerHTML = '';
  for (const adet of PAKETLER) {
    const d = document.createElement('button');
    d.type = 'button';
    d.className = 'fis-paket';
    d.dataset.adet = adet;
    d.innerHTML = `<b>${t('fis.adet', { n: sayi(adet) })}</b><span>${mhHtml(`${sayi(adet)} $MH`, IKON)}</span>`;
    d.addEventListener('click', () => satinAlTikla(adet, d));
    kutu.appendChild(d);
  }
  const bedavaBtn = perde.querySelector('.fis-bedava');
  bedavaBtn.onclick = async () => {
    if (await bedavaAl()) {
      haptic.success();
      durumYaz(t('fis.eklendi', { n: sayi(BEDAVA) }), 'iyi');
      bedavaYaz();
    }
  };

  durumYaz('');
  mevcutYaz();
  bedavaYaz();
  bakiyeYaz();
  perde.hidden = false;
}

export function dukkanKapat() {
  if (perde) perde.hidden = true;
}

export const dukkanAcikMi = () => !!perde && !perde.hidden;

async function satinAlTikla(adet, dugme) {
  haptic.tap();
  for (const d of perde.querySelectorAll('.fis-paket')) d.disabled = true;
  dugme.classList.add('bekliyor');
  durumYaz('');
  const r = await fisSatinAl(adet);
  dugme.classList.remove('bekliyor');
  for (const d of perde.querySelectorAll('.fis-paket')) d.disabled = false;
  if (r.ok) {
    haptic.success();
    durumYaz(t('fis.eklendi', { n: sayi(adet) }), 'iyi');
  } else if (r.ag) {
    haptic.error();
    durumYaz(t('fis.hata'), 'kotu');
  } else if (r.yetersiz) {
    haptic.error();
    durumYaz(t('fis.yetersiz'), 'kotu');
  }
  bakiyeYaz();
}

/* Ust seritteki kutuyu bagla. Kasa degisince kutu kendini yeniliyor. */
export function kasaBagla() {
  const el = document.getElementById('fis-sayi');
  const kutu = document.getElementById('fis-kutu');
  const ciz = () => { if (el) el.textContent = sayi(fisOku()); };
  if (kutu) kutu.addEventListener('click', () => { haptic.tap(); dukkanAc(); });
  fisDegisince(ciz);
  ciz();
  return ciz;
}
