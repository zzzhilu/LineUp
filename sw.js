/* LineUp application shell — local-first, atomic version updates. */
const BUILD_VERSION = '2026.07.23.14';
const CACHE_PREFIX = 'lineup-shell-';
const CACHE_NAME = `${CACHE_PREFIX}${BUILD_VERSION}`;
const META_CACHE_NAME = 'lineup-shell-meta';
const VERSIONED_ASSET = `?v=${BUILD_VERSION}`;
const APP_SHELL_PATHS = [
  './index.html',
  `./style.css${VERSIONED_ASSET}`,
  `./app.js${VERSIONED_ASSET}`,
  `./sketch.js${VERSIONED_ASSET}`,
  `./favicon.png${VERSIONED_ASSET}`,
  `./icon-192.png${VERSIONED_ASSET}`,
  `./icon-512.png${VERSIONED_ASSET}`,
  `./apple-touch-icon.png${VERSIONED_ASSET}`,
  `./manifest.webmanifest${VERSIONED_ASSET}`,
  `./vendor/p5.min.js${VERSIONED_ASSET}`,
];
const SCOPE_URL = new URL(self.registration.scope);
const INDEX_URL = new URL('./index.html', SCOPE_URL).href;
const READY_URL = new URL(`./__lineup-shell-ready__${VERSIONED_ASSET}`, SCOPE_URL).href;
const ACTIVE_VERSION_URL = new URL('./__lineup-active-version__', SCOPE_URL).href;
const APP_SHELL_URLS = APP_SHELL_PATHS.map((path) => new URL(path, SCOPE_URL).href);
const APP_SHELL_KEYS = new Set(APP_SHELL_URLS);

async function notifyClients(message) {
  const clients = await self.clients.matchAll({ includeUncontrolled: true });
  clients.forEach((client) => client.postMessage(message));
}

async function verifyShell(cache = null) {
  const shellCache = cache || await caches.open(CACHE_NAME);
  const matches = await Promise.all(
    APP_SHELL_URLS.map((url) => shellCache.match(url))
  );
  const missing = APP_SHELL_URLS.filter((_, index) => !matches[index]);
  if (missing.length) {
    throw new Error(`Incomplete app shell: ${missing.join(', ')}`);
  }

  const indexMarkup = await matches[APP_SHELL_URLS.indexOf(INDEX_URL)].text();
  const versionMatch = indexMarkup.match(
    /<meta[^>]+name=["']lineup-version["'][^>]+content=["']([^"']+)["']/i
  );
  if (versionMatch?.[1] !== BUILD_VERSION) {
    throw new Error(
      `App shell version mismatch: expected ${BUILD_VERSION}, received ${versionMatch?.[1] || 'none'}`
    );
  }
}

async function hasReadyMarker(cache) {
  const marker = await cache.match(READY_URL);
  return Boolean(marker && await marker.text() === BUILD_VERSION);
}

async function readActiveBuildVersion() {
  const metaCache = await caches.open(META_CACHE_NAME);
  const marker = await metaCache.match(ACTIVE_VERSION_URL);
  return marker ? marker.text() : null;
}

async function writeActiveBuildVersion() {
  const metaCache = await caches.open(META_CACHE_NAME);
  await metaCache.put(ACTIVE_VERSION_URL, new Response(BUILD_VERSION, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  }));
}

function hasExpectedContentType(url, response) {
  const pathname = new URL(url).pathname.toLowerCase();
  const contentType = response.headers.get('content-type')?.toLowerCase() || '';
  if (pathname.endsWith('.html')) return contentType.includes('text/html');
  if (pathname.endsWith('.css')) return contentType.includes('text/css');
  if (pathname.endsWith('.js')) return contentType.includes('javascript');
  if (pathname.endsWith('.webmanifest')) {
    return contentType.includes('application/manifest+json')
      || contentType.includes('application/json');
  }
  if (pathname.endsWith('.png')) return contentType.includes('image/png');
  return true;
}

async function installShell() {
  const existingCacheNames = await caches.keys();
  if (existingCacheNames.includes(CACHE_NAME)) {
    const otherShellCaches = existingCacheNames.filter(
      (name) => name.startsWith(CACHE_PREFIX)
        && name !== CACHE_NAME
        && name !== META_CACHE_NAME
    );
    const activeBuildVersion = self.registration.active
      ? await readActiveBuildVersion()
      : null;
    if (
      self.registration.active
      && (
        activeBuildVersion === BUILD_VERSION
        || (!activeBuildVersion && otherShellCaches.length === 0)
      )
    ) {
      throw new Error(`BUILD_VERSION must be incremented beyond ${BUILD_VERSION}`);
    }

    const existingCache = await caches.open(CACHE_NAME);
    try {
      if (await hasReadyMarker(existingCache)) {
        await verifyShell(existingCache);
        await notifyClients({ type: 'SHELL_INSTALLED', version: BUILD_VERSION });
        return;
      }
    } catch {
      // An invalid target cache is handled below without touching an active shell.
    }

    await caches.delete(CACHE_NAME);
  }
  const cache = await caches.open(CACHE_NAME);
  let completed = 0;

  try {
    await Promise.all(APP_SHELL_URLS.map(async (url) => {
      const response = await fetch(url, {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      if (!response.ok || response.redirected || !hasExpectedContentType(url, response)) {
        throw new Error(`Invalid app shell response for ${url}`);
      }
      await cache.put(url, response);
      completed += 1;
      await notifyClients({
        type: 'OFFLINE_PROGRESS',
        version: BUILD_VERSION,
        completed,
        total: APP_SHELL_URLS.length,
      });
    }));
    await verifyShell(cache);
    await cache.put(READY_URL, new Response(BUILD_VERSION, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    }));
    await notifyClients({ type: 'SHELL_INSTALLED', version: BUILD_VERSION });
  } catch (error) {
    await caches.delete(CACHE_NAME);
    throw error;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(installShell());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await writeActiveBuildVersion();
    await self.clients.claim();
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(
          (key) => key.startsWith(CACHE_PREFIX)
            && key !== CACHE_NAME
            && key !== META_CACHE_NAME
        )
        .map((key) => caches.delete(key))
    );
    await notifyClients({ type: 'SHELL_ACTIVATED', version: BUILD_VERSION });
  })());
});

function isAppNavigation(request, requestURL) {
  if (request.mode !== 'navigate') return false;
  return requestURL.pathname === SCOPE_URL.pathname
    || requestURL.pathname === new URL(INDEX_URL).pathname;
}

function unavailableShellResponse() {
  return new Response('LineUp app shell is incomplete. Reconnect and retry the update.', {
    status: 503,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function serveShell(cacheKey) {
  const cache = await caches.open(CACHE_NAME);
  return (await cache.match(cacheKey)) || unavailableShellResponse();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const requestURL = new URL(request.url);
  if (!['http:', 'https:'].includes(requestURL.protocol)) return;
  if (requestURL.origin !== self.location.origin) return;

  if (requestURL.searchParams.has('lineup-update-check')) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
    return;
  }

  if (
    request.headers.has('range')
    || request.destination === 'video'
    || request.destination === 'audio'
  ) {
    return;
  }

  if (isAppNavigation(request, requestURL)) {
    event.respondWith(serveShell(INDEX_URL));
    return;
  }

  if (APP_SHELL_KEYS.has(request.url)) {
    event.respondWith(serveShell(request.url));
  }
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    event.waitUntil(self.skipWaiting());
    return;
  }

  // CACHE_FULL is kept as a compatibility alias for already-open clients.
  // It intentionally verifies the immutable shell and never writes into it.
  if (['VERIFY_SHELL', 'CACHE_FULL'].includes(event.data?.type)) {
    event.waitUntil((async () => {
      try {
        const cache = await caches.open(CACHE_NAME);
        await verifyShell(cache);
        if (!await hasReadyMarker(cache)) {
          throw new Error(`App shell ${BUILD_VERSION} is not ready`);
        }
        event.source?.postMessage({
          type: 'OFFLINE_READY',
          version: BUILD_VERSION,
        });
      } catch (error) {
        event.source?.postMessage({
          type: 'OFFLINE_ERROR',
          version: BUILD_VERSION,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    })());
  }
});
