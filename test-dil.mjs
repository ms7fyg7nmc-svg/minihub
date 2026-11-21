/* DIL DENETCISI

   18 Kasim 2026'da Ispanyol bir oyuncu bildirdi: hub Ispanyolca acildi
   ama oyuna girince her sey TURKCE oldu. Sebep sozlukte eksik anahtar
   degil, EKSIGIN SESSIZ OLMASIYDI.

   js/i18n-hook.js'teki t() su sirayla bakiyor:
     1. DICT[dil]['<oyun>.<anahtar>']
     2. DICT[dil]['<anahtar>']            (ortak metinler)
     3. registerItemTexts paketi
     4. oyunun KENDI registerTexts yedegi   <-- hepsi TURKCE

   Yani sozlukte olmayan her metin, oyuncunun dili ne olursa olsun
   Turkce basiliyor. Hata vermiyor, loga dusmuyor, testten gecip
   yayina cikiyor. Dort Bekci, Ilk Ucus ve Kule boyle yayinlandi:
   42 metin, dort dilde de yok.

   Bu denetci o sessizligi bozar. Her oyunun kullandigi butun
   anahtarlari toplar (registerTexts yedegi + koddaki t('...') cagrilari
   + HTML'deki data-i18n) ve DORT dilde de sozlukte olmalarini ister.

   Kullanim:
     node test-dil.mjs

   Yeni oyun eklerken: registerTexts yedegi yine Turkce kalabilir, ama
   ayni anahtarlar js/i18n.js'teki dort blokta da bulunmali. Bu dosya
   gecmeden yayina cikarma.
*/

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';

const KOK = dirname(new URL(import.meta.url).pathname);
const DILLER = ['en', 'tr', 'es', 'ru'];

/* ---- sozlugu oku ------------------------------------------------ */

function sozlukAnahtarlari(src, dil) {
  const bas = new RegExp(`^  ${dil}: \\{$`, 'm').exec(src);
  if (!bas) throw new Error(`i18n.js icinde "${dil}" blogu yok`);
  let i = bas.index + bas[0].length;
  let derin = 1;
  let j = i;
  while (derin) {
    const c = src[j];
    if (c === '{') derin++;
    else if (c === '}') derin--;
    j++;
  }
  const govde = src.slice(i, j);
  const anahtar = new Set();
  for (const m of govde.matchAll(/^\s{4}['"]([^'"]+)['"]\s*:/gm)) anahtar.add(m[1]);
  return anahtar;
}

/* ---- bir oyunun kullandigi anahtarlar ---------------------------- */

function kumeAl(src, baslangic) {
  let i = baslangic;
  let derin = 1;
  let j = i;
  while (derin) {
    const c = src[j];
    if (c === '{') derin++;
    else if (c === '}') derin--;
    j++;
  }
  return src.slice(i, j);
}

function oyunAnahtarlari(klasor) {
  const dosyalar = readdirSync(klasor);
  const js = dosyalar.filter((f) => f.endsWith('.js'));
  for (const f of js) {
    const src = readFileSync(join(klasor, f), 'utf8');
    const kimlik = /const GAME_ID\s*=\s*['"]([^'"]+)/.exec(src);
    if (!kimlik) continue;

    const kullanilan = new Set();
    for (const m of src.matchAll(/\bt\(\s*'([A-Za-z0-9_.]+)'/g)) kullanilan.add(m[1]);

    const kayit = /registerTexts\(GAME_ID,\s*\{/.exec(src);
    if (kayit) {
      const govde = kumeAl(src, kayit.index + kayit[0].length);
      for (const m of govde.matchAll(/^\s{2}['"]?([A-Za-z0-9_.]+)['"]?\s*:/gm)) kullanilan.add(m[1]);
    }

    for (const h of dosyalar.filter((d) => d.endsWith('.html'))) {
      const html = readFileSync(join(klasor, h), 'utf8');
      for (const m of html.matchAll(/data-i18n(?:-title|-placeholder)?="([A-Za-z0-9_.]+)"/g)) {
        kullanilan.add(m[1]);
      }
    }
    return { gid: kimlik[1], kullanilan };
  }
  return null;
}

/* ---- denetim ----------------------------------------------------- */

const src = readFileSync(join(KOK, 'js/i18n.js'), 'utf8');
const sozluk = Object.fromEntries(DILLER.map((d) => [d, sozlukAnahtarlari(src, d)]));

console.log('DIL DENETCISI\n');
for (const d of DILLER) console.log(`  sozluk ${d}: ${sozluk[d].size} anahtar`);

/* Dort blok ayni anahtarlari tasimali. */
let hata = 0;
const temel = sozluk.en;
for (const d of DILLER.filter((x) => x !== 'en')) {
  const yok = [...temel].filter((k) => !sozluk[d].has(k));
  const fazla = [...sozluk[d]].filter((k) => !temel.has(k));
  if (yok.length || fazla.length) {
    hata++;
    console.log(`\n  ! ${d} blogu EN ile ayni degil`);
    if (yok.length) console.log(`      ${d} icinde yok: ${yok.slice(0, 10).join(', ')}${yok.length > 10 ? ` (+${yok.length - 10})` : ''}`);
    if (fazla.length) console.log(`      EN icinde yok: ${fazla.slice(0, 10).join(', ')}${fazla.length > 10 ? ` (+${fazla.length - 10})` : ''}`);
  }
}

/* Her oyunun her anahtari dort dilde de bulunmali. */
console.log('\n  oyunlar:');
const oyunKok = join(KOK, 'games');
let toplamEksik = 0;
for (const oyun of readdirSync(oyunKok).sort()) {
  const klasor = join(oyunKok, oyun);
  if (!existsSync(join(klasor, 'index.html'))) continue;
  const bilgi = oyunAnahtarlari(klasor);
  if (!bilgi) continue;

  const eksik = {};
  for (const d of DILLER) {
    eksik[d] = [...bilgi.kullanilan].filter(
      (k) => !sozluk[d].has(`${bilgi.gid}.${k}`) && !sozluk[d].has(k),
    );
  }
  const n = DILLER.reduce((a, d) => a + eksik[d].length, 0);
  toplamEksik += n;
  if (n === 0) {
    console.log(`    ${oyun.padEnd(14)} ${String(bilgi.kullanilan.size).padStart(3)} metin  tamam`);
  } else {
    hata++;
    console.log(`    ${oyun.padEnd(14)} ${String(bilgi.kullanilan.size).padStart(3)} metin  EKSIK`);
    for (const d of DILLER) {
      if (eksik[d].length) {
        console.log(`        ${d}: ${eksik[d].join(', ')}`);
      }
    }
  }
}

console.log('');
if (hata) {
  console.log(`BASARISIZ — ${toplamEksik} metin sozlukte yok.`);
  console.log('Bu metinler oyuncunun dili ne olursa olsun TURKCE basilir.');
  console.log('js/i18n.js icindeki dort bloga da ekle.');
  process.exit(1);
}
console.log('TAMAM — her oyunun her metni dort dilde de var.');
