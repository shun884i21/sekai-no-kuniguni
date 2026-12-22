// 見出し用フォント（Dela Gothic One, SIL OFL 1.1）を、使う文字だけに絞って data/font.css に埋め込む。
// 国名・首都名や見出しの文字を変えたら、cd tools && npm install && node gen-font.mjs を実行する。
import fs from 'node:fs';
import subsetFont from 'subset-font';

const dir = 'node_modules/@fontsource/dela-gothic-one/';
const names = fs.readdirSync('../data').filter(f => /^a\d_/.test(f)).flatMap(f => JSON.parse(fs.readFileSync('../data/' + f, 'utf8'))).map(c => c.nameJa).join('');
const tpl = fs.readFileSync('../app.template.html', 'utf8');
const pick = [...tpl.matchAll(/<h[1-3][^>]*>([^<`$]+)/g), ...tpl.matchAll(/\[\d+,'([^']+)'\]/g)].map(m => m[1]).join('');
const extra = '日本の約倍分万億円とほぼ同じ%=≈., レベル基準国情報なし取得中豆知識次問題結果見正解金獲得全問かなり旗通いい調子ここらが旅始まり挑戦もう称号「」制覇アジア中東ヨーロッパアフリカ北南米オセ';
let ascii = ''; for (let i = 32; i < 127; i++) ascii += String.fromCharCode(i);
const want = new Set(names + pick + extra + ascii);

const css = [];
for (const [key, range] of Object.entries(JSON.parse(fs.readFileSync(dir + 'unicode.json', 'utf8')))) {
  const spans = range.split(',').map(r => r.replace('U+', '').split('-').map(h => parseInt(h, 16)));
  const hit = [...want].filter(ch => spans.some(([a, b = a]) => ch.codePointAt(0) >= a && ch.codePointAt(0) <= b));
  if (!hit.length) continue;
  hit.forEach(ch => want.delete(ch));
  const buf = await subsetFont(fs.readFileSync(`${dir}files/dela-gothic-one-${key.replace(/[[\]]/g, '')}-400-normal.woff2`), hit.join(''), { targetFormat: 'woff2' });
  css.push(`@font-face{font-family:"Dela Gothic One";src:url(data:font/woff2;base64,${buf.toString('base64')}) format("woff2");unicode-range:${hit.map(c => 'U+' + c.codePointAt(0).toString(16)).join(',')}}`);
}
fs.writeFileSync('../data/font.css', css.join('\n'));
console.log(`${css.length}分割 / ${(fs.statSync('../data/font.css').size / 1024).toFixed(0)}KB / フォントに無い文字: ${[...want].join('') || 'なし'}`);
