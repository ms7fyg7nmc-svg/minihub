/* SANS OYUNLARININ DENETCISI

   Iki oyun var ve ikisinin de sonucu rastgele: Sansli Civiler ve
   Kamikaze. Rastgele bir oyunda "calisiyor" demek yetmez - ONEMLI OLAN
   DAGILIM. Gozle bakarak bir carpan tablosunun %97 mi %70 mi geri odeme
   verdigi anlasilmiyor; birkac tur oynayip "iyi gibi" demek hic bir sey
   soylemiyor.

   Bu dosya oranlari OYUNUN KENDI dosyalarindan okuyor (oran.js), teste
   kopyalamiyor. Carpanlari degistiren biri burayi guncellemek zorunda
   degil: denetci yeni sayiyla hesaplar ve kasa payi bandin disina
   cikarsa bagirir. Ejderha oyunundaki kur.js + test-kur.mjs ikilisiyle
   ayni duzen.

   Kullanim:
     node test-sans.mjs

   NE DENETLIYOR

   1. Tam matematik: carpan tablosundan cikan beklenen geri odeme
      kabul bandinda mi (oyuncu lehine %94-%99 arasi).
   2. Benzetim: oyunun GERCEK tur fonksiyonu yuz binlerce kez
      kosturulup ampirik geri odeme tam hesapla ayni mi.
      Tam matematigin dogru olup oyunun yanlis kodlanmasi bu adimda
      yakalanir.
   3. Kamikaze'de "dogru strateji" olmadigi: bes ayri cekme hedefinde
      geri odeme ayni cikmali. Biri otekinden iyi cikiyorsa oyun
      kirilmis demektir.
   4. Oyuncuya gosterilen sayinin gercek dusus noktasini asmadigi. */

import {
  SATIR, CARPAN, PAY, TOPLAM_YOL, geriOdeme, tur as civiTur,
} from './games/civi/oran.js?v332';
import {
  KASA_PAYI, HIZ, TAVAN, dususNoktasi, carpanAt, sureIcin,
} from './games/kamikaze/oran.js?v332';

/* Kabul bandi. Alt sinir oyuncuyu korur (cok cimri bir oyun), ust
   sinir oyunun kendisini (geri odeme 1'i gecerse fis sonsuza gider ve
   bahis anlamini yitirir). */
const ALT = 0.94;
const UST = 0.99;

/* Tohumlu uretec: benzetim her kosuda AYNI sonucu verir. Math.random
   ile yazilsa test bazen gecer bazen kalirdi ve kimse hangisinin dogru
   oldugunu bilemezdi. mulberry32, kamu mali. */
function uretec(tohum) {
  let a = tohum >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let gecti = 0;
let kaldi = 0;

function check(ad, kosul, ek = '') {
  if (kosul) {
    gecti++;
    console.log(`  ok   ${ad}${ek ? '  ' + ek : ''}`);
  } else {
    kaldi++;
    console.log(`  KALDI ${ad}${ek ? '  ' + ek : ''}`);
  }
}

const yuzde = (o) => `%${(o * 100).toFixed(2).replace('.', ',')}`;

/* ==================== SANSLI CIVILER ==================== */

console.log('\nSANSLI CIVILER');

check('tablo boyu satir sayisiyla uyuyor',
      CARPAN.length === SATIR + 1 && PAY.length === SATIR + 1,
      `-> ${SATIR} satir, ${CARPAN.length} kova`);

check('olasi yol sayisi 2^satir',
      TOPLAM_YOL === 2 ** SATIR,
      `-> ${TOPLAM_YOL}`);

/* Pay dizisi BAGIMSIZ hesapla dogrulaniyor: oran.js Pascal ucgeni
   katliyor, burada faktoriyelden binom katsayisi cikariliyor. Ikisi
   ayni cikmazsa biri yanlistir. */
function binom(n, k) {
  let s = 1;
  for (let i = 0; i < k; i++) s = (s * (n - i)) / (i + 1);
  return Math.round(s);
}
const bagimsizPay = Array.from({ length: SATIR + 1 }, (_, k) => binom(SATIR, k));
check('yol sayilari binom katsayilariyla ayni',
      JSON.stringify(PAY) === JSON.stringify(bagimsizPay),
      `-> ${PAY.join(',')}`);

const tamOdeme = geriOdeme();
check('tam hesap: geri odeme bantta',
      tamOdeme >= ALT && tamOdeme <= UST,
      `-> ${yuzde(tamOdeme)} geri odeme, kasa payi ${yuzde(1 - tamOdeme)}`);

check('carpan tablosu simetrik',
      CARPAN.every((v, i) => v === CARPAN[CARPAN.length - 1 - i]),
      '-> sol ve sag ayni');

/* Benzetim: oyunun kendi tur() fonksiyonu. */
const TUR = 400000;
{
  const rnd = uretec(20261103);
  const sayim = new Array(SATIR + 1).fill(0);
  let odenen = 0;
  for (let i = 0; i < TUR; i++) {
    const { yol, kova } = civiTur(rnd);
    /* Yolun kendisi de denetlenmeli: kova, saga sapma sayisi olmali. */
    if (yol.filter(Boolean).length !== kova) {
      check('tur(): kova yolla uyusmuyor', false, `-> tur ${i}`);
      break;
    }
    sayim[kova]++;
    odenen += CARPAN[kova];
  }
  const ampirik = odenen / TUR;
  check('benzetim: ampirik geri odeme tam hesapla ayni',
        Math.abs(ampirik - tamOdeme) < 0.02,
        `-> ${yuzde(ampirik)} (tam ${yuzde(tamOdeme)}, ${TUR.toLocaleString('tr')} tur)`);

  /* Kova dagilimi: en sapan kova bile beklenenden %20'den fazla
     uzaklasmasin (kenar kovalar nadir oldugu icin gorece tolerans). */
  let enKotu = 0;
  let enKotuKova = 0;
  for (let k = 0; k <= SATIR; k++) {
    const beklenen = (PAY[k] / TOPLAM_YOL) * TUR;
    const sapma = Math.abs(sayim[k] - beklenen) / beklenen;
    if (sapma > enKotu) { enKotu = sapma; enKotuKova = k; }
  }
  check('benzetim: kova dagilimi binoma uyuyor',
        enKotu < 0.2,
        `-> en sapan kova ${enKotuKova}, sapma ${yuzde(enKotu)}`);

  console.log('\n  kova  carpan   olasilik      ampirik');
  for (let k = 0; k <= SATIR; k++) {
    const p = PAY[k] / TOPLAM_YOL;
    console.log(
      `   ${String(k).padStart(2)}   ${String(CARPAN[k]).padStart(5)}x   ` +
      `${yuzde(p).padStart(8)}   ${yuzde(sayim[k] / TUR).padStart(8)}`,
    );
  }
}

/* ==================== KAMIKAZE ==================== */

console.log('\nKAMIKAZE');

check('kasa payi carpani makul',
      KASA_PAYI >= ALT && KASA_PAYI <= UST,
      `-> ${KASA_PAYI} (kasa payi ${yuzde(1 - KASA_PAYI)})`);

check('en kucuk dusus 1,00x',
      dususNoktasi(0) === 1,
      `-> u=0 icin ${dususNoktasi(0)}`);

check('dusus noktasi u ile birlikte buyuyor',
      dususNoktasi(0.1) < dususNoktasi(0.5) && dususNoktasi(0.5) < dususNoktasi(0.9),
      `-> ${dususNoktasi(0.1)} < ${dususNoktasi(0.5)} < ${dususNoktasi(0.9)}`);

/* Gosterilen carpan, oyuncunun cekebilecegi gercek degeri asmamali:
   oyuncu ekranda 2,50x gorup 2,47x'te dusmus olmamali. Asagi
   yuvarlama bunu garanti ediyor.

   Karsilastirma `max(1, gercek)` ile yapiliyor, cunku 1,00x oyunun
   tabani: carpan 1,00'dan basliyor ve dongu ilk karede dususu zaten
   kontrol ediyor, yani ham deger 0,98 da olsa oyuncu 1,00x'te
   cekemez - o tur kalkis aninda biter. Ham degerle karsilastirmak
   bu %3'luk "aninda dusen tur" dilimini yanlis yere ihlal sayardi;
   denetci ilk kosusta tam bunu bagirdi. */
{
  const rnd = uretec(777);
  let asan = 0;
  for (let i = 0; i < 100000; i++) {
    const u = rnd();
    const gosterilen = dususNoktasi(u);
    const cekilebilir = Math.max(1, KASA_PAYI / (1 - u));
    if (gosterilen > cekilebilir + 1e-9) asan++;
  }
  check('gosterilen carpan cekilebilir degeri asmiyor', asan === 0,
        `-> ${asan} ihlal / 100.000`);
}

/* ASIL SINAV: hangi hedefte cekersen cek geri odeme ayni olmali.
   Ayni olmazsa bir "dogru strateji" dogar ve oyun kirilir. */
{
  const HEDEFLER = [1.2, 1.5, 2, 5, 10, 50];
  const N = 300000;
  console.log('\n  hedef   kazanma olasiligi   geri odeme');
  let enBuyukFark = 0;
  for (const T of HEDEFLER) {
    const rnd = uretec(31337 + Math.round(T * 100));
    let kazanan = 0;
    for (let i = 0; i < N; i++) {
      /* TAVAN'a varinca tur otomatik cekiliyor, yani hedefi TAVAN'in
         ustunde olan biri de TAVAN'da odeniyor. */
      if (dususNoktasi(rnd()) >= Math.min(T, TAVAN)) kazanan++;
    }
    const olasilik = kazanan / N;
    const odeme = olasilik * T;
    enBuyukFark = Math.max(enBuyukFark, Math.abs(odeme - KASA_PAYI));
    console.log(
      `  ${String(T).padStart(5)}x   ${yuzde(olasilik).padStart(8)}` +
      `            ${yuzde(odeme).padStart(8)}`,
    );
  }
  check('her hedefte geri odeme ayni',
        enBuyukFark < 0.02,
        `-> en buyuk sapma ${yuzde(enBuyukFark)}`);
}

/* Tur sureleri: denge ayarlarken "oyun ne kadar suruyor" sorusunun
   cevabi. Testin kendisi degil, bilgi; ama ust sinir denetleniyor. */
{
  console.log('\n  carpan   kac saniyede');
  for (const m of [1.5, 2, 5, 10, 50, TAVAN]) {
    console.log(`  ${String(m).padStart(5)}x   ${sureIcin(m).toFixed(1)} s`);
  }
  check('en uzun tur 40 saniyeyi gecmiyor',
        sureIcin(TAVAN) < 40,
        `-> tavan ${TAVAN}x, ${sureIcin(TAVAN).toFixed(1)} s (hiz ${HIZ})`);
  check('carpanAt tavani asmiyor',
        carpanAt(10000) === TAVAN,
        `-> ${carpanAt(10000)}`);

  /* Medyan tur: olasiligin yarisinda ucak bundan once dusuyor. */
  const medyan = dususNoktasi(0.5);
  check('medyan tur mobilde makul (2-8 s)',
        sureIcin(medyan) >= 2 && sureIcin(medyan) <= 8,
        `-> medyan ${medyan}x, ${sureIcin(medyan).toFixed(1)} s`);
}

console.log(`\n${gecti} basarili, ${kaldi} basarisiz`);
process.exit(kaldi > 0 ? 1 : 0);
