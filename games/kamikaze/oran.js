/* KAMIKAZE - ORANLARIN TEK CAPASI

   Oyunun butun sans matematigi burada; tarayiciya ait hicbir seye
   dokunmuyor, o yuzden Node'dan calisiyor ve `test-sans.mjs` ayni
   sayilari okuyup denetliyor. (Bkz. games/civi/oran.js, ayni fikir.) */

/* Kasa payi carpani. 0,97 -> kasa payi %3.

   Bu sayinin ozelligi: oyuncu HANGI carpanda cekmeye calisirsa
   calissin beklenen geri odeme ayni kaliyor.

     Hedef T'de cekme basarisi:  P(dusus >= T) = 0,97 / T
     Beklenen geri odeme:        T x 0,97 / T  = 0,97

   Yani "once 1,2x'te cek, sonra buyut" gibi bir kurnazlik yok.
   test-sans.mjs bunu bes ayri hedefte dogruluyor. */
export const KASA_PAYI = 0.97;

/* Carpanin buyume hizi: m(t) = e^(HIZ * t), t saniye.
   0,19 ile medyan tur (1,94x) 3,5 saniye, 10x 12 saniye suruyor.
   Daha yavasi mobilde sikici; daha hizlisi "Cek" dugmesine
   yetisilemez hale getiriyor. */
export const HIZ = 0.19;

/* Tavan. Buraya varinca tur otomatik cekilmis sayiliyor, yoksa cok
   nadir bir turda ucak dakikalarca ucardi. Beklenen degeri
   DEGISTIRMIYOR: oyuncuya 100x'te cekmis gibi odeniyor. */
export const TAVAN = 100;

/* DUSUS NOKTASI. Tek cagri, tur basinda.

   `u` disaridan veriliyor ki denetci dagilimi tekrarlanabilir bir
   kaynakla sinasin. Oyunda Math.random() geciliyor.

   Iki basamaga ASAGI yuvarlaniyor: oyuncuya gosterilen carpan hicbir
   zaman gercek dusus noktasinin ustune cikmasin. */
export function dususNoktasi(u = Math.random()) {
  const ham = KASA_PAYI / (1 - u);
  return Math.max(1, Math.floor(ham * 100) / 100);
}

/* t saniye sonra carpan. */
export function carpanAt(t) {
  return Math.min(TAVAN, Math.exp(HIZ * t));
}

/* Belirli bir carpana kac saniyede varildigi - denge ayarlarken
   "bu oyun ne kadar suruyor" sorusunun cevabi. */
export function sureIcin(carpan) {
  return Math.log(Math.max(1, carpan)) / HIZ;
}
