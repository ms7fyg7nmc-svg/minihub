/* FIS - sans oyunlarinin ortak kasasi

   NEDEN AYRI BIR PARA BIRIMI

   Hub'in parasi $MH (hub puani) ve o puan sunucuda duruyor, gercek bir
   bakiye gibi davraniyor: oyun bitince sunucu odeme yapiyor, ileride
   token olacak. Sans oyunlarini O paraya baglamak iki sebeple yapilmadi:

   1. ANAYASA: "Gercek para karsiligi sans kutusu yok." $MH su an para
      ile alinmiyor ama ileride token olacagi yaziyor; sansa bagli bir
      oyunun o bakiyeyi yiyip bitirmesi o kapiyi aralar.
   2. Denge: saf sansa dayali bir oyun sunucudan puan basarsa oyuncu
      sinirsiz tur atip beklenen degeri toplar. Diger oyunlar beceriyle
      kazanirken burada bekleme bile gerekmez.

   Bu yuzden sans oyunlarinin kendi FISI var. Fis:
     - yalnizca bu cihazda durur (localStorage), sunucuya hic gitmez,
     - $MH'ye cevrilemez, $MH ile alinamaz,
     - bittiginde BEDAVA yenilenir (asagiya bak).

   Yani bu bir kumar degil, bir simulasyon. Oyuncu hicbir kosulda
   deger kaybetmiyor; kaybedilen tek sey o turun heyecani.

   FIS BITINCE NE OLUR

   Dugmeye basinca BASLANGIC kadar geri yukleniyor. Sinir yok, bekleme
   yok, reklam yok, odeme yok. Bu bilincli: fisi kitlamak oyuncuyu
   para harcamaya ya da beklemeye zorlayan bir karanlik desen olurdu
   (ANAYASA: "Karanlik desen yok"). Fis bir engel degil, bahsin
   anlamli olmasi icin bir birim. */

const ANAHTAR = 'mh_fis';

/* Baslangic ve yenileme tutari AYNI sayi: oyuncu "ne kadar vardi"
   diye dusunmek zorunda kalmasin. */
export const BASLANGIC = 1000;

/* Bu tutarin altina dusunce "Fis yukle" dugmesi goruluyor. En buyuk
   bahis adimindan (100) kucuk olmali, yoksa oyuncu bahis yapamadigi
   halde dugmeyi goremez. */
export const AZ_KALDI = 50;

/* Bahis adimlari. Iki oyun da ayni basamaklari kullaniyor ki oyuncu
   birinden otekine gecerken yeniden ogrenmek zorunda kalmasin. */
export const BAHISLER = [10, 25, 50, 100];

function yerelOku() {
  try {
    return localStorage.getItem(ANAHTAR);
  } catch {
    return null;
  }
}

function yerelYaz(deger) {
  try {
    localStorage.setItem(ANAHTAR, String(deger));
  } catch {
  }
}

/* Bellekte de tutuluyor: localStorage kapali bir tarayicida (gizli
   pencere, izin reddi) oyun yine calissin, sadece sayfa kapaninca
   sifirlansin. */
let bellek = null;

export function fisOku() {
  if (bellek !== null) return bellek;
  const ham = yerelOku();
  /* BOSLUK ONCE KONTROL EDILIYOR. Dogrudan Number(ham) yazilmisti ve
     ilk acilista kasa 1000 yerine 0 gorundu: localStorage bos olunca
     getItem null doner, Number(null) ise NaN degil SIFIR'dir. Yani
     "hic yazilmamis" ile "sifir fis" birbirine karisiyordu ve oyun
     daha ilk ekranda "Fis yukle" diye aciliyordu. */
  if (ham === null || ham === '') {
    bellek = BASLANGIC;
    return bellek;
  }
  const n = Math.floor(Number(ham));
  /* Bozuk deger (elle kurcalanmis, eski bicim): basa don. */
  bellek = Number.isFinite(n) && n >= 0 ? n : BASLANGIC;
  return bellek;
}

export function fisYaz(n) {
  const temiz = Math.max(0, Math.floor(Number(n) || 0));
  bellek = temiz;
  yerelYaz(temiz);
  return temiz;
}

export function fisEkle(n) {
  return fisYaz(fisOku() + (Number(n) || 0));
}

/* Bahsi kasadan DUSER ve basarili olup olmadigini soyler. Oyun once
   bunu cagirip false donerse turu hic baslatmamali. */
export function bahisAl(tutar) {
  const t = Math.max(0, Math.floor(Number(tutar) || 0));
  const varOlan = fisOku();
  if (t <= 0 || varOlan < t) return false;
  fisYaz(varOlan - t);
  return true;
}

export function yenilemeGerek() {
  return fisOku() < AZ_KALDI;
}

export function yenile() {
  return fisYaz(BASLANGIC);
}

/* ---------- ORTAK ARAYUZ PARCALARI ----------

   Iki oyunun da ust seridinde ayni kasa kutusu ve ayni yenileme
   dugmesi duruyor. Tek yerde durmasi, birini degistirip otekini
   unutma ihtimalini kaldiriyor. */

export function kasaHtml(etiket = 'FİŞ') {
  return `
    <div class="score-box fis-box">
      <span>${etiket}</span>
      <strong id="fis-sayi">0</strong>
    </div>`;
}

/* Kasa kutusunu ve yenileme dugmesini sayfaya bagliyor.

   `yenilendi` geri cagrisi, oyunun kendi arayuzunu (bahis dugmeleri
   etkin mi, perde kapanmali mi) tazelemesi icin. */
export function kasaBagla({ yenileBtn, yenilendi } = {}) {
  const sayi = document.getElementById('fis-sayi');

  const ciz = () => {
    if (sayi) sayi.textContent = fisOku().toLocaleString();
    if (yenileBtn) yenileBtn.hidden = !yenilemeGerek();
  };

  if (yenileBtn) {
    yenileBtn.addEventListener('click', () => {
      yenile();
      ciz();
      if (yenilendi) yenilendi();
    });
  }

  ciz();
  return ciz;
}
