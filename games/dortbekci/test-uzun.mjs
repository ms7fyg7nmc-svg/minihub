/* DORT BEKCI — UZUN BENZETIM (bot oyuncu + degismezler).
 *
 * Kural testleri (test-dortbekci.mjs) tek tek durumlari sinar. Bu dosya
 * motoru SAATLERCE oynatir ve oyunun hicbir aninda bozulmamasi gereken
 * seyleri her karede denetler:
 *   - aktif bekci ve oyuncu hicbir zaman duvarin icinde degil
 *   - gozler eve 12 saniyeden kisa surede variyor (sonsuz dongu yok)
 *   - aktif bekci 4 saniyeden uzun ayni karede kalmiyor (takilma yok)
 *   - korku suresi seviyenin tablosunu asmiyor
 *   - skor hic azalmiyor, tavani asmiyor
 * Bot gercek bir oyuncu gibi oynar (en yakin yeme yol bulur, korkmamis
 * bekciden kacar, korkmusu kovalar) ki seviyeler gercekten bitsin.
 *
 *   node games/dortbekci/test-uzun.mjs            hizli (8 tohum)
 *   node games/dortbekci/test-uzun.mjs --cok      40 tohum (zorluk olcumu)
 */
import { HARITA, EN, BOY } from './labirent.mjs?v331';
import { YONLER, adim, yeniOyun, gecilir, seviyeAyar, SKOR_TAVAN, surekli, EV } from './logic.mjs?v331';

const COK = process.argv.includes('--cok');
const TOHUM_SAYI = COK ? 40 : 8;
const SURE_SN = COK ? 600 : 300;

function tohumlu(s) { return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
const sar = (x) => (x < 0 ? EN - 1 : x >= EN ? 0 : x);

/* ---------------------------------------------------------------- bot */
/* Guvenli kare: oyuncu oraya tehlikeli bekcilerden ONCE varabiliyorsa.
   Bekci uzakliklari cok kaynakli BFS (bekcinin bulundugu ve onundeki
   kare). Oyuncu BFS'i yalnizca guvenli karelerden genisler; en yakin
   yeme (bekci korkmussa bekciye) gider. Guvenli yem yoksa: yakindaki
   buyuk yeme, o da yoksa bekcilerden en uzak komsuya kacar. */
const KOMSU = (x, y) => YONLER.map((q) => ({ q, x: sar(x + q.x), y: y + q.y })).filter((n) => gecilir(n.x, n.y));
function bfs(kaynaklar, gecer = () => true) {
  const m = new Map();
  const k = [];
  for (const [x, y, d0] of kaynaklar) { const a = `${x},${y}`; if (!m.has(a) || m.get(a) > d0) { m.set(a, d0); k.push([x, y]); } }
  while (k.length) {
    const [x, y] = k.shift();
    const d = m.get(`${x},${y}`);
    for (const n of KOMSU(x, y)) {
      const a = `${n.x},${n.y}`;
      if (m.has(a) || !gecer(n.x, n.y, d + 1)) continue;
      m.set(a, d + 1); k.push([n.x, n.y]);
    }
  }
  return m;
}
function botYon(d) {
  const o = d.oyuncu;
  const ox = o.ilerleme >= 0.5 ? sar(o.x + o.yon.x) : o.x, oy = o.ilerleme >= 0.5 ? o.y + o.yon.y : o.y;
  const tehlikeli = d.bekciler.filter((b) => (b.durum === 'aktif' || b.durum === 'cikiyor') && !(b.korkmus && d.korkuKalan > 1500));
  const avlar = d.bekciler.filter((b) => b.durum === 'aktif' && b.korkmus && d.korkuKalan > 1500);
  const kaynak = [];
  for (const b of tehlikeli) {
    kaynak.push([b.x, b.y, 0]);
    if (gecilir(b.x + b.yon.x, b.y + b.yon.y)) kaynak.push([sar(b.x + b.yon.x), b.y + b.yon.y, 0]);
  }
  const gd = bfs(kaynak);
  const pay = 2;
  const guvenli = (x, y, pd) => (gd.get(`${x},${y}`) ?? 99) > pd + pay;
  const yol = new Map([[`${ox},${oy}`, null]]);
  const pdMap = bfs([[ox, oy, 0]], (x, y, pd) => guvenli(x, y, pd));
  /* hedef sec */
  const adaylar = [];
  for (const [a, pd] of pdMap) {
    if (pd === 0) continue;
    const [x, y] = a.split(',').map(Number);
    const c = d.harita[y][x];
    let deger = 0;
    if (avlar.some((b) => b.x === x && b.y === y)) deger = 50;
    else if (c === 'o') deger = tehlikeli.some((b) => (gd.get(`${ox},${oy}`) ?? 99) < 7) ? 40 : 2;
    else if (c === '.') deger = 10;
    else if (d.meyve && d.meyve.x === x && d.meyve.y === y) deger = 30;
    if (deger) adaylar.push({ x, y, puan: deger - pd * 1.5 });
  }
  adaylar.sort((a, b) => b.puan - a.puan);
  const hedef = adaylar[0];
  if (hedef) {
    /* hedeften geriye: oyuncuya en yakin ilk adimi bul */
    const geri = bfs([[hedef.x, hedef.y, 0]], (x, y) => pdMap.has(`${x},${y}`));
    let enIyi = null, enIyiD = Infinity;
    for (const n of KOMSU(ox, oy)) {
      const dd = geri.get(`${n.x},${n.y}`);
      if (dd !== undefined && dd < enIyiD) { enIyiD = dd; enIyi = n.q; }
    }
    if (enIyi) return enIyi;
  }
  /* kacis: bekcilerden en uzak komsu */
  let kac = null, kacD = -1;
  for (const n of KOMSU(ox, oy)) { const g = gd.get(`${n.x},${n.y}`) ?? 99; if (g > kacD) { kacD = g; kac = n.q; } }
  return kac || o.yon;
}

/* ------------------------------------------------------------ benzetim */
let hata = 0;
const hataYaz = (m) => { if (hata < 25) console.log('  HATA', m); hata++; };
const ozet = [];

for (let tohum = 1; tohum <= TOHUM_SAYI; tohum++) {
  const rnd = tohumlu(tohum * 7919);
  const d = yeniOyun();
  const sabit = new Map();        /* bekci id -> {x,y,ms} */
  const gozBas = new Map();       /* bekci id -> goz olmaya basladigi ms */
  let ms = 0, oncekiSkor = 0, olum = 0, enIyiSeviye = 1, gozMax = 0;
  for (let kare = 0; kare < SURE_SN * 60 && !d.bitti; kare++) {
    ms += 1000 / 60;
    if (kare % 2 === 0) d.oyuncu.istek = botYon(d);
    const olaylar = adim(d, 1, rnd);
    for (const e of olaylar) if (e.tur === 'olum') olum++;
    if (d.seviye > enIyiSeviye) enIyiSeviye = d.seviye;

    /* --- degismezler --- */
    const o = d.oyuncu;
    if (!gecilir(o.x, o.y)) hataYaz(`tohum ${tohum}: oyuncu duvarda ${o.x},${o.y}`);
    if (d.skor < oncekiSkor && !olaylar.some((e) => e.tur === 'seviye')) hataYaz(`tohum ${tohum}: skor azaldi`);
    if (d.skor > SKOR_TAVAN) hataYaz(`tohum ${tohum}: skor tavani asti`);
    oncekiSkor = d.skor;
    if (d.korkuKalan > d.ayar.korkuMs + 1) hataYaz(`tohum ${tohum}: korku tablo disi ${d.korkuKalan}`);
    for (const b of d.bekciler) {
      if (b.durum === 'aktif' && !gecilir(b.x, b.y)) hataYaz(`tohum ${tohum}: ${b.id} duvarda ${b.x},${b.y}`);
      if (b.y < 0 || b.y >= BOY || b.x < 0 || b.x >= EN) hataYaz(`tohum ${tohum}: ${b.id} labirent disinda`);
      /* gozler eve varmali */
      if (b.durum === 'goz') {
        if (!gozBas.has(b.id)) gozBas.set(b.id, ms);
        const s = ms - gozBas.get(b.id);
        gozMax = Math.max(gozMax, s);
        if (s > 12000) { hataYaz(`tohum ${tohum}: ${b.id} gozleri 12 sn'dir eve varamadi @${b.x},${b.y}`); gozBas.set(b.id, ms); }
      } else gozBas.delete(b.id);
      /* takilma */
      if (b.durum === 'aktif') {
        const s = sabit.get(b.id);
        if (!s || s.x !== b.x || s.y !== b.y) sabit.set(b.id, { x: b.x, y: b.y, ms });
        else if (ms - s.ms > 4000) { hataYaz(`tohum ${tohum}: ${b.id} 4 sn ayni karede ${b.x},${b.y}`); s.ms = ms; }
      } else sabit.delete(b.id);
    }
    /* can kaybindan sonra oyun motoru durmaz ama gercek oyunda bekler;
       burada hemen devam ediyoruz. */
  }
  ozet.push({ tohum, skor: d.skor, seviye: enIyiSeviye, olum, bitti: d.bitti, sn: Math.round(ms / 1000), gozMax: Math.round(gozMax) });
}

console.log('tohum  skor   seviye  olum  sure   gozler-eve-en-uzun');
for (const r of ozet) {
  console.log(`${String(r.tohum).padStart(5)} ${String(r.skor).padStart(6)} ${String(r.seviye).padStart(6)} ${String(r.olum).padStart(5)} ${String(r.sn).padStart(5)}s ${String(r.gozMax).padStart(6)}ms ${r.bitti ? '(oyun bitti)' : ''}`);
}
const ort = (k) => (ozet.reduce((s, r) => s + r[k], 0) / ozet.length).toFixed(1);
console.log(`\nortalama: skor ${ort('skor')}  en yuksek seviye ${ort('seviye')}  olum ${ort('olum')}`);
const seviyeGecen = ozet.filter((r) => r.seviye >= 2).length;
console.log(`bot ${ozet.length} oyunun ${seviyeGecen} tanesinde (3 canla) en az bir seviye bitirdi`);

/* "Seviye bitirilebilir mi" botun becerisini degil haritayi sinar: her yem
   ulasilabilir, son yem yenince seviye atliyor. 3 canla bot cogu zaman
   bitiremiyor (iyi oyuncu degil); o yuzden burada bol canla oynatiyoruz. */
let bitirilen = 0;
for (let tohum = 1; tohum <= 12 && !bitirilen; tohum++) {
  const rnd = tohumlu(tohum * 7919);
  const d = yeniOyun({ can: 99 });
  for (let kare = 0; kare < 300 * 60 && d.seviye === 1; kare++) {
    if (kare % 2 === 0) d.oyuncu.istek = botYon(d);
    adim(d, 1, rnd);
  }
  if (d.seviye > 1) bitirilen++;
}

let ok = 0, kotu = 0;
const t = (ad, sart, ek = '') => { if (sart) { ok++; console.log('OK  ', ad); } else { kotu++; console.log('FAIL', ad, ek); } };
t('uzun oyunda hicbir degismez bozulmadi', hata === 0, `-> ${hata} ihlal`);
t('seviye bitirilebilir (bol canli bot son yemi yiyip seviye atladi)', bitirilen > 0);
console.log(`\n${ok} basarili, ${kotu} basarisiz`);
process.exit(kotu ? 1 : 0);
