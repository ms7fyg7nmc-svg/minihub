/* DORT BEKCI — KURAL MOTORU (saf mantik: DOM yok, zamanlayici yok, cizim yok).
 *
 * Oyun da test de BU dosyayi calistiriyor. Eskiden test, oyunun adim
 * dongusunu kendi icinde ayrica kopyaliyordu; yani gercek kodu degil
 * kopyasini sinıyordu. Artik tek kaynak burasi: oyun (dortbekci.js)
 * yalnizca girdiyi verir, olaylari ses/titresim/ekrana cevirir ve cizer.
 *
 * KURALLAR: orijinal Pac-Man (Namco 1980), kaynak "The Pac-Man Dossier"
 * (Jamey Pittman, pacman.holenet.info). Kod kopyalanmadi; kurallar ve
 * sayilar oradan. Bekcilerin adlari bizim, davranislari orijinalin:
 *     golem = Blinky   orumcek = Pinky   yarasa = Inky   imp = Clyde
 *
 * OLCEK: orijinal labirentte 244 yem var, bizimkinde 223. Yem sayisina
 * bagli butun esikler (evden cikis, Elroy, meyve) bu oranla olceklenir.
 *
 * BIRIMLER: hiz = kare/saniye. Orijinalin %100'u bizde 7,0 kare/sn
 * (1. seviyede Pac-Man %80 = 5,6 - oyunun eski hissi korunuyor).
 * Zaman milisaniye; adim() 60 fps karesi cinsinden dt alir.
 */
import { HARITA, EN, BOY, TUNEL_SATIR } from './labirent.mjs?v331';

export const YONLER = [
  { x: 0, y: -1, ad: 'yukari' },
  { x: -1, y: 0, ad: 'sol' },
  { x: 0, y: 1, ad: 'asagi' },
  { x: 1, y: 0, ad: 'sag' },
];
const [YUKARI, SOL, ASAGI, SAG] = YONLER;
const ters = (y) => YONLER.find((q) => q.x === -y.x && q.y === -y.y);

export const sar = (x) => (x < 0 ? EN - 1 : x >= EN ? 0 : x);

/* ---------------------------------------------------------------- sabitler */

const TAM_HIZ = 7.0;                 /* orijinalin %100'u, kare/sn */
const GOZ_HIZ = 10;                  /* yenen bekcinin gozleri eve kosar */
const EV_HIZ = 3.0;                  /* evin icinde ve kapida */
const KARE_MS = 1000 / 60;

const TOPLAM_YEM = HARITA.join('').replace(/[^.o]/g, '').length;   /* 223 */
const olc = (n) => Math.max(1, Math.round(n * TOPLAM_YEM / 244));

export const EV = { x: 10, y: 12, kapiY: 11, onu: { x: 10, y: 10 } };
/* Meyve evin altinda, orijinaldeki gibi; oyuncunun yolunun uzerinde. */
export const MEYVE_YERI = { x: 10, y: 14 };
export const OYUNCU_BASLA = { x: 10, y: 18 };
export const EK_CAN_PUANI = 10000;
/* Sunucudaki odeme tavaniyla AYNI (bot/worker.js OYUN_ODEME.dortbekci). */
export const SKOR_TAVAN = 60000;

export const YEM_PUAN = 10;
export const BUYUK_PUAN = 50;
export const BEKCI_PUAN = [200, 400, 800, 1600];   /* ayni buyuk yemle ust uste */

/* Bekciler. Evden cikis sirasi orumcek, yarasa, imp (Pinky, Inky, Clyde).
   Golem (Blinky) evin DISINDA baslar. */
export const BEKCI_TANIM = [
  { id: 'golem',   kose: { x: EN - 2, y: 1 },       bas: { x: 10, y: 10 }, disarida: true },
  { id: 'orumcek', kose: { x: 1, y: 1 },            bas: { x: 10, y: 12 } },
  /* alt koseler BOY-3: 21. satir duvar (cikmazlar kapatildi, labirent.mjs) */
  { id: 'yarasa',  kose: { x: EN - 2, y: BOY - 3 }, bas: { x: 9,  y: 12 } },
  { id: 'imp',     kose: { x: 1, y: BOY - 3 },      bas: { x: 11, y: 12 } },
];
const CIKIS_SIRASI = ['orumcek', 'yarasa', 'imp'];

/* ------------------------------------------------------- seviye tablosu
 * Dossier, Tablo A.1 + Bolum 4. Yuzdeler orijinalin %100'una gore. */
const KORKU_SN =   [6, 5, 4, 3, 2, 5, 2, 2, 1, 5, 2, 1, 1, 3, 1, 1, 0, 1];
const KORKU_FLAS = [5, 5, 5, 5, 5, 5, 5, 5, 3, 5, 5, 3, 3, 5, 3, 3, 0, 3];
const ELROY = [   /* [kalan yem, hiz] x2 */
  [[20, 0.80], [10, 0.85]],
  [[30, 0.90], [15, 0.95]],
  [[40, 0.90], [20, 0.95]], [[40, 0.90], [20, 0.95]],
  [[40, 1.00], [20, 1.05]],
  [[50, 1.00], [25, 1.05]], [[50, 1.00], [25, 1.05]], [[50, 1.00], [25, 1.05]],
  [[60, 1.00], [30, 1.05]], [[60, 1.00], [30, 1.05]], [[60, 1.00], [30, 1.05]],
  [[80, 1.00], [40, 1.05]], [[80, 1.00], [40, 1.05]], [[80, 1.00], [40, 1.05]],
  [[100, 1.00], [50, 1.05]], [[100, 1.00], [50, 1.05]], [[100, 1.00], [50, 1.05]], [[100, 1.00], [50, 1.05]],
];
const MEYVE = [
  ['kiraz', 100], ['cilek', 300], ['seftali', 500], ['seftali', 500],
  ['elma', 700], ['elma', 700], ['uzum', 1000], ['uzum', 1000],
  ['yildiz', 2000], ['yildiz', 2000], ['can', 3000], ['can', 3000],
];

export function seviyeAyar(n) {
  const i = n - 1;
  const hiz = n === 1 ? [0.80, 0.90, 0.75, 0.50, 0.40]
    : n <= 4 ? [0.90, 0.95, 0.85, 0.55, 0.45]
      : n <= 20 ? [1.00, 1.00, 0.95, 0.60, 0.50]
        : [0.90, 0.90, 0.95, 0.60, 0.50];
  const [pac, pacKorku, bekci, bekciKorku, tunel] = hiz.map((h) => h * TAM_HIZ);
  const el = ELROY[Math.min(i, ELROY.length - 1)];
  const [meyveAd, meyvePuan] = MEYVE[i] || ['anahtar', 5000];
  /* dagil/kovala saniyeleri (Dossier Tablo 3) */
  const donem = n === 1 ? [7, 20, 7, 20, 5, 20, 5, Infinity]
    : n <= 4 ? [7, 20, 7, 20, 5, 1033, 1 / 60, Infinity]
      : [5, 20, 5, 20, 5, 1037, 1 / 60, Infinity];
  return {
    pac, pacKorku, bekci, bekciKorku, tunel,
    korkuMs: (i < KORKU_SN.length ? KORKU_SN[i] : 0) * 1000,
    flas: i < KORKU_FLAS.length ? KORKU_FLAS[i] : 0,
    elroy: el.map(([kalan, h]) => ({ kalan: olc(kalan), hiz: h * TAM_HIZ })),
    meyve: { ad: meyveAd, puan: meyvePuan },
    donemler: donem.map((s, k) => ({ mod: k % 2 ? 'kovala' : 'dagil', ms: s * 1000 })),
    /* evden cikis: kisisel yem sinirlari (Pinky 0; Inky 30/0; Clyde 60/50/0) */
    sinir: { orumcek: 0, yarasa: n === 1 ? olc(30) : 0, imp: n === 1 ? olc(60) : n === 2 ? olc(50) : 0 },
    yemsizMs: n < 5 ? 4000 : 3000,
  };
}
export const GENEL_SINIR = { orumcek: olc(7), yarasa: olc(17), imp: olc(32) };
export const MEYVE_ESIK = [olc(70), olc(170)];

/* ------------------------------------------------------------ yardimcilar */

export function gecilir(x, y, kapiAcik = false) {
  if (y < 0 || y >= BOY) return false;
  const c = HARITA[y][sar(x)];
  if (c === '-') return kapiAcik;
  return c !== '#';
}

/* Tunel = yan uclar (orijinalde labirentin disinda kalan gecit). Onceden
   butun 10. satir tunel sayiliyordu ve bekciler orta koridorun tamaminda
   tunel hizinda (yavas) yuruyordu. */
export const tunelMi = (x, y) => y === TUNEL_SATIR && (x <= 0 || x >= EN - 1);

export function ilerlet(v, hiz, dt) {
  v.ilerleme += hiz * dt / 60;
  let yeniKare = false;
  while (v.ilerleme >= 1) {
    v.ilerleme -= 1;
    v.x = sar(v.x + v.yon.x);
    v.y += v.yon.y;
    yeniKare = true;
  }
  return yeniKare;
}

/* Surekli konum ve en yakin kare (yem yeme, carpisma). */
export const surekli = (v) => ({ x: v.x + v.yon.x * v.ilerleme, y: v.y + v.yon.y * v.ilerleme });
const enYakinKare = (v) => (v.ilerleme >= 0.5
  ? { x: sar(v.x + v.yon.x), y: v.y + v.yon.y } : { x: v.x, y: v.y });

/* --------------------------------------------------------- bekci hedefleri */

export function hedefKare(b, oyuncu, bekciler, mod, elroy = 0) {
  if (b.durum === 'goz') return EV.onu;
  /* Elroy: golem dagilma doneminde de oyuncuyu kovalar. */
  if (mod === 'dagil' && !(b.id === 'golem' && elroy > 0)) return b.kose;

  const o = oyuncu;
  const on = (n) => ({ x: o.x + o.yon.x * n, y: o.y + o.yon.y * n });

  switch (b.id) {
    case 'golem':                                          /* Blinky: dogrudan uzerine */
      return { x: o.x, y: o.y };
    case 'orumcek':                                        /* Pinky: 4 kare onu */
      return on(4);
    case 'yarasa': {                                       /* Inky: golem -> (2 kare on) x2 */
      const g = bekciler.find((q) => q.id === 'golem') || b;
      const ara = on(2);
      return { x: ara.x + (ara.x - g.x), y: ara.y + (ara.y - g.y) };
    }
    case 'imp': {                                          /* Clyde: 8 kareden yakinsa kosesine */
      const d = Math.hypot(b.x - o.x, b.y - o.y);
      return d >= 8 ? { x: o.x, y: o.y } : b.kose;
    }
    default:
      return { x: o.x, y: o.y };
  }
}

/* Kavsakta karar: kendi istegiyle geri donmek YOK; hedefe en yakin cikis;
   esitlikte yukari > sol > asagi > sag. Korkmusken rastgele. */
export function bekciYonSec(b, oyuncu, bekciler, mod, elroy = 0, rnd = Math.random) {
  const geri = ters(b.yon) || SOL;
  const goz = b.durum === 'goz';
  const aday = YONLER.filter((y) => !(y.x === geri.x && y.y === geri.y)
    && gecilir(b.x + y.x, b.y + y.y, goz));
  if (!aday.length) return geri;                          /* cikmaz sokak */

  if (b.korkmus && !goz) return aday[Math.floor(rnd() * aday.length)];

  const hedef = hedefKare(b, oyuncu, bekciler, mod, elroy);
  let enIyi = aday[0], enIyiM = Infinity;
  for (const y of aday) {                                  /* YONLER sirasi = esitlik sirasi */
    const nx = sar(b.x + y.x), ny = b.y + y.y;
    const m = (nx - hedef.x) ** 2 + (ny - hedef.y) ** 2;
    if (m < enIyiM) { enIyiM = m; enIyi = y; }
  }
  return enIyi;
}

/* --------------------------------------------------------------- durum */

export function yeniOyun({ can = 3, seviye = 1 } = {}) {
  const d = {
    seviye, skor: 0, can, ekCanVerildi: false, bitti: false,
    harita: null, kalanYem: 0, yenenYem: 0,
    oyuncu: null, bekciler: [],
    donemNo: 0, donemKalan: 0, mod: 'dagil',
    korkuKalan: 0, yenenBekci: 0,
    kisisel: { orumcek: 0, yarasa: 0, imp: 0 }, genelAcik: false, genel: 0, yemsizMs: 0,
    meyve: null, meyveCikti: 0, elroyAskida: false,
  };
  seviyeKur(d);
  return d;
}

function seviyeKur(d) {
  d.ayar = seviyeAyar(d.seviye);
  d.harita = HARITA.map((r) => r.split(''));
  d.kalanYem = TOPLAM_YEM;
  d.yenenYem = 0;
  d.kisisel = { orumcek: 0, yarasa: 0, imp: 0 };
  d.genelAcik = false; d.genel = 0;
  d.meyveCikti = 0;
  d.elroyAskida = false;
  turBasla(d);
}

/* Tur basi: herkes yerine; yenen yemler KORUNUR. Can kaybindan sonra
   evden cikis GENEL sayaca gecer ve Elroy, imp evden cikana dek askida. */
export function turBasla(d, olumSonrasi = false) {
  d.oyuncu = { ...OYUNCU_BASLA, yon: SOL, istek: null, ilerleme: 0, bekleMs: 0 };
  d.bekciler = BEKCI_TANIM.map((t) => ({
    id: t.id, kose: t.kose, x: t.bas.x, y: t.bas.y, ilerleme: 0,
    yon: SOL, durum: t.disarida ? 'aktif' : 'ev', korkmus: false,
  }));
  d.donemNo = 0; d.donemKalan = d.ayar.donemler[0].ms; d.mod = 'dagil';
  d.korkuKalan = 0; d.yenenBekci = 0;
  d.yemsizMs = 0;
  d.meyve = null;
  if (olumSonrasi) { d.genelAcik = true; d.genel = 0; d.elroyAskida = true; }
  evdenSal(d);                                             /* sinir 0 olanlar hemen cikar */
}

export const elroySeviyesi = (d) => {
  if (d.elroyAskida) return 0;
  const [e1, e2] = d.ayar.elroy;
  return d.kalanYem <= e2.kalan ? 2 : d.kalanYem <= e1.kalan ? 1 : 0;
};

/* Evde bekleyen ilk (tercih edilen) bekci. */
const siradaki = (d) => CIKIS_SIRASI.map((id) => d.bekciler.find((b) => b.id === id))
  .find((b) => b && b.durum === 'ev');

function cikar(b) { b.durum = 'cikiyor'; b.ilerleme = 0; }

/* Sayaclara gore evden cikis. */
function evdenSal(d) {
  const b = siradaki(d);
  if (!b) return;
  if (d.genelAcik) {
    if (d.genel >= GENEL_SINIR[b.id] && b.id !== 'imp') cikar(b);
    /* imp evdeyken genel sayac sinira varinca genel sayac KAPANIR,
       kisisel sayaclar kaldigi yerden devam eder. */
    if (b.id === 'imp' && d.genel >= GENEL_SINIR.imp) d.genelAcik = false;
    return;
  }
  if (d.kisisel[b.id] >= d.ayar.sinir[b.id]) { cikar(b); evdenSal(d); }
}

function yemSayaci(d) {
  d.yemsizMs = 0;
  if (d.genelAcik) d.genel++;
  else { const b = siradaki(d); if (b) d.kisisel[b.id]++; }
  evdenSal(d);
}

/* ----------------------------------------------------------- oyuncu */

const KOSE_PAYI = 0.25;   /* kavsaktan bu kadar once/sonra donulebilir (kose donme avantaji) */

function oyuncuYuru(d, dt) {
  const o = d.oyuncu;
  /* Yem yerken kare kaybi: yem basina 1, buyuk yemde 3 kare (Dossier). */
  if (o.bekleMs > 0) { o.bekleMs -= dt * KARE_MS; if (o.bekleMs > 0) return; }

  const ist = o.istek;
  if (ist) {
    if (ist.x === -o.yon.x && ist.y === -o.yon.y) {
      /* GERI DONUS HER AN serbest (orijinalde de boyle). Onceden yalnizca
         kare ortasinda uygulaniyordu; oyuncu tehlikeyi gorup donemiyordu. */
      if (o.ilerleme > 0) { o.x = sar(o.x + o.yon.x); o.y += o.yon.y; o.ilerleme = 1 - o.ilerleme; }
      o.yon = ist; o.istek = null;
    } else if (ist !== o.yon) {
      if (o.ilerleme <= KOSE_PAYI && gecilir(o.x + ist.x, o.y + ist.y)) {
        o.ilerleme = 0; o.yon = ist; o.istek = null;           /* gec donus */
      } else if (o.ilerleme >= 1 - KOSE_PAYI) {
        const nx = sar(o.x + o.yon.x), ny = o.y + o.yon.y;
        if (gecilir(nx + ist.x, ny + ist.y)) {               /* erken donus */
          o.x = nx; o.y = ny; o.ilerleme = 0; o.yon = ist; o.istek = null;
        }
      }
    } else o.istek = null;
  }

  if (o.ilerleme === 0 && !gecilir(o.x + o.yon.x, o.y + o.yon.y)) return;   /* duvara dayandi */
  const hiz = d.korkuKalan > 0 ? d.ayar.pacKorku : d.ayar.pac;
  if (ilerlet(o, hiz, dt) && !gecilir(o.x + o.yon.x, o.y + o.yon.y)) o.ilerleme = 0;
}

/* ------------------------------------------------------------ bekciler */

function bekciHiz(d, b) {
  if (b.durum === 'goz') return GOZ_HIZ;
  if (b.durum === 'cikiyor' || b.durum === 'giriyor') return EV_HIZ;
  if (tunelMi(b.x, b.y)) return d.ayar.tunel;
  if (b.korkmus) return d.ayar.bekciKorku;
  if (b.id === 'golem') {
    const e = elroySeviyesi(d);
    if (e) return d.ayar.elroy[e - 1].hiz;
  }
  return d.ayar.bekci;
}

function bekciYuru(d, b, dt, rnd) {
  if (b.durum === 'ev') return;

  if (b.durum === 'cikiyor') {
    /* Once yatayda ortaya, sonra kapidan yukari; kapinin onunde sola doner. */
    b.yon = b.x < EV.x ? SAG : b.x > EV.x ? SOL : YUKARI;
    if (ilerlet(b, EV_HIZ, dt)) {
      b.ilerleme = 0;
      if (b.y <= EV.onu.y && b.x === EV.x) {
        /* Evdeyken geri donus sinyali geldiyse (mod degisimi / buyuk yem)
           sola degil SAGA cikar (Dossier: "exit to the right"). */
        b.durum = 'aktif'; b.yon = b.sagaCik ? SAG : SOL; b.sagaCik = false;
      }
    }
    return;
  }
  if (b.durum === 'giriyor') {                             /* gozler kapidan iceri */
    b.yon = ASAGI;
    if (ilerlet(b, GOZ_HIZ * 0.5, dt)) {
      b.ilerleme = 0;
      if (b.y >= EV.y) { b.korkmus = false; cikar(b); }  /* dirilir ve HEMEN cikar */
    }
    return;
  }

  /* Kapinin hemen onunde yenen bekcinin gozleri o kareye hic "girmiyor";
     yeni kare olayini beklemeden iceri yonlendir. */
  if (b.durum === 'goz' && b.x === EV.onu.x && b.y === EV.onu.y && b.ilerleme < 0.05) {
    b.durum = 'giriyor'; b.ilerleme = 0; return;
  }
  const elroy = b.id === 'golem' ? elroySeviyesi(d) : 0;
  if (!gecilir(b.x + b.yon.x, b.y + b.yon.y, b.durum === 'goz')) {
    b.yon = bekciYonSec(b, d.oyuncu, d.bekciler, d.mod, elroy, rnd);
  }
  if (ilerlet(b, bekciHiz(d, b), dt)) {
    if (b.durum === 'goz' && b.x === EV.onu.x && b.y === EV.onu.y) {
      b.durum = 'giriyor'; b.ilerleme = 0; return;
    }
    b.yon = bekciYonSec(b, d.oyuncu, d.bekciler, d.mod, elroy, rnd);
  }
}

/* ---------------------------------------------------------------- adim
 * dt: 60 fps karesi cinsinden gecen sure. Doner: olay listesi
 *   { tur: 'yem' | 'buyuk' | 'bekci' (puan) | 'meyve' (puan) | 'ekCan'
 *          | 'olum' | 'bitti' | 'seviye' }
 */
/* Zorla geri donus: disaridakiler hemen doner; evdekiler/cikanlar sinyali
   hatirlar ve evden SAGA cikar. */
function tersCevir(d) {
  for (const b of d.bekciler) {
    if (b.durum === 'aktif') b.yon = ters(b.yon);
    else if (b.durum === 'ev' || b.durum === 'cikiyor') b.sagaCik = true;
  }
}

export function adim(d, dt, rnd = Math.random) {
  const olaylar = [];
  if (d.bitti) return olaylar;
  const ms = dt * KARE_MS;
  const puan = (p) => {
    d.skor = Math.min(SKOR_TAVAN, d.skor + p);
    if (!d.ekCanVerildi && d.skor >= EK_CAN_PUANI) { d.ekCanVerildi = true; d.can++; olaylar.push({ tur: 'ekCan' }); }
  };

  /* --- korku ve donem saatleri. Donem saati korku SIRASINDA DURUR.
     Onceden mutlak bir bitis zamani tutuluyordu; korku bitince gecikmis
     degisim hemen oluyordu, yani saat aslinda hic durmuyordu. */
  if (d.korkuKalan > 0) {
    d.korkuKalan -= ms;
    if (d.korkuKalan <= 0) { d.korkuKalan = 0; for (const b of d.bekciler) b.korkmus = false; }
  } else if (d.donemNo < d.ayar.donemler.length - 1) {
    d.donemKalan -= ms;
    if (d.donemKalan <= 0) {
      d.donemNo++;
      d.mod = d.ayar.donemler[d.donemNo].mod;
      d.donemKalan += d.ayar.donemler[d.donemNo].ms;
      /* Mod degisiminde ZORLA geri donus (bekciler kendiliginden donmez). */
      tersCevir(d);
    }
  }

  /* --- yemsiz gecen sure: uzun sure yem yenmezse siradaki bekci cikar */
  d.yemsizMs += ms;
  if (d.yemsizMs >= d.ayar.yemsizMs) {
    d.yemsizMs = 0;
    const b = siradaki(d);
    if (b) cikar(b);
  }
  /* Elroy askisi: imp evden cikinca kalkar */
  if (d.elroyAskida && d.bekciler.find((b) => b.id === 'imp')?.durum !== 'ev') d.elroyAskida = false;

  /* --- oyuncu */
  oyuncuYuru(d, dt);
  const k = enYakinKare(d.oyuncu);
  const c = d.harita[k.y]?.[k.x];
  if (c === '.' || c === 'o') {
    d.harita[k.y][k.x] = ' ';
    d.kalanYem--; d.yenenYem++;
    yemSayaci(d);
    if (c === 'o') {
      puan(BUYUK_PUAN);
      d.oyuncu.bekleMs += 3 * KARE_MS;
      d.yenenBekci = 0;
      tersCevir(d);
      if (d.ayar.korkuMs > 0) {
        d.korkuKalan = d.ayar.korkuMs;
        for (const b of d.bekciler) if (b.durum !== 'goz' && b.durum !== 'giriyor') b.korkmus = true;
      }
      olaylar.push({ tur: 'buyuk' });
    } else {
      puan(YEM_PUAN);
      d.oyuncu.bekleMs += KARE_MS;
      olaylar.push({ tur: 'yem' });
    }
    if (d.meyveCikti < MEYVE_ESIK.length && d.yenenYem >= MEYVE_ESIK[d.meyveCikti]) {
      d.meyveCikti++;
      d.meyve = { ...MEYVE_YERI, ...d.ayar.meyve, kalanMs: 9000 + rnd() * 1000 };
    }
    if (d.kalanYem === 0) {                                  /* SEVIYE BITTI */
      d.seviye++;
      seviyeKur(d);
      olaylar.push({ tur: 'seviye', seviye: d.seviye });
      return olaylar;
    }
  }

  /* --- meyve */
  if (d.meyve) {
    d.meyve.kalanMs -= ms;
    if (k.x === d.meyve.x && k.y === d.meyve.y) {
      puan(d.meyve.puan);
      olaylar.push({ tur: 'meyve', puan: d.meyve.puan, x: d.meyve.x, y: d.meyve.y });
      d.meyve = null;
    } else if (d.meyve.kalanMs <= 0) d.meyve = null;
  }

  /* --- bekciler */
  for (const b of d.bekciler) bekciYuru(d, b, dt, rnd);

  /* --- carpisma: SUREKLI konuma gore (karsilikli gelen iki karakter
     ayni karede hic bulunmayip birbirinin icinden gecmesin). */
  const op = surekli(d.oyuncu);
  for (const b of d.bekciler) {
    if (b.durum === 'ev' || b.durum === 'goz' || b.durum === 'giriyor') continue;
    if (b.durum === 'cikiyor' && b.y > EV.kapiY) continue;
    const bp = surekli(b);
    const dx = Math.min(Math.abs(bp.x - op.x), EN - Math.abs(bp.x - op.x));
    if (Math.hypot(dx, bp.y - op.y) > 0.7) continue;
    if (b.korkmus) {
      const p = BEKCI_PUAN[Math.min(3, d.yenenBekci++)];
      puan(p);
      b.durum = 'goz'; b.korkmus = false;
      olaylar.push({ tur: 'bekci', puan: p, x: bp.x, y: bp.y });
    } else {
      d.can--;
      /* Yakalanma ANINDAKI konum: oyun olum canlandirmasini burada oynatir
         (turBasla herkesi yerine tasimadan once). */
      const yer = { x: op.x, y: op.y };
      if (d.can <= 0) { d.bitti = true; olaylar.push({ tur: 'bitti', ...yer }); }
      else { turBasla(d, true); olaylar.push({ tur: 'olum', ...yer }); }
      return olaylar;
    }
  }
  return olaylar;
}
