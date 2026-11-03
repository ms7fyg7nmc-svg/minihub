/* SANSLI CIVILER - ORANLARIN TEK CAPASI

   NEDEN AYRI DOSYA

   Oyunun butun sans matematigi burada ve bu dosya tarayiciya ait
   hicbir seye dokunmuyor: ne canvas, ne Telegram, ne localStorage.
   Bu yuzden Node'dan dogrudan calistirilabiliyor ve `test-sans.mjs`
   ayni sayilari OKUYUP denetleyebiliyor.

   Ejderha oyunundaki `kur.js` ile ayni fikir: oran tek bir yerde
   durur, denetci o yerden okur. Carpanlari degistiren biri test
   dosyasini ayrica guncellemek zorunda kalmaz; denetci zaten yeni
   sayiyla hesaplar ve kasa payi bandin disina cikarsa bagirir. */

/* Kac satir civi. 12 satir -> 13 kova, 2^12 = 4096 esit olasi yol. */
export const SATIR = 12;

/* Kovalarin carpanlari, soldan saga.

   Ortadaki kova 0,2x: topun en cok dustugu yer orasi (4096 yolun
   924'u) ve kasa payi oradan geliyor. Kenarlarda 50x var ama o kovaya
   giden tek bir yol var: 4096'da 1.

   Beklenen geri odeme %96,8 - kasa payi %3,2. Kamikaze'nin %3'une
   yakin tutuldu ki iki oyun arasinda "hangisi daha cimri" diye bir
   fark olmasin. */
export const CARPAN = [50, 15, 5, 2, 1, 0.5, 0.2, 0.5, 1, 2, 5, 15, 50];

/* Her kovaya kac yol cikiyor. Elle yazilmadi: Pascal ucgeni SATIR kez
   katlanarak uretiliyor, yani SATIR'i degistiren biri burayi
   guncellemek zorunda degil. */
export const PAY = (() => {
  let satir = [1];
  for (let i = 0; i < SATIR; i++) {
    const yeni = [1];
    for (let k = 0; k < satir.length - 1; k++) yeni.push(satir[k] + satir[k + 1]);
    yeni.push(1);
    satir = yeni;
  }
  return satir;
})();

export const TOPLAM_YOL = PAY.reduce((a, b) => a + b, 0);

/* Beklenen geri odeme: 1 fis bahisle uzun vadede geri gelen fis.
   0,968 -> oyuncu 1000 fis oynarsa ortalama 968 fis geri aliyor. */
export function geriOdeme() {
  let toplam = 0;
  for (let k = 0; k < PAY.length; k++) toplam += PAY[k] * CARPAN[k];
  return toplam / TOPLAM_YOL;
}

/* BIR TURUN TAMAMI. Topun yolu: her satirda bir yazi-tura.

   `rastgele` disaridan veriliyor ki denetci tekrarlanabilir bir
   kaynakla (tohumlu uretec) milyonlarca tur kosturabilsin. Oyunda
   Math.random geciliyor.

   Donen: { yol: [bool...], kova: indeks } */
export function tur(rastgele = Math.random) {
  const yol = [];
  let kova = 0;
  for (let i = 0; i < SATIR; i++) {
    const saga = rastgele() < 0.5;
    if (saga) kova++;
    yol.push(saga);
  }
  return { yol, kova };
}
