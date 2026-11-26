/* FIS KASASI DENETCISI - js/fis.js'in para akisini sahte bir sunucuyla sinar.

   Asil kaygi: $MH sunucudan dusuyor ve baglanti tam o anda kopabilir.
   Burada sunucu islemi yapip cevabi "kaybediyor"; denetci fisin
   eklenmedigini, oyun yeniden acilinca AYNI kimlikle tamamlandigini ve
   $MH'nin IKINCI KEZ kesilmedigini kontrol ediyor.

   Calistir: node test-fis.mjs */
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'fis-test-'));
const kaynak = readFileSync(new URL('./js/fis.js', import.meta.url), 'utf8')
  .replace(/'\.\/(store|i18n|tg)\.js\?v\d+'/g, "'./$1.js'");
writeFileSync(join(dir, 'fis.js'), kaynak);
writeFileSync(join(dir, 'store.js'), `const depo = new Map();
export const kvOku = async (k) => (depo.has(k) ? depo.get(k) : null);
export const kvYaz = (k, v) => { depo.set(k, String(v)); };
export let mh = 5000; export const islenen = new Set(); export let mod = 'normal';
export const modAyarla = (m) => { mod = m; };
export async function spendPoints(n, opId) {
  // sunucu: opId'yi idempotent isler
  let sonuc;
  if (islenen.has(opId)) sonuc = { ok: true, total: mh };
  else if (mh < n) sonuc = { ok: false, total: mh };
  else { mh -= n; islenen.add(opId); sonuc = { ok: true, total: mh }; }
  if (mod === 'kopuk') return { ok: false, ag: true, total: mh };   // sunucu isledi ama cevap gelmedi
  return sonuc;
}
export const getPoints = async () => mh;
let i = 0; export const yeniKimlik = () => \`op-\${++i}\`;
export const depoOku = (k) => depo.get(k);
`);
writeFileSync(join(dir, 'i18n.js'), "export const t=(k)=>k; export const locale=()=>'tr'; export const mhHtml=(s)=>s;");
writeFileSync(join(dir, 'tg.js'), 'export const haptic={tap(){},success(){},error(){}};');

const st = await import(pathToFileURL(join(dir, 'store.js')).href);
const f = await import(pathToFileURL(join(dir, 'fis.js')).href);
let ok = 0, kotu = 0; const t = (a, s, e='') => { if (s) { ok++; console.log('OK  ', a); } else { kotu++; console.log('FAIL', a, e); } };
await f.fisHazirla();
t('ilk acilis 1000 fis', f.fisOku() === 1000);
// 1) baglanti kopuk: sunucu kesti ama cevap gelmedi
st.modAyarla('kopuk');
let r = await f.fisSatinAl(500);
t('kopuk baglantida fis eklenmez, kayit bekler', !r.ok && r.ag && f.fisOku() === 1000 && st.depoOku('mh_fis_bekleyen'), JSON.stringify(r));
t('sunucu bir kez kesti', st.mh === 4500, st.mh);
// 2) baglanti geri geldi: oyun yeniden acildi
st.modAyarla('normal');
await f.fisHazirla(); await new Promise((x) => setTimeout(x, 10));
t('yeniden acilista ayni kimlikle tamamlandi: +500 fis', f.fisOku() === 1500, f.fisOku());
t('ikinci kez KESILMEDI', st.mh === 4500, st.mh);
t('bekleyen temizlendi', !st.depoOku('mh_fis_bekleyen'));
// 3) yetmeyen $MH
r = await f.fisSatinAl(10000);
t('yetmeyen $MH: reddedildi, fis/MH degismedi', !r.ok && r.yetersiz && f.fisOku() === 1500 && st.mh === 4500, JSON.stringify(r));
t('reddedilen satin alma bekleyen birakmadi', !st.depoOku('mh_fis_bekleyen'));
// 4) kopukken ikinci satin alma once yarim kalani dener
st.modAyarla('kopuk'); await f.fisSatinAl(500);
st.modAyarla('normal'); r = await f.fisSatinAl(2000);
t('yarim kalan once tamamlandi, sonra yenisi: +2500', f.fisOku() === 4000 && st.mh === 2000, `${f.fisOku()} ${st.mh}`);
// 5) bahis
t('bahis kasadan duser', f.bahisAl(100) && f.fisOku() === 3900);
t('yetmeyen bahis reddedilir', !f.bahisAl(999999) && f.fisOku() === 3900);
// 6) bedava
t('bedava ilk gun alinir', await f.bedavaAl() && f.fisOku() === 4900);
t('ayni gun ikinci kez alinmaz', !(await f.bedavaAl()) && f.fisOku() === 4900);
console.log(`\n${ok} basarili, ${kotu} basarisiz`);
process.exit(kotu ? 1 : 0);
