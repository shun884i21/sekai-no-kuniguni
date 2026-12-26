// 電波がないときも開けるようにする。つながっていれば常に新しい版を優先する。
const SHELL = 'kuniguni-shell-v1', FLAGS = 'kuniguni-flags-v1';
const FILES = ['./', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
const flag320 = code => `https://flagcdn.com/w320/${code}.png`;

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))));
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  for(const k of await caches.keys()) if(k.startsWith('kuniguni-') && k !== SHELL && k !== FLAGS) await caches.delete(k);
  await self.clients.claim();
})()));

// 本体: ネット優先。4秒待っても来なければ保存済みを出し、裏で更新する
function page(e){
  const net = fetch(e.request.url, {cache: 'no-cache'}).then(async r => {
    if(r.ok) await (await caches.open(SHELL)).put('./', r.clone());
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  const saved = () => caches.match('./', {cacheName: SHELL});
  return Promise.race([net, new Promise((_, no) => setTimeout(no, 4000))]).then(r => r.ok ? r : saved().then(s => s || r), async () => await saved() || net);
}
// 国旗: 保存済み優先。取れないときは保存済みの別サイズで代用する
async function flag(req){
  const box = await caches.open(FLAGS), hit = await box.match(req.url);
  if(hit) return hit;
  try{
    const r = await fetch(req.url, {mode: 'cors', credentials: 'omit'});
    if(r.ok) await box.put(req.url, r.clone()).catch(() => {});
    return r;
  }catch(err){
    return await box.match(flag320(req.url.split('/').pop().replace('.png', ''))) || Response.error();
  }
}
self.addEventListener('fetch', e => {
  if(e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if(e.request.mode === 'navigate'){ if(/\/(index\.html)?$/.test(u.pathname)) e.respondWith(page(e)); }
  else if(u.hostname === 'flagcdn.com') e.respondWith(flag(e.request));
  else if(u.origin === location.origin && FILES.some(f => f !== './' && u.pathname.endsWith('/' + f))) e.respondWith(caches.match(e.request, {cacheName: SHELL}).then(r => r || fetch(e.request)));
});
// アプリとして開いたときに、全部の国旗を少しずつ保存しておく
self.addEventListener('message', e => {
  if(!e.data || !e.data.flags) return;
  e.waitUntil((async () => {
    const box = await caches.open(FLAGS), have = new Set((await box.keys()).map(r => r.url));
    const todo = e.data.flags.map(flag320).filter(u => !have.has(u));
    await Promise.all(Array.from({length: 6}, async () => {
      for(let u; u = todo.shift();) try{ const r = await fetch(u, {mode: 'cors', credentials: 'omit'}); if(r.ok) await box.put(u, r); }catch(err){}
    }));
  })());
});
