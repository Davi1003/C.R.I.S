// C.R.I.S.: guarda o site no aparelho para abrir sem internet ou com internet ruim.
// Só guarda os arquivos do site, a biblioteca e as fontes. Dados do Supabase nunca passam por este cache.
const CACHE = 'cris-1';
const ARQUIVOS = [
  './',
  'config.js',
  'dados.js',
  'fichas.js',
  'ataques.js',
  'manifest.json',
  'icone-192.png',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js',
];
const EXTERNOS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  // allSettled: um arquivo que falte não impede de guardar os outros
  e.waitUntil(
    caches.open(CACHE).then((c) =>
      Promise.allSettled(
        ARQUIVOS.map(async (u) => {
          const fora = u.startsWith('http'),
            r = await fetch(u, fora ? { mode: 'no-cors' } : { cache: 'no-cache' });
          if (fora || r.ok) await c.put(u, r);
        }),
      ),
    ),
  );
});

self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('cris-') && k != CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url),
    meu = u.origin == location.origin;
  if (e.request.method != 'GET' || !(meu || EXTERNOS.includes(u.hostname))) return;
  e.respondWith(meu ? redePrimeiro(e) : cachePrimeiro(e));
});

const guarda = async (req, r) => {
  if (r.ok || r.type == 'opaque') await (await caches.open(CACHE)).put(req, r.clone());
  return r;
};

// Arquivos do site: versão nova quando a rede responde em 4 s; senão, a guardada
async function redePrimeiro(e) {
  const chave = e.request.mode == 'navigate' ? './' : e.request,
    rede = fetch(e.request).then((r) => guarda(chave, r)),
    velho = await caches.match(chave, { ignoreSearch: true });
  e.waitUntil(rede.catch(() => {}));
  if (!velho) return rede;
  return Promise.race([rede, new Promise((ok) => setTimeout(() => ok(velho), 4000))]).catch(() => velho);
}

// Biblioteca e fontes têm versão no endereço: não mudam
async function cachePrimeiro(e) {
  return (await caches.match(e.request)) || guarda(e.request, await fetch(e.request));
}
