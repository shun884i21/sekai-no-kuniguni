// build.mjs — data/*.json を検証・結合し、app.template.html に注入して index.html を生成する
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA = p => path.join(DIR, 'data', p);

const PARTS = [
  ['a1_asia.json', 30],
  ['a2_mideast_oceania.json', 31],
  ['a3_europe_w.json', 24],
  ['a4_europe_e.json', 25],
  ['a5_africa_nw.json', 27],
  ['a6_africa_es.json', 27],
  ['a7_americas.json', 35],
];
const TOTAL = PARTS.reduce((s, [, n]) => s + n, 0); // 199
const REGIONS = new Set(['アジア', '中東', 'ヨーロッパ', 'アフリカ', '北中米', '南米', 'オセアニア']);
const REQUIRED_STR = ['code', 'nameJa', 'officialJa', 'nameEn', 'kana', 'region', 'capital', 'languages', 'history', 'trivia'];

const errors = [];
const warns = [];
const countries = [];

for (const [file, expected] of PARTS) {
  const p = DATA(file);
  if (!fs.existsSync(p)) { errors.push(`${file}: ファイルが存在しない`); continue; }
  let arr;
  try {
    arr = JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    errors.push(`${file}: JSONパース失敗 — ${e.message}`);
    continue;
  }
  if (!Array.isArray(arr)) { errors.push(`${file}: 配列でない`); continue; }
  if (arr.length !== expected) errors.push(`${file}: 件数 ${arr.length}（期待 ${expected}）`);
  for (const c of arr) {
    const id = c && c.code ? `${file}/${c.code}` : `${file}/?`;
    if (!c || typeof c !== 'object') { errors.push(`${id}: オブジェクトでない`); continue; }
    for (const k of REQUIRED_STR) {
      if (typeof c[k] !== 'string' || !c[k].trim()) errors.push(`${id}: ${k} が空`);
    }
    if (c.code && !/^[A-Z]{2}$/.test(c.code)) errors.push(`${id}: code形式不正`);
    if (!Number.isFinite(c.population) || c.population <= 0) errors.push(`${id}: population不正`);
    if (!Number.isFinite(c.area) || c.area <= 0) errors.push(`${id}: area不正`);
    if (c.region && !REGIONS.has(c.region)) errors.push(`${id}: region「${c.region}」が定義外`);
    if (!c.currency || !/^[A-Z]{3}$/.test(c.currency.code || '') || !(c.currency.nameJa || '').trim())
      errors.push(`${id}: currency不正`);
    if (!Array.isArray(c.landmarks) || c.landmarks.length < 1 ||
        c.landmarks.some(l => !l || !(l.name || '').trim() || !(l.desc || '').trim()))
      errors.push(`${id}: landmarks不正`);
    if (c.kana && !/^[ぁ-ゖー・\s]+$/.test(c.kana)) warns.push(`${id}: kanaにひらがな以外「${c.kana}」`);
    countries.push(c);
  }
}

// 重複コード検査
const seen = new Map();
for (const c of countries) {
  if (!c.code) continue;
  if (seen.has(c.code)) errors.push(`code重複: ${c.code}`);
  seen.set(c.code, true);
}
if (countries.length !== TOTAL) errors.push(`合計 ${countries.length} カ国（期待 ${TOTAL}）`);

// レート読込
let snapshot = null;
try {
  const r = JSON.parse(fs.readFileSync(DATA('rates.json'), 'utf8'));
  if (!r.rates || r.result !== 'success') throw new Error('rates.json 形式不正');
  snapshot = { updated: r.time_last_update_utc, rates: r.rates };
  const missing = [...new Set(countries.map(c => c.currency?.code).filter(Boolean))]
    .filter(code => !(code in r.rates));
  if (missing.length) warns.push(`レートAPIに無い通貨（アプリ上は「レート情報なし」表示）: ${missing.join(', ')}`);
} catch (e) {
  errors.push(`rates.json: ${e.message}`);
}

// 挨拶フレーズデータの結合
try {
  const phr = JSON.parse(fs.readFileSync(DATA('phrases.json'), 'utf8'));
  if (!Array.isArray(phr)) throw new Error('配列でない');
  if (phr.length !== new Set(phr.map(p => p.code)).size) errors.push('phrases.json: code重複');
  const pmap = new Map(phr.map(p => [p.code, p]));
  const PH_FIELDS = ['lang', 'bcp47', 'hello', 'helloKana', 'thanks', 'thanksKana'];
  for (const c of countries) {
    const p = pmap.get(c.code);
    if (!p) { errors.push(`phrases.json: ${c.code} が無い`); continue; }
    for (const k of PH_FIELDS) {
      if (typeof p[k] !== 'string' || !p[k].trim()) errors.push(`phrases.json: ${c.code} の ${k} が空`);
    }
    c.phrases = { lang: p.lang, bcp47: p.bcp47, hello: p.hello, helloKana: p.helloKana, thanks: p.thanks, thanksKana: p.thanksKana };
  }
  const knownP = new Set(countries.map(c => c.code));
  for (const p of phr) if (!knownP.has(p.code)) warns.push(`phrases.json: 余分なcode ${p.code}`);
} catch (e) {
  errors.push(`phrases.json: ${e.message}`);
}

// 友好度データの結合
try {
  const fr = JSON.parse(fs.readFileSync(DATA('friendship.json'), 'utf8'));
  if (!Array.isArray(fr)) throw new Error('配列でない');
  if (fr.length !== new Set(fr.map(f => f.code)).size) errors.push('friendship.json: code重複');
  const map = new Map(fr.map(f => [f.code, f]));
  for (const c of countries) {
    const f = map.get(c.code);
    if (!f) { errors.push(`friendship.json: ${c.code} が無い`); continue; }
    if (c.code === 'JP') {
      if (f.level !== null) errors.push('friendship.json: JPのlevelはnullであるべき');
    } else if (!Number.isInteger(f.level) || f.level < 1 || f.level > 10) {
      errors.push(`friendship.json: ${c.code} のlevel不正（${f.level}）`);
    }
    if (typeof f.note !== 'string' || !f.note.trim()) errors.push(`friendship.json: ${c.code} のnote空`);
    c.friendship = { level: f.level, note: f.note };
  }
  const known = new Set(countries.map(c => c.code));
  for (const f of fr) if (!known.has(f.code)) warns.push(`friendship.json: 余分なcode ${f.code}`);
} catch (e) {
  errors.push(`friendship.json: ${e.message}`);
}

// 地図データの読込・全国カバー検証
let worldmap = null;
try {
  worldmap = JSON.parse(fs.readFileSync(DATA('worldmap.json'), 'utf8'));
  const covered = new Set([...Object.keys(worldmap.countries), ...Object.keys(worldmap.markers)]);
  for (const c of countries) if (!covered.has(c.code)) errors.push(`worldmap.json: ${c.code} が地図に無い`);
} catch (e) {
  errors.push(`worldmap.json: ${e.message}`);
}

// 地球儀・首都・配色（tools/gen-visual.mjs で生成）と見出しフォント（tools/gen-font.mjs で生成）
let visual = null, font = '';
try {
  visual = JSON.parse(fs.readFileSync(DATA('visual.json'), 'utf8'));
  for (const c of countries) {
    if (!visual.capitals[c.code]) errors.push(`visual.json: ${c.code} の首都座標が無い`);
    if (!visual.palette[c.code]) errors.push(`visual.json: ${c.code} の配色が無い`);
  }
  font = fs.readFileSync(DATA('font.css'), 'utf8');
} catch (e) {
  errors.push(`visual.json / font.css: ${e.message}`);
}

if (errors.length) {
  console.log('=== エラー ===');
  errors.forEach(e => console.log(' - ' + e));
  warns.forEach(w => console.log(' [warn] ' + w));
  process.exit(1);
}

// 注入（$記号による置換破壊を防ぐため関数形式で）
const tpl = fs.readFileSync(path.join(DIR, 'app.template.html'), 'utf8');
const out = tpl
  .replace('__DATA__', () => JSON.stringify(countries))
  .replace('__RATES__', () => JSON.stringify(snapshot))
  .replace('__MAP__', () => JSON.stringify(worldmap))
  .replace('__VISUAL__', () => JSON.stringify(visual))
  .replace('/*__FONT__*/', () => font);
fs.writeFileSync(path.join(DIR, 'index.html'), out, 'utf8');

const byRegion = {};
for (const c of countries) byRegion[c.region] = (byRegion[c.region] || 0) + 1;
console.log('=== ビルド成功 ===');
console.log(`合計: ${countries.length}カ国`);
console.log('地域別: ' + Object.entries(byRegion).map(([k, v]) => `${k}${v}`).join(' / '));
warns.forEach(w => console.log(' [warn] ' + w));
console.log(`index.html: ${(fs.statSync(path.join(DIR, 'index.html')).size / 1024).toFixed(0)} KB`);
