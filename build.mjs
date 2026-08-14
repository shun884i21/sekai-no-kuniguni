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
  .replace('__RATES__', () => JSON.stringify(snapshot));
fs.writeFileSync(path.join(DIR, 'index.html'), out, 'utf8');

const byRegion = {};
for (const c of countries) byRegion[c.region] = (byRegion[c.region] || 0) + 1;
console.log('=== ビルド成功 ===');
console.log(`合計: ${countries.length}カ国`);
console.log('地域別: ' + Object.entries(byRegion).map(([k, v]) => `${k}${v}`).join(' / '));
warns.forEach(w => console.log(' [warn] ' + w));
console.log(`index.html: ${(fs.statSync(path.join(DIR, 'index.html')).size / 1024).toFixed(0)} KB`);
