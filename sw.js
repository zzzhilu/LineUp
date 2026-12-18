/* LineUp application shell — local-first, atomic version updates. */
const BUILD_VERSION = '2026.12.18.8';
const SCOPE_URL = new URL(self.registration.scope);
// Cache Storage is shared by every service-worker scope on the origin. Keep the
// complete path encoded, and length-prefix it so one scope can never be the
// cleanup prefix of another scope.
const SCOPE_KEY = encodeURIComponent(SCOPE_URL.pathname);
const CACHE_PREFIX = `lineup-shell-${SCOPE_KEY.length}-${SCOPE_KEY}-`;
const CACHE_NAME = `${CACHE_PREFIX}${BUILD_VERSION}`;
const STAGING_CACHE_NAME = `${CACHE_NAME}-staging`;
const META_CACHE_NAME = `${CACHE_PREFIX}meta`;
// Read older scoped names only for migration. Never clean these prefixes:
// punctuation folding made different paths capable of sharing the same cache.
const V17_CACHE_PREFIX = `lineup-shell-${SCOPE_KEY}-`;
const V17_META_CACHE_NAME = `${V17_CACHE_PREFIX}meta`;
const PREVIOUS_SCOPE_KEY = SCOPE_URL.pathname
  .replace(/[^a-z0-9]+/gi, '-')
  .replace(/^-|-$/g, '') || 'root';
const PREVIOUS_CACHE_PREFIX = `lineup-shell-${PREVIOUS_SCOPE_KEY}-`;
const PREVIOUS_META_CACHE_NAME = `${PREVIOUS_CACHE_PREFIX}meta`;
const LEGACY_CACHE_PREFIX = 'lineup-shell-';
const LEGACY_META_CACHE_NAME = 'lineup-shell-meta';
const VERSIONED_ASSET = `?v=${BUILD_VERSION}`;
const APP_SHELL_PATHS = [
  `./${VERSIONED_ASSET}`,
  `./style.css${VERSIONED_ASSET}`,
  `./media-index.js${VERSIONED_ASSET}`,
  `./finder.js${VERSIONED_ASSET}`,
  `./app.js${VERSIONED_ASSET}`,
  `./sketch.js${VERSIONED_ASSET}`,
  `./favicon.png${VERSIONED_ASSET}`,
  `./icon-192.png${VERSIONED_ASSET}`,
  `./icon-512.png${VERSIONED_ASSET}`,
  `./apple-touch-icon.png${VERSIONED_ASSET}`,
  `./manifest.webmanifest${VERSIONED_ASSET}`,
];
const INDEX_URL = new URL(`./${VERSIONED_ASSET}`, SCOPE_URL).href;
const READY_URL = new URL(`./__lineup-shell-ready__${VERSIONED_ASSET}`, SCOPE_URL).href;
const ACTIVE_VERSION_URL = new URL('./__lineup-active-version__', SCOPE_URL).href;
const APP_SHELL_URLS = APP_SHELL_PATHS.map((path) => new URL(path, SCOPE_URL).href);
const APP_SHELL_KEYS = new Set(APP_SHELL_URLS);

async function openExistingCache(name) {
  const cacheNames = await caches.keys();
  if (!cacheNames.includes(name)) {
    throw new Error(`Missing cache ${name}`);
  }
  return caches.open(name);
}

async function notifyClients(message) {
  try {
    const clients = await self.clients.matchAll({ includeUncontrolled: true });
    clients.forEach((client) => {
      try {
        client.postMessage(message);
      } catch {
        // A client may disappear between matchAll() and postMessage().
      }
    });
  } catch {
    // Lifecycle correctness never depends on a progress notification.
  }
}

async function verifyShell(cache = null) {
  const shellCache = cache || await openExistingCache(CACHE_NAME);
  const matches = await Promise.all(
    APP_SHELL_URLS.map((url) => shellCache.match(url))
  );
  const missing = APP_SHELL_URLS.filter((_, index) => !matches[index]);
  if (missing.length) {
    throw new Error(`Incomplete app shell: ${missing.join(', ')}`);
  }

  await Promise.all(
    matches.map((response, index) => validateShellResponse(
      APP_SHELL_URLS[index],
      response
    ))
  );
}

async function hasReadyMarker(cache) {
  const marker = await cache.match(READY_URL);
  return Boolean(marker && await marker.text() === BUILD_VERSION);
}

async function verifyReadyShell(cache = null) {
  const shellCache = cache || await openExistingCache(CACHE_NAME);
  await verifyShell(shellCache);
  if (!await hasReadyMarker(shellCache)) {
    throw new Error(`App shell ${BUILD_VERSION} is not ready`);
  }
}

async function readActiveBuildVersion() {
  const cacheNames = await caches.keys();
  for (const cacheName of [
    META_CACHE_NAME,
    V17_META_CACHE_NAME,
    PREVIOUS_META_CACHE_NAME,
    LEGACY_META_CACHE_NAME,
  ]) {
    if (!cacheNames.includes(cacheName)) continue;
    const metaCache = await caches.open(cacheName);
    const marker = await metaCache.match(ACTIVE_VERSION_URL);
    if (marker) return marker.text();
  }
  return null;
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
  if (url === INDEX_URL) return contentType.includes('text/html');
  if (pathname.endsWith('.html')) return contentType.includes('text/html');
  if (pathname.endsWith('.css')) return contentType.includes('text/css');
  if (pathname.endsWith('.js')) return contentType.includes('javascript');
  if (pathname.endsWith('.webmanifest')) {
    return contentType.includes('application/manifest+json')
      || contentType.includes('application/json')
      // Some static hosts use a generic type. The manifest is still parsed
      // and checked for the expected version and icons below.
      || contentType.split(';', 1)[0].trim() === 'application/octet-stream';
  }
  if (pathname.endsWith('.png')) return contentType.includes('image/png');
  return true;
}

async function validateShellResponse(url, response) {
  if (!response?.ok || response.redirected || !hasExpectedContentType(url, response)) {
    throw new Error(`Invalid app shell response for ${url}`);
  }

  const pathname = new URL(url).pathname.toLowerCase();
  if (url === INDEX_URL) {
    const markup = await response.text();
    const versionMatch = markup.match(
      /<meta[^>]+name=["']lineup-version["'][^>]+content=["']([^"']+)["']/i
    );
    if (versionMatch?.[1] !== BUILD_VERSION) {
      throw new Error(
        `HTML build mismatch: expected ${BUILD_VERSION}, received ${versionMatch?.[1] || 'none'}`
      );
    }
    const requiredVersionedReferences = [
      'style.css',
      'manifest.webmanifest',
      'favicon.png',
      'apple-touch-icon.png',
      'media-index.js',
      'finder.js',
      'app.js',
      'sketch.js',
    ].map((path) => `${path}${VERSIONED_ASSET}`);
    if (requiredVersionedReferences.some((reference) => !markup.includes(reference))) {
      throw new Error(`HTML asset references do not match ${BUILD_VERSION}`);
    }
    return;
  }

  if (
    pathname.endsWith('/media-index.js')
    || pathname.endsWith('/finder.js')
    || pathname.endsWith('/app.js')
    || pathname.endsWith('/sketch.js')
    || pathname.endsWith('/style.css')
  ) {
    const source = await response.text();
    if (!source.includes(`lineup-build:${BUILD_VERSION}`)) {
      throw new Error(`Asset build mismatch for ${url}`);
    }
    return;
  }

  if (pathname.endsWith('/manifest.webmanifest')) {
    let manifest;
    try {
      manifest = JSON.parse(await response.text());
    } catch {
      throw new Error(`Invalid manifest JSON for ${url}`);
    }
    if (manifest.lineup_version !== BUILD_VERSION) {
      throw new Error(`Manifest build mismatch for ${url}`);
    }
    const iconSources = Array.isArray(manifest.icons)
      ? manifest.icons.map((icon) => icon?.src)
      : [];
    const requiredIcons = ['icon-192.png', 'icon-512.png', 'favicon.png']
      .map((path) => `${path}${VERSIONED_ASSET}`);
    if (requiredIcons.some((source) => !iconSources.includes(source))) {
      throw new Error(`Manifest icon references do not match ${BUILD_VERSION}`);
    }
  }
}

async function installShell() {
  const existingCacheNames = await caches.keys();
  const hasActiveWorker = Boolean(self.registration.active);
  const activeBuildVersion = hasActiveWorker
    ? await readActiveBuildVersion()
    : null;

  if (hasActiveWorker) {
    if (!activeBuildVersion) {
      throw new Error('Active shell metadata is missing; refusing to mutate any version cache');
    }
    if (activeBuildVersion === BUILD_VERSION) {
      throw new Error(`BUILD_VERSION must be incremented beyond ${BUILD_VERSION}`);
    }
    const activeCacheNames = [
      `${CACHE_PREFIX}${activeBuildVersion}`,
      `${V17_CACHE_PREFIX}${activeBuildVersion}`,
      `${PREVIOUS_CACHE_PREFIX}${activeBuildVersion}`,
      `${LEGACY_CACHE_PREFIX}${activeBuildVersion}`,
    ];
    if (!activeCacheNames.some((name) => existingCacheNames.includes(name))) {
      throw new Error('Active shell metadata is inconsistent; refusing to install');
    }
  }

  if (existingCacheNames.includes(CACHE_NAME)) {
    const existingCache = await caches.open(CACHE_NAME);
    try {
      if (await hasReadyMarker(existingCache)) {
        await verifyShell(existingCache);
        await caches.delete(STAGING_CACHE_NAME);
        await notifyClients({ type: 'SHELL_INSTALLED', version: BUILD_VERSION });
        return;
      }
    } catch {
      // An invalid target cache is handled below without touching an active shell.
    }

    await caches.delete(CACHE_NAME);
  }

  await caches.delete(STAGING_CACHE_NAME);
  const stagingCache = await caches.open(STAGING_CACHE_NAME);
  let completed = 0;

  try {
    const downloads = await Promise.allSettled(APP_SHELL_URLS.map(async (url) => {
      const response = await fetch(url, {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      await validateShellResponse(url, response.clone());
      await stagingCache.put(url, response);
      completed += 1;
      await notifyClients({
        type: 'OFFLINE_PROGRESS',
        version: BUILD_VERSION,
        completed,
        total: APP_SHELL_URLS.length,
      });
    }));
    const failedDownload = downloads.find((result) => result.status === 'rejected');
    if (failedDownload) throw failedDownload.reason;
    await verifyShell(stagingCache);
    await stagingCache.put(READY_URL, new Response(BUILD_VERSION, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    }));

    await caches.delete(CACHE_NAME);
    const targetCache = await caches.open(CACHE_NAME);
    for (const url of APP_SHELL_URLS) {
      const response = await stagingCache.match(url);
      if (!response) throw new Error(`Staging cache lost ${url}`);
      await targetCache.put(url, response);
    }
    await targetCache.put(READY_URL, new Response(BUILD_VERSION, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    }));
    await verifyShell(targetCache);
    await notifyClients({ type: 'SHELL_INSTALLED', version: BUILD_VERSION });
  } catch (error) {
    await caches.delete(CACHE_NAME);
    throw error;
  } finally {
    await caches.delete(STAGING_CACHE_NAME);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(installShell());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await verifyReadyShell();
    await writeActiveBuildVersion();
    await self.clients.claim();
    const keys = await caches.keys();
    await Promise.allSettled(
      keys
        .filter(
          (key) => key.startsWith(CACHE_PREFIX)
            && key !== CACHE_NAME
            && key !== META_CACHE_NAME
        )
        .map((key) => caches.delete(key))
    );
    try {
      await notifyClients({ type: 'SHELL_ACTIVATED', version: BUILD_VERSION });
    } catch {
      // Activation is complete even if no client can receive the notification.
    }
  })());
});

function isAppNavigation(request, requestURL) {
  if (request.mode !== 'navigate') return false;
  return requestURL.pathname === SCOPE_URL.pathname
    || requestURL.pathname === new URL('./index.html', SCOPE_URL).pathname;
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
  try {
    const cache = await openExistingCache(CACHE_NAME);
    return (await cache.match(cacheKey)) || unavailableShellResponse();
  } catch {
    return unavailableShellResponse();
  }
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
  if (['APPLY_UPDATE', 'SKIP_WAITING'].includes(event.data?.type)) {
    event.waitUntil((async () => {
      try {
        await verifyReadyShell();
        await self.skipWaiting();
      } catch (error) {
        event.source?.postMessage({
          type: 'UPDATE_APPLY_ERROR',
          version: BUILD_VERSION,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    })());
    return;
  }

  if (event.data?.type === 'GET_SHELL_VERSION') {
    event.source?.postMessage({
      type: 'SHELL_VERSION',
      version: BUILD_VERSION,
    });
    return;
  }

  // Verification is read-only. Version caches are written only during install.
  if (event.data?.type === 'VERIFY_SHELL') {
    event.waitUntil((async () => {
      try {
        await verifyReadyShell();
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

// Bridge a browser reload without persisting local video data to disk.
// Random per-navigation tokens isolate simultaneous review tabs.
const pendingReviews = new Map();
self.addEventListener('message', event => {
  const { type, token, sources } = event.data || {};
  if (!token || typeof token !== 'string') return;
  if (type === 'HOLD_REVIEW' && Array.isArray(sources)) {
    const expiry = setTimeout(() => pendingReviews.delete(token), 60000);
    pendingReviews.set(token, { sources, expiry });
    // An automatic reload waits for confirmation that this worker has all files.
    event.ports?.[0]?.postMessage({ token, count: sources.length });
  } else if (type === 'TAKE_REVIEW') {
    const review = pendingReviews.get(token);
    if (review) {
      clearTimeout(review.expiry);
      pendingReviews.delete(token);
    }
    event.ports[0]?.postMessage(review?.sources || []);
  }
});
