// ホーム画面用のアイコンを icons/ に書き出す（data/visual.json の輪郭を使う）。
// 使い方: cd tools && npm install && node gen-icons.mjs
import fs from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const { globe, other } = JSON.parse(fs.readFileSync('../data/visual.json', 'utf8'));
const RAD = Math.PI / 180, LON = 128 * RAD, LAT = 18 * RAD, R = 178, C = 256;
const proj = (lo, la) => {
  const l = lo * RAD - LON, p = la * RAD, h = Math.cos(p) * Math.cos(l);
  return [Math.cos(p) * Math.sin(l), Math.sin(p) * Math.cos(LAT) - h * Math.sin(LAT), Math.sin(p) * Math.sin(LAT) + h * Math.cos(LAT)];
};
const pathOf = ring => {
  let x = 0, y = 0, any = false; const pts = [];
  for (let i = 0; i < ring.length; i += 2) {
    x += ring[i]; y += ring[i + 1];
    let [a, b, z] = proj(x / 10, y / 10);
    if (z > 0) any = true; else { const q = Math.hypot(a, b) || 1; a /= q; b /= q; }
    pts.push(`${(C + a * R).toFixed(1)} ${(C - b * R).toFixed(1)}`);
  }
  return any ? `M${pts.join('L')}Z` : '';
};
const land = Object.entries(globe).filter(([k]) => k !== 'JP').flatMap(([, r]) => r).concat(other).map(pathOf).join('');
const japan = globe.JP.map(pathOf).join('');

const svg = radius => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<defs>
<linearGradient id="n" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d1446"/><stop offset=".6" stop-color="#2438b8"/><stop offset="1" stop-color="#ff7a4f"/></linearGradient>
<radialGradient id="s" cx=".33" cy=".3" r=".8"><stop offset="0" stop-color="#5aa8ff"/><stop offset="1" stop-color="#1440b8"/></radialGradient>
</defs>
<rect width="512" height="512" rx="${radius}" fill="url(#n)"/>
<circle cx="256" cy="256" r="${R + 9}" fill="#fff" opacity=".22"/>
<circle cx="256" cy="256" r="${R}" fill="url(#s)"/>
<path d="${land}" fill="#fdf0cf" stroke="#fdf0cf" stroke-width="1.5" stroke-linejoin="round"/>
<path d="${japan}" fill="#ff4f2e" stroke="#ff4f2e" stroke-width="5" stroke-linejoin="round"/>
<path d="M286 210Q352 236 372 322" fill="none" stroke="#fff" stroke-width="8" stroke-dasharray="15 13" stroke-linecap="round"/>
<g transform="translate(374 336) rotate(84) scale(4)"><path d="M13 0L9-2L3-2L-4-11L-7-11L-3-2L-9-2L-12-6L-14-6L-12 0L-14 6L-12 6L-9 2L-3 2L-7 11L-4 11L3 2L9 2Z" fill="#ffc93c" stroke="#0d1446" stroke-width="1.3" stroke-linejoin="round"/></g>
</svg>`;
// maskable と apple-touch-icon は端末側が角を丸めるので四角のまま渡す
for (const [name, size, radius] of [['icon-192', 192, 112], ['icon-512', 512, 112], ['maskable-512', 512, 0], ['apple-touch-icon', 180, 0]]) {
  const png = new Resvg(svg(radius), { fitTo: { mode: 'width', value: size } }).render().asPng();
  fs.writeFileSync(`../icons/${name}.png`, png);
  console.log(`${name}.png ${(png.length / 1024).toFixed(0)}KB`);
}
