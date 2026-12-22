// 地球儀の輪郭・首都の座標/時刻帯・国旗の配色を data/visual.json に書き出す。
// 使い方: cd tools && npm install && node gen-visual.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as topojson from 'topojson-client';
import { Resvg } from '@resvg/resvg-js';

const require = createRequire(import.meta.url);
const cities = require('all-the-cities');
const tzLookup = require('tz-lookup');
const topo = require('world-atlas/countries-110m.json');
const wc = require('world-countries');

const all = [];
for (const f of fs.readdirSync('../data').filter(f => /^a\d_/.test(f)))
  all.push(...JSON.parse(fs.readFileSync('../data/' + f, 'utf8')));
const codes = new Set(all.map(c => c.code));

// GeoNamesに無い、またはアプリの首都と異なる都市が登録されている国
const CAPITAL_FIX = {
  IL: [31.77, 35.21], PS: [31.90, 35.20], LK: [6.89, 79.92], BO: [-16.50, -68.15], GQ: [1.59, 10.82],
};
// tz-lookupの結果が現地の公式時刻と異なる国
const TZ_FIX = { IL: 'Asia/Jerusalem', PS: 'Asia/Hebron', TL: 'Asia/Dili', CY: 'Asia/Nicosia', VN: 'Asia/Ho_Chi_Minh' };

const capitals = {};
for (const c of all) {
  let ll = CAPITAL_FIX[c.code];
  if (!ll) {
    const hit = cities.find(x => x.country === c.code && x.featureCode === 'PPLC');
    if (!hit) throw new Error(`${c.code}: 首都の座標が無い`);
    ll = [hit.loc.coordinates[1], hit.loc.coordinates[0]];
  }
  capitals[c.code] = [+ll[0].toFixed(2), +ll[1].toFixed(2), TZ_FIX[c.code] || tzLookup(ll[0], ll[1])];
}

// 輪郭: 経度緯度を10倍した整数の差分列
const byNum = new Map(wc.filter(c => c.ccn3).map(c => [c.ccn3, c.cca2]));
const enc = ring => {
  const out = []; let px = 0, py = 0;
  for (const [lon, lat] of ring) {
    const x = Math.round(lon * 10), y = Math.round(lat * 10);
    if (out.length && x === px && y === py) continue;
    out.push(x - px, y - py); px = x; py = y;
  }
  return out;
};
const globe = {}, other = [];
for (const f of topojson.feature(topo, topo.objects.countries).features) {
  const a2 = byNum.get(String(f.id).padStart(3, '0')) || (f.properties.name === 'Kosovo' ? 'XK' : null);
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  const rings = polys.flat().map(enc).filter(r => r.length >= 6);
  if (a2 && codes.has(a2) && !globe[a2]) globe[a2] = rings; else other.push(...rings);
}

// 配色
const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const lum = c => { const [r, g, b] = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const chroma = c => Math.max(...c) - Math.min(...c);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const palette = {};
for (const code of codes) {
  const svg = fs.readFileSync(`node_modules/flag-icons/flags/4x3/${code.toLowerCase()}.svg`);
  const px = new Resvg(svg, { fitTo: { mode: 'width', value: 160 } }).render().pixels;
  const bins = new Map(); let n = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 200) continue;
    const k = `${px[i]},${px[i + 1]},${px[i + 2]}`; bins.set(k, (bins.get(k) || 0) + 1); n++;
  }
  const groups = [];
  for (const [k, v] of [...bins].sort((a, b) => b[1] - a[1])) {
    const c = k.split(',').map(Number), g = groups.find(g => dist(g.c, c) < 60);
    if (g) g.n += v; else groups.push({ c, n: v });
  }
  const main = groups.map(g => ({ c: g.c, s: g.n / n })).filter(g => g.s >= .025).sort((a, b) => b.s - a.s).slice(0, 4);
  const vivid = main.filter(g => chroma(g.c) > 60);
  // 文字に使える濃さまで暗くした代表色。黄色は茶色に沈むので後回し
  const pick = [...vivid].sort((a, b) => Math.sqrt(b.s) * (1.2 - lum(b.c)) - Math.sqrt(a.s) * (1.2 - lum(a.c)))[0];
  let ink = pick ? [...pick.c] : [22, 38, 92];
  while (1.05 / (lum(ink) + .05) < 5.6) ink = ink.map(v => v * .94);
  palette[code] = { c: main.map(g => [hex(g.c), +g.s.toFixed(2)]), ink: hex(ink) };
}

fs.writeFileSync('../data/visual.json', JSON.stringify({ globe, other, capitals, palette }));
console.log(`輪郭 ${Object.keys(globe).length}カ国 / 首都 ${Object.keys(capitals).length} / 配色 ${Object.keys(palette).length} / ${(fs.statSync('../data/visual.json').size / 1024).toFixed(0)}KB`);
const off = z => new Intl.DateTimeFormat('en', { timeZone: z, timeZoneName: 'longOffset' }).formatToParts(new Date()).find(p => p.type === 'timeZoneName').value.replace('GMT', '') || '+0';
const g = {}; for (const [k, v] of Object.entries(capitals)) (g[off(v[2])] ||= []).push(k);
console.log(Object.entries(g).sort((a, b) => parseFloat(a[0].replace(':', '.')) - parseFloat(b[0].replace(':', '.'))).map(([o, l]) => o + ' ' + l.join(',')).join('\n'));
