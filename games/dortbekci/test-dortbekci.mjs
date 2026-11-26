/* DORT BEKCI — kural testleri. GERCEK motoru (logic.mjs) calistirir.
 *
 * Eskiden bu dosya oyunun adim dongusunu kendi icinde kopyaliyordu, yani
 * gercek kodu degil kopyasini sinıyordu. Artik oyun ve test ayni adim()
 * fonksiyonunu kullaniyor.
 *
 * Her test orijinal Pac-Man'in bir kuralini sinar (kaynak: The Pac-Man
 * Dossier). Calistir:  node games/dortbekci/test-dortbekci.mjs
 */
import { HARITA, EN, BOY } from './labirent.mjs?v332';
import {
  YONLER, adim, yeniOyun, turBasla, hedefKare, bekciYonSec, seviyeAyar,
  tunelMi, GENEL_SINIR, MEYVE_ESIK, MEYVE_YERI, EV, gecilir, SKOR_TAVAN,
} from './logic.mjs?v332';

let ok = 0, kotu = 0;
const t = (ad, sart, ek = '') => {
  if (sart) { ok++; console.log('OK  ', ad); } else { kotu++; console.log('FAIL', ad, ek); }
};
const [YUKARI, SOL, ASAGI, SAG] = YONLER;

/* tekrarlanabilir rastgele */
function tohumlu(s) { return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

const bul = (d, id) => d.bekciler.find((b) => b.id === id);
const donduR = (d) => { d.oyuncu.bekleMs = 1e12; };           /* oyuncuyu kimildatma */
function sure(d, sn, rnd = tohumlu(1), gozle = null) {
  const olaylar = [];
  for (let i = 0; i < sn * 60; i++) {
    olaylar.push(...adim(d, 1, rnd));
    if (gozle) gozle(d, i / 60);
    if (d.bitti) break;
  }
  return olaylar;
}
/* N yemi oyuncuyu yemin ustune koyarak ye (bekcilerden uzak olanlar). */
function yemYe(d, n, sadeceKucuk = true) {
  let yenen = 0;
  for (let y = 0; y < BOY && yenen < n; y++) {
    for (let x = 0; x < EN && yenen < n; x++) {
      const c = d.harita[y][x];
      if (c !== '.' && !(c === 'o' && !sadeceKucuk)) continue;
      const yakin = d.bekciler.some((b) => b.durum !== 'ev' && Math.hypot(b.x - x, b.y - y) < 3);
      if (yakin) continue;
      Object.assign(d.oyuncu, { x, y, ilerleme: 0, bekleMs: 1e12 });
      const o = adim(d, 0.001);
      if (o.some((e) => e.tur === 'yem' || e.tur === 'buyuk')) yenen++;
    }
  }
  return yenen;
}

/* ---------------------------------------------------------- baslangic */
let d = yeniOyun();
t('golem (Blinky) evin DISINDA, kapinin ustunde basliyor',
  bul(d, 'golem').durum === 'aktif' && bul(d, 'golem').y === EV.onu.y);
t('orumcek (Pinky) hemen cikiyor, yarasa ve imp evde bekliyor',
  bul(d, 'orumcek').durum === 'cikiyor' && bul(d, 'yarasa').durum === 'ev' && bul(d, 'imp').durum === 'ev');

/* ---------------------------------------------------- evden cikis: yem sayaci */
d = yeniOyun();
const sinir = seviyeAyar(1).sinir;
yemYe(d, sinir.yarasa - 1);
t(`yarasa ${sinir.yarasa}. yemden ONCE cikmiyor`, bul(d, 'yarasa').durum === 'ev');
yemYe(d, 1);
t(`yarasa ${sinir.yarasa}. yemde cikiyor (Inky 30/244)`, bul(d, 'yarasa').durum === 'cikiyor');
yemYe(d, sinir.imp - 1);
t(`imp ${sinir.imp}. yemden ONCE cikmiyor`, bul(d, 'imp').durum === 'ev');
yemYe(d, 1);
t(`imp ${sinir.imp}. yemde cikiyor (Clyde 60/244)`, bul(d, 'imp').durum === 'cikiyor');

/* ---------------------------------------------------- yemsiz sure */
d = yeniOyun(); donduR(d);
sure(d, 3.9);
t('yem yenmezse 3,9 sn: yarasa hala evde', bul(d, 'yarasa').durum === 'ev');
sure(d, 0.2);
t('yem yenmezse 4 sn: yarasa cikiyor (yemsiz zamanlayici)', bul(d, 'yarasa').durum !== 'ev');

/* ---------------------------------------------------- donem saati */
d = yeniOyun(); donduR(d);
sure(d, 6.9);
t('7. saniyeden once hala dagilma', d.mod === 'dagil');
{
  /* Golemi uzun bir koridorun ORTASINA koy ki ayni karede kavsak karari
     karismasin; mod degistigi kareyi tek tek izle. */
  const g = bul(d, 'golem');
  Object.assign(g, { x: 5, y: 20, yon: SAG, ilerleme: 0.3, durum: 'aktif' });
  let k = 0;
  while (d.mod === 'dagil' && k++ < 30) adim(d, 1);
  t('7. saniyede kovalamaya geciliyor', d.mod === 'kovala');
  t('mod degisiminde bekciler ZORLA geri donuyor', g.yon === SOL, `-> ${g.yon.ad}`);
  /* Evdeki bekci sinyali kacirmaz: cikinca sola degil SAGA doner (Dossier). */
  const y = d.bekciler.find((b) => b.durum === 'ev' || b.durum === 'cikiyor');
  const evde = !!y;
  if (y) y.durum = 'cikiyor';
  k = 0;
  while (y && y.durum !== 'aktif' && k++ < 600) adim(d, 1);
  t('evdeyken mod degisirse bekci evden SAGA cikiyor', evde && y.durum === 'aktif' && y.yon === SAG,
    `-> ${evde ? y.id + ' ' + y.durum + ' ' + y.yon.ad : 'evde bekci yok'}`);
}
{
  /* Sinyal yoksa her zamanki gibi SOLA cikar. */
  const dd = yeniOyun(); donduR(dd);
  const o = bul(dd, 'orumcek');
  let k = 0;
  while (o.durum !== 'aktif' && k++ < 600) adim(dd, 1);
  t('sinyal yokken bekci evden SOLA cikiyor', o.durum === 'aktif' && o.yon === SOL, `-> ${o.durum} ${o.yon.ad}`);
}

d = yeniOyun(); donduR(d);
sure(d, 3);
/* buyuk yemi ye */
{
  const [bx, by] = [1, 2];          /* sol ust buyuk yem */
  Object.assign(d.oyuncu, { x: bx, y: by, ilerleme: 0 });
  adim(d, 0.001);
}
t('buyuk yem korku baslatiyor (1. seviye 6 sn)', d.korkuKalan > 5900);
sure(d, 6.2);
t('korku bitti', d.korkuKalan === 0);
t('donem saati korku boyunca DURDU (3+6 sn sonra hala dagilma)', d.mod === 'dagil');
sure(d, 3.8);
t('korkudan sonra kalan 4 sn dolunca kovalama', d.mod === 'kovala');

/* ---------------------------------------------------- korku ve puanlar */
d = yeniOyun();
sure(d, 0.001);
for (const b of d.bekciler) { b.durum = 'aktif'; b.x = 1; b.y = 4; b.ilerleme = 0; b.yon = SAG; }
Object.assign(d.oyuncu, { x: 1, y: 2, ilerleme: 0, bekleMs: 1e12 });
adim(d, 0.001);
const korkanlar = d.bekciler.filter((b) => b.korkmus).length;
t('buyuk yemde dort bekci de korkuyor', korkanlar === 4, `-> ${korkanlar}`);
const puanlar = [];
for (const b of d.bekciler) {
  Object.assign(d.oyuncu, { x: b.x, y: b.y, ilerleme: 0 });
  for (const e of adim(d, 0.001)) if (e.tur === 'bekci') puanlar.push(e.puan);
}
t('ayni buyuk yemle bekciler 200/400/800/1600', JSON.stringify(puanlar) === '[200,400,800,1600]', '-> ' + JSON.stringify(puanlar));
t('yenen bekci goz olup eve donuyor', d.bekciler.every((b) => b.durum === 'goz'));
d.oyuncu.x = -50; d.oyuncu.y = -50;          /* carpisma olmasin */
{
  const gordu = Object.fromEntries(d.bekciler.map((b) => [b.id, new Set()]));
  sure(d, 8, tohumlu(1), (dd) => { for (const b of dd.bekciler) gordu[b.id].add(b.durum); });
  t('gozler eve donuyor, iceri giriyor, dirilip HEMEN cikiyor (evde beklemeden)',
    Object.values(gordu).every((s) => s.has('giriyor') && s.has('cikiyor') && !s.has('ev'))
    && d.bekciler.every((b) => b.durum === 'aktif'),
    '-> ' + Object.entries(gordu).map(([k, v]) => k + ':' + [...v].join('>')).join(' '));
}

/* ---------------------------------------------------- hizlar ve tunel */
const a1 = seviyeAyar(1);
t('1. seviye hiz oranlari: bekci %75, korkmus %50, tunel %40 (oyuncu %80)',
  Math.abs(a1.bekci / a1.pac - 0.75 / 0.80) < 1e-9 && Math.abs(a1.bekciKorku / a1.pac - 0.5 / 0.8) < 1e-9
  && Math.abs(a1.tunel / a1.pac - 0.4 / 0.8) < 1e-9);
t('tunel YALNIZ yan uclar; orta koridor tunel degil', tunelMi(0, 10) && tunelMi(EN - 1, 10) && !tunelMi(10, 10) && !tunelMi(3, 10));
t('korku suresi seviyeyle kisaliyor (6, 5, 4, 3 sn)',
  [1, 2, 3, 4].map((n) => seviyeAyar(n).korkuMs).join() === '6000,5000,4000,3000');

/* ---------------------------------------------------- oyuncu kontrolu */
d = yeniOyun();
Object.assign(d.oyuncu, { x: 4, y: 4, yon: SAG, ilerleme: 0.4, bekleMs: 0, istek: SOL });
const onceX = d.oyuncu.x + d.oyuncu.ilerleme;
adim(d, 0.001);
const sonraX = d.oyuncu.x + d.oyuncu.yon.x * d.oyuncu.ilerleme;
t('oyuncu kare ORTASINDA da geri donebiliyor (yerinden ziplamadan)',
  d.oyuncu.yon === SOL && Math.abs(sonraX - onceX) < 0.05, `-> ${onceX} -> ${sonraX} ${d.oyuncu.yon.ad}`);

d = yeniOyun();
/* (4,4)'ten saga giderken (4,5)'e asagi donulebilir mi: (4,5) gecilir */
Object.assign(d.oyuncu, { x: 3, y: 4, yon: SAG, ilerleme: 0.8, bekleMs: 0, istek: ASAGI });
adim(d, 0.001);
t('kavsaga varmadan erken donus (kose donme avantaji)', d.oyuncu.yon === ASAGI && d.oyuncu.x === 4,
  `-> ${d.oyuncu.x},${d.oyuncu.y} ${d.oyuncu.yon.ad} gecilir=${gecilir(4, 5)}`);

/* ---------------------------------------------------- Elroy */
d = yeniOyun(); donduR(d);
d.kalanYem = seviyeAyar(1).elroy[0].kalan;
t('Elroy 1: son yemlerde golem dagilmada da oyuncuyu kovaliyor',
  JSON.stringify(hedefKare(bul(d, 'golem'), d.oyuncu, d.bekciler, 'dagil', 1)) === JSON.stringify({ x: d.oyuncu.x, y: d.oyuncu.y }));

/* ---------------------------------------------------- meyve, ek can, seviye */
d = yeniOyun();
yemYe(d, MEYVE_ESIK[0]);
t(`${MEYVE_ESIK[0]}. yemde meyve cikiyor`, d.meyve && d.meyve.x === MEYVE_YERI.x && d.meyve.puan === 100);
Object.assign(d.oyuncu, { x: MEYVE_YERI.x, y: MEYVE_YERI.y, ilerleme: 0 });
const mo = adim(d, 0.001);
t('meyve yenince 100 puan (1. seviye kiraz)', mo.some((e) => e.tur === 'meyve' && e.puan === 100) && !d.meyve);

d = yeniOyun();
d.skor = 9995;
const canOnce = d.can;
yemYe(d, 1);
t('10.000 puanda bir ek can', d.can === canOnce + 1 && d.ekCanVerildi);
yemYe(d, 1);
t('ek can yalnizca bir kez', d.can === canOnce + 1);

d = yeniOyun();
for (let y = 0; y < BOY; y++) for (let x = 0; x < EN; x++) if ('.o'.includes(d.harita[y][x])) d.harita[y][x] = ' ';
d.harita[4][4] = '.'; d.kalanYem = 1;
d.skor = 1234; const can2 = d.can;
Object.assign(d.oyuncu, { x: 4, y: 4, ilerleme: 0 });
const so = adim(d, 0.001);
t('butun yemler bitince SONRAKI SEVIYE (oyun bitmiyor)', so.some((e) => e.tur === 'seviye') && d.seviye === 2 && !d.bitti);
t('yeni seviyede labirent dolu, skor ve can korunuyor', d.kalanYem > 200 && d.skor === 1244 && d.can === can2);

d = yeniOyun(); d.skor = SKOR_TAVAN - 5; yemYe(d, 2);
t('skor sunucu tavanini asmiyor', d.skor === SKOR_TAVAN);

/* ---------------------------------------------------- can kaybi */
d = yeniOyun();
yemYe(d, 5);
const kalan = d.kalanYem;
const g = bul(d, 'golem');
Object.assign(g, { x: d.oyuncu.x, y: d.oyuncu.y, ilerleme: 0, durum: 'aktif', korkmus: false });
const ol = adim(d, 0.001);
t('bekciye degince can gidiyor, yenen yemler korunuyor', ol.some((e) => e.tur === 'olum') && d.can === 2 && d.kalanYem === kalan);
t('can kaybindan sonra orumcek GENEL sayaci bekliyor (hemen cikmiyor)', bul(d, 'orumcek').durum === 'ev' && d.genelAcik);
yemYe(d, GENEL_SINIR.orumcek);
t(`genel sayac ${GENEL_SINIR.orumcek}. yemde orumcegi cikariyor`, bul(d, 'orumcek').durum === 'cikiyor');

/* ---------------------------------------------------- yapay zeka (eski testler) */
d = yeniOyun();
d.oyuncu.bekleMs = 1e12;
const r = sure(d, 25, tohumlu(7));
t('duran oyuncu 25 saniyede yakalaniyor', r.some((e) => e.tur === 'olum'));

d = yeniOyun(); donduR(d);
{
  const enYakin = Object.fromEntries(d.bekciler.map((b) => [b.id, Infinity]));
  /* carpisma olmasin: oyuncuyu labirent disina koy */
  d.oyuncu.x = -50; d.oyuncu.y = -50;
  sure(d, 7, tohumlu(3), (dd) => {
    for (const b of dd.bekciler) if (b.durum === 'aktif') enYakin[b.id] = Math.min(enYakin[b.id], Math.hypot(b.x - b.kose.x, b.y - b.kose.y));
  });
  t('ilk dagilmada (7 sn) golem ve orumcek kosesine variyor',
    enYakin.golem <= 1.5 && enYakin.orumcek <= 1.5, '-> ' + JSON.stringify(enYakin));
}

const o = { x: 10, y: 10, yon: SAG };
const bek = [{ id: 'golem', x: 5, y: 5 }];
const hk = (b, mod = 'kovala') => JSON.stringify(hedefKare(b, o, bek, mod));
t('golem hedefi = oyuncunun karesi', hk({ id: 'golem' }) === '{"x":10,"y":10}');
t('orumcek hedefi = 4 kare on', hk({ id: 'orumcek' }) === '{"x":14,"y":10}');
t('yarasa hedefi = golemden 2-kare-on uzerinden iki kat', hk({ id: 'yarasa' }) === '{"x":19,"y":15}');
t('imp YAKINKEN kendi kosesine', hk({ id: 'imp', kose: { x: 1, y: 20 }, x: 10, y: 11 }) === '{"x":1,"y":20}');
t('imp UZAKKEN oyuncuya', hk({ id: 'imp', kose: { x: 1, y: 20 }, x: 1, y: 1 }) === '{"x":10,"y":10}');
t('dagilmada hedef = kose', hk({ id: 'golem', kose: { x: 19, y: 1 } }, 'dagil') === '{"x":19,"y":1}');
const b2 = { id: 'golem', kose: { x: 19, y: 1 }, x: 10, y: 10, yon: SAG, durum: 'aktif' };
const sec = bekciYonSec(b2, { x: 1, y: 10, yon: SOL }, bek, 'kovala');
t('bekci kendi istegiyle geri donmuyor', !(sec.x === -1 && sec.y === 0), '-> ' + sec.ad);


/* ---------------------------------------------------- harita */
{
  const ac = (x, y) => y >= 0 && y < BOY && !'#-'.includes(HARITA[y][(x + EN) % EN]);
  const evIci = (x, y) => y === 12 && x >= 8 && x <= 12;
  const cikmaz = [];
  for (let y = 0; y < BOY; y++) for (let x = 0; x < EN; x++) {
    if (!ac(x, y) || evIci(x, y)) continue;
    if (YONLER.filter((q) => ac(x + q.x, y + q.y)).length <= 1) cikmaz.push(`${x},${y}`);
  }
  t('labirentte cikmaz sokak yok (Pac-Man tasarim kurali)', cikmaz.length === 0, '-> ' + cikmaz.join(' '));
  t('labirent soldan saga simetrik', HARITA.every((r) => r === [...r].reverse().join('')));
  t('bekci koseleri acik karelerde', d && [{ x: 1, y: 1 }, { x: EN - 2, y: 1 }, { x: 1, y: BOY - 3 }, { x: EN - 2, y: BOY - 3 }].every((k) => gecilir(k.x, k.y)));

  /* gozler HER acik kareden, HER yonden eve varmali */
  let enUzun = 0, varamayan = [];
  for (let y = 0; y < BOY; y++) for (let x = 0; x < EN; x++) {
    if (!ac(x, y) || evIci(x, y)) continue;
    for (const yon of YONLER) {
      const dd = yeniOyun(); Object.assign(dd.oyuncu, { x: -50, y: -50, bekleMs: 1e12 });
      const b = dd.bekciler[0];
      Object.assign(b, { x, y, yon, ilerleme: 0, durum: 'goz', korkmus: false });
      for (const q of dd.bekciler.slice(1)) q.durum = 'ev';
      let k = 0;
      while (b.durum === 'goz' && k < 600) { adim(dd, 1); k++; }
      if (b.durum === 'goz') varamayan.push(`${x},${y},${yon.ad}`);
      enUzun = Math.max(enUzun, k / 60);
    }
  }
  t(`gozler her kareden eve 10 sn icinde variyor (en uzun ${enUzun.toFixed(1)} sn)`, varamayan.length === 0,
    `-> ${varamayan.length} durum: ${varamayan.slice(0, 6).join(' ')}`);
}

/* ---------------------------------------------------- uzun oyun: kilitlenme yok */
d = yeniOyun({ can: 99 });
const rnd = tohumlu(11);
let ilerledi = true;
for (let sn = 0; sn < 240 && !d.bitti; sn++) {
  if (sn % 2 === 0) d.oyuncu.istek = YONLER[Math.floor(rnd() * 4)];
  const kalanOnce = d.kalanYem;
  sure(d, 1, rnd);
  void kalanOnce;
}
t('240 sn rastgele oyun: hata yok, yem yeniyor, bekciler labirentte',
  d.kalanYem < 222 && d.bekciler.every((b) => b.y >= 0 && b.y < BOY && (b.durum !== 'aktif' || gecilir(b.x, b.y))),
  '-> kalan ' + d.kalanYem + ' ' + d.bekciler.map((b) => `${b.id}:${b.durum}@${b.x},${b.y}`).join(' '));

console.log(`\n${ok} basarili, ${kotu} basarisiz`);
process.exit(kotu ? 1 : 0);
