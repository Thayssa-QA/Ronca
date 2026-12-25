const cacheApp = 'ronca-app-' + __VERSAO__;
const arquivos = __ARQUIVOS__;

self.addEventListener('install', (evento) => {
  evento.waitUntil(caches.open(cacheApp).then((cache) =>
    cache.addAll(arquivos.map((url) => new Request(url, { cache: 'reload' })))));
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(caches.keys().then((chaves) => Promise.all(chaves
    .filter((chave) => chave.startsWith('ronca-app-') && chave !== cacheApp)
    .map((chave) => caches.delete(chave)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (evento) => {
  const { request } = evento;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')) {
    evento.respondWith(fetch(request).then((resposta) => {
      if (resposta.status >= 500) throw new Error('Aplicativo indisponível.');
      return resposta;
    }).catch(async () => (await caches.open(cacheApp)).match('/index.html')));
  } else if (arquivos.includes(url.pathname)) {
    evento.respondWith(caches.open(cacheApp).then(async (cache) => await cache.match(request) || fetch(request)));
  }
});
