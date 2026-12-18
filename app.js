/* LineUp — local-first surf coaching video workflow. lineup-build:2026.12.18.8 */
'use strict';

const SPEEDS = [0.1, 0.25, 0.5, 1, 2];
const COMMON_FPS = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60, 119.88, 120, 240];
const ROSTER_COLORS = [
  '#FF0000', '#FFFF00', '#0000FF', '#FFFFFF',
  '#42DF57', '#FF8A24', '#BE79FF', '#19E0CA',
].map(color => ({ color, soft: color + '29' }));

function rosterKey(index) {
  const key = document.createElement('span');
  key.className = 'roster-key';
  key.style.backgroundColor = ROSTER_COLORS[index].color;
  key.style.color = index === 2 ? '#fff' : '#000';
  key.textContent = String(index + 1);
  return key;
}
const WHEEL_NAVIGATION_THRESHOLD = 48;
const WHEEL_NAVIGATION_RESET_MS = 220;
const MAX_SNAPSHOT_EDGE = 2560;
const MAX_SNAPSHOT_PIXELS = 4_000_000;
const VIDEO_EXTENSIONS = new Set([
  'mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi', 'ogv', 'ogg', '3gp', '3g2',
  'ts', 'mts', 'm2ts', 'flv', 'wmv', 'mpg', 'mpeg', 'm2v', 'vob',
]);
const DB_NAME = 'lineup-local';
const DB_VERSION = 1;
const DB_STORE = 'clip-state';
const AUDIO_PREFERENCE_KEY = 'lineup-global-audio';
const ORGANIZE_OUTPUT_LABELS = Object.freeze({
  folder: 'LineUp分類',
  rename: 'LineUp改名',
});
const MAX_TABS = 128;
const CURRENT_SHELL_VERSION =
  document.querySelector('meta[name="lineup-version"]')?.content || 'development';
const PWA_CHECK_INTERVAL = 30 * 60 * 1000;
const WATCHED_SERVICE_WORKERS = new WeakSet();

window.APP = {
  video: null,
  tabs: [],
  activeTabId: null,
  currentColor: '#FF3B3B',
  currentTool: 'scrub',
  currentStroke: [],
  pendingAnglePoints: [],
  isDrawing: false,
  isPlaying: false,
  roster: defaultRoster(),
  history: [],
  delivery: false,
  sort: 'modified',
  batchFPS: null,
  skipped: [],
  playlist: new Map(),
  preferences: loadReviewPreferences(),
  sessionId: newSessionId(),
  globalAudio: loadGlobalAudioPreference(),
  sourceDirectoryHandle: null,
  sourceDirectoryName: '',
  organizationOutputDirectoryHandle: null,
  organizationOutputDirectoryName: '',
  lastOrganizationReport: null,
  _tabIdCounter: 0,
  _loadGeneration: 0,
  _persistTimers: new Map(),
  _timelineScrubbing: false,
  _timelinePointerId: null,
  _timelineWasPlaying: false,
  _timelineSeekRAF: null,
  _timelinePendingTime: null,
  _timelineResumeAfterSeek: false,
  stageView: {scale:1, x:0, y:0},
  _stageScrubbing: false,
  _stageScrubGesture: null,
  _stageScrubRAF: null,
  _stageScrubPendingFrame: null,
  _stageScrubBadgeTimer: null,
  _wheelNavigationDelta: 0,
  _wheelNavigationConsumed: false,
  _wheelNavigationResetTimer: null,
  _toastTimer: null,
  _playTrackerTimer: null,
  _playTrackerLast: 0,
  _frameMonitorToken: 0,
  _frameMonitorId: null,
  _frameMonitorKind: '',
  _presentationTimer: null,
  _deferredInstallPrompt: null,
  _serviceWorkerRegistration: null,
  _pwaCacheReady: false,
  _pwaRemoteVersion: null,
  _pwaLastCheck: 0,
  _pwaCheckTimer: null,
  _pwaInstallFailed: false,
  _reloadOnControllerChange: false,
  _controllerChangeHandled: false,
  _shellActivationPromise: null,
  _organizeRunning: false,
  _organizationPickerOpen: false,
  _organizationPreparing: false,
  _organizeOutputMatchesSource: false,
  _activeOrganizationReport: null,
  _organizeOutputToken: '',
  _reloadWaitingTimer: null,
  _writableDirectoryUnavailable: false,
  _snapshotPending: false,
};

const APP = window.APP;
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const dom = {
  landing: $('#landing'),
  workspace: $('#workspace'),
  btnOpenSession: $('#btnOpenSession'),
  btnOpenVideo: $('#btnOpenVideo'),
  folderInput: $('#folderInput'),
  videoInput: $('#videoInput'),
  sessionPanel: $('#sessionPanel'),
  sessionList: $('#sessionList'),
  sessionSummary: $('#sessionSummary'),
  btnExportCsv: $('#btnExportCsv'),
  btnOrganize: $('#btnOrganize'),
  btnAddVideo: $('#btnAddVideo'),
  addVideoInput: $('#addVideoInput'),
  activeFileName: $('#activeFileName'),
  videoMeta: $('#videoMeta'),
  fpsIndicator: $('#fpsIndicator'),
  btnVolume: $('#btnVolume'),
  volumePopover: $('#volumePopover'),
  btnMute: $('#btnMute'),
  volumeSlider: $('#volumeSlider'),
  volumeValue: $('#volumeValue'),
  organizeDialog: $('#organizeDialog'),
  btnCloseOrganize: $('#btnCloseOrganize'),
  organizeClassifiedCount: $('#organizeClassifiedCount'),
  organizeRejectedCount: $('#organizeRejectedCount'),
  organizeUnassignedCount: $('#organizeUnassignedCount'),
  organizeUnassignedNotice: $('#organizeUnassignedNotice'),
  btnReviewUnassigned: $('#btnReviewUnassigned'),
  organizeModeFolder: $('#organizeModeFolder'),
  organizeModeRename: $('#organizeModeRename'),
  organizeActionGroup: $('#organizeActionGroup'),
  organizeActionCopy: $('#organizeActionCopy'),
  organizeActionMove: $('#organizeActionMove'),
  organizeMoveNote: $('#organizeMoveNote'),
  organizeAccess: $('#organizeAccess'),
  organizeAccessText: $('#organizeAccessText'),
  btnGrantOrganizeAccess: $('#btnGrantOrganizeAccess'),
  btnGrantOrganizeSourceAccess: $('#btnGrantOrganizeSourceAccess'),
  organizePreview: $('#organizePreview'),
  organizePreviewCode: $('#organizePreview code'),
  organizeReady: $('#organizeReady'),
  organizeReadyText: $('#organizeReadyText'),
  organizeProgressPanel: $('#organizeProgressPanel'),
  organizeProgress: $('#organizeProgress'),
  organizeProgressPercent: $('#organizeProgressPercent'),
  organizeProgressTitle: $('#organizeProgressTitle'),
  organizeProgressDetail: $('#organizeProgressDetail'),
  btnCancelOrganize: $('#btnCancelOrganize'),
  btnStartOrganize: $('#btnStartOrganize'),
  btnSnapshot: $('#btnSnapshot'),
  btnImport: $('#btnImport'),
  btnExport: $('#btnExport'),
  importInput: $('#importInput'),
  btnOffline: $('#btnOffline'),
  offlineStatus: $('#offlineStatus'),
  btnPresentation: $('#btnPresentation'),
  stageWrapper: $('#stageWrapper'),
  stage: $('#stage'),
  toolRail: $('#toolRail'),
  dropOverlay: $('#dropOverlay'),
  video: $('#video'),
  canvasContainer: $('#canvasContainer'),
  drawIndicator: $('#drawIndicator'),
  currentToolLabel: $('#currentToolLabel'),
  loopBadge: $('#loopBadge'),
  waveDraftBadge: $('#waveDraftBadge'),
  frameScrubBadge: $('#frameScrubBadge'),
  colorPalette: $('#colorPalette'),
  btnUndo: $('#btnUndo'),
  btnClearFrame: $('#btnClearFrame'),
  waveList: $('#waveList'),
  waveCount: $('#waveCount'),
  btnAddWave: $('#btnAddWave'),
  rosterList: $('#rosterList'),
  btnReject: $('#btnReject'),
  btnStar: $('#btnStar'),
  btnBackTen: $('#btnBackTen'),
  btnPrevFrame: $('#btnPrevFrame'),
  btnPlay: $('#btnPlay'),
  iconPlay: $('#iconPlay'),
  iconPause: $('#iconPause'),
  btnNextFrame: $('#btnNextFrame'),
  btnForwardTen: $('#btnForwardTen'),
  speedGroup: $('#speedGroup'),
  btnSetIn: $('#btnSetIn'),
  btnSetOut: $('#btnSetOut'),
  btnToggleLoop: $('#btnToggleLoop'),
  btnClearLoop: $('#btnClearLoop'),
  abInLabel: $('#abInLabel'),
  abOutLabel: $('#abOutLabel'),
  timeline: $('#timeline'),
  timeCurrent: $('#timeCurrent'),
  frameNumber: $('#frameNumber'),
  timeDuration: $('#timeDuration'),
  timelineMarkers: $('#timelineMarkers'),
  waveTimeline: $('#waveTimeline'),
  loopRange: $('#loopRange'),
  annotationCount: $('#annotationCount'),
  frameAnnotationHint: $('#frameAnnotationHint'),
  autosaveStatus: $('#autosaveStatus'),
  currentAssignment: $('#currentAssignment'),
  toast: $('#toast'),
};

APP.video = dom.video;
dom.stageWrapper.before(dom.toolRail);
applyGlobalAudio();

Object.defineProperties(APP, {
  annotations: {
    configurable: true,
    get() {
      return getActiveTab()?.annotations || [];
    },
    set(value) {
      const tab = getActiveTab();
      if (tab) tab.annotations = Array.isArray(value) ? value : [];
    },
  },
  waveMarkers: {
    configurable: true,
    get() {
      return getActiveTab()?.waves || [];
    },
    set(value) {
      const tab = getActiveTab();
      if (tab) tab.waves = Array.isArray(value) ? value : [];
    },
  },
  FRAME_STEP: {
    configurable: true,
    get() {
      return 1 / activeFPS();
    },
  },
  TIME_TOLERANCE: {
    configurable: true,
    get() {
      return annotationTolerance();
    },
  },
});

APP.annotationTolerance = annotationTolerance;

function loadReviewPreferences() {
  const defaults = { autoplay:false, advanceReject:true, preload:true, rememberSpeed:true, wheel:true, hints:true };
  try {
    const saved = JSON.parse(localStorage.getItem('lineup-review') || '{}');
    for (const key of Object.keys(defaults)) if (typeof saved[key] === 'boolean') defaults[key]=saved[key];
  } catch { /* Use defaults if local storage is unavailable. */ }
  return defaults;
}
function newSessionId() {
  return crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
}

function defaultRoster() {
  return Array.from({ length: 8 }, (_, index) => `學員${index + 1}`);
}

function loadRoster() {
  try {
    const parsed = JSON.parse(localStorage.getItem('lineup-roster') || 'null');
    if (Array.isArray(parsed) && parsed.length === 8 && parsed.every(Boolean)) return parsed;
  } catch {
    // Fall through to defaults.
  }
  return defaultRoster();
}

// The old global roster is only a hint for restoring legacy assignments.
function confirmRoster(names) {
  if (!Array.isArray(names) || names.length !== 8 ||
      names.some(name => typeof name !== 'string' || !name.trim())) throw new Error('學員名單格式錯誤');
  return names.map(name => name.trim().slice(0, 24));
}

function restoredRoster(names) {
  const roster = confirmRoster(names);
  return roster.every((name, i) => name === '學員' + 'ABCDEFGH'[i]) ? defaultRoster() : roster;
}

function setSessionRoster(names) {
  APP.roster = confirmRoster(names);
  APP.tabs.forEach(tab => {
    tab.roster = [...APP.roster];
    tab.sessionId = APP.sessionId;
    schedulePersist(tab);
  });
}

function restoreRoster(tabs) {
  if (!APP.tabs.length) {
    APP.history.length = 0;
    const first = tabs.find(tab => tab.roster && tab.assignments.length) || tabs.find(tab => tab.roster);
    APP.sessionId = first?.sessionId || newSessionId();
    APP.roster = first?.roster || defaultRoster();
  }
  for (const tab of tabs) {
    // Unverified names never silently turn into recipients from another class.
    if (tab.assignments.length && (!tab.roster || tab.roster.some((n,i) => n !== APP.roster[i]) ||
        tab.sessionId !== APP.sessionId)) {
      const names = tab.roster || loadRoster();
      tab.pendingNames = tab.assignments.map(i => names[i]);
      tab.assignments = [];
    }
    tab.sessionId = APP.sessionId;
    tab.roster = [...APP.roster];
  }
}

function loadGlobalAudioPreference() {
  try {
    const parsed = JSON.parse(localStorage.getItem(AUDIO_PREFERENCE_KEY) || 'null');
    if (parsed && typeof parsed === 'object') {
      const volume = clamp(Number(parsed.volume), 0, 1);
      const lastVolume = clamp(Number(parsed.lastVolume) || volume || 1, 0.01, 1);
      return {
        volume: Number.isFinite(volume) ? volume : 1,
        muted: Boolean(parsed.muted) || volume === 0,
        lastVolume,
      };
    }
  } catch {
    // First use and private browsing both fall back to audible playback.
  }
  return { volume: 1, muted: false, lastVolume: 1 };
}

function saveGlobalAudioPreference() {
  try {
    localStorage.setItem(AUDIO_PREFERENCE_KEY, JSON.stringify(APP.globalAudio));
  } catch {
    // The current session still keeps its audio setting.
  }
}

function updateGlobalAudioUI() {
  const { volume, muted } = APP.globalAudio;
  const percent = Math.round(volume * 100);
  const silent = muted || percent === 0;
  const restorePercent = Math.round((volume > 0 ? volume : APP.globalAudio.lastVolume) * 100);
  const description = silent ? '靜音' : `${percent}%`;
  dom.btnVolume.dataset.level = silent ? 'muted' : (volume < 0.5 ? 'low' : 'high');
  dom.btnVolume.dataset.tooltip = `全局音量：${description}`;
  dom.btnVolume.setAttribute('aria-label', `調整全局影片音量，目前${description}`);
  dom.btnMute.setAttribute('aria-pressed', String(silent));
  dom.btnMute.setAttribute('aria-label', silent ? '取消所有影片靜音' : '將所有影片靜音');
  dom.volumeSlider.value = String(percent);
  dom.volumeSlider.setAttribute(
    'aria-valuetext',
    silent ? `靜音，取消靜音後 ${restorePercent}%` : `${percent}%`
  );
  dom.volumeValue.textContent = description;
}

function applyGlobalAudio({ persist = false } = {}) {
  const { volume, muted } = APP.globalAudio;
  dom.video.volume = clamp(Number(volume), 0, 1);
  dom.video.muted = Boolean(muted);
  updateGlobalAudioUI();
  if (persist) saveGlobalAudioPreference();
}

function setGlobalAudio(
  { volume = APP.globalAudio.volume, muted = APP.globalAudio.muted } = {},
  { persist = true } = {}
) {
  const requestedVolume = Number(volume);
  const numericVolume = Number.isFinite(requestedVolume)
    ? clamp(requestedVolume, 0, 1)
    : APP.globalAudio.volume;
  const lastVolume = numericVolume > 0 ? numericVolume : APP.globalAudio.lastVolume;
  APP.globalAudio = {
    volume: numericVolume,
    muted: Boolean(muted) || numericVolume === 0,
    lastVolume: clamp(Number(lastVolume) || 1, 0.01, 1),
  };
  applyGlobalAudio({ persist });
}

function toggleGlobalMute() {
  if (APP.globalAudio.muted || APP.globalAudio.volume === 0) {
    setGlobalAudio({
      volume: APP.globalAudio.volume > 0 ? APP.globalAudio.volume : APP.globalAudio.lastVolume,
      muted: false,
    });
  } else {
    setGlobalAudio({ muted: true });
  }
}

function isVolumePopoverOpen() {
  if (typeof dom.volumePopover.showPopover === 'function') {
    return dom.volumePopover.matches(':popover-open');
  }
  return !dom.volumePopover.classList.contains('hidden');
}

function positionVolumePopover() {
  if (!isVolumePopoverOpen()) return;
  const buttonRect = dom.btnVolume.getBoundingClientRect();
  const popoverRect = dom.volumePopover.getBoundingClientRect();
  const left = clamp(
    buttonRect.left + (buttonRect.width / 2) - (popoverRect.width / 2),
    8,
    Math.max(8, window.innerWidth - popoverRect.width - 8)
  );
  const top = clamp(
    buttonRect.top - popoverRect.height - 8,
    8,
    Math.max(8, window.innerHeight - popoverRect.height - 8)
  );
  dom.volumePopover.style.left = `${Math.round(left)}px`;
  dom.volumePopover.style.top = `${Math.round(top)}px`;
}

function setVolumePopover(open) {
  const expanded = Boolean(open);
  const hasNativePopover = typeof dom.volumePopover.showPopover === 'function';
  if (expanded) {
    dom.volumePopover.classList.remove('hidden');
    if (hasNativePopover && !isVolumePopoverOpen()) dom.volumePopover.showPopover();
    requestAnimationFrame(() => {
      positionVolumePopover();
      dom.btnMute.focus({ preventScroll: true });
    });
  } else {
    if (hasNativePopover && isVolumePopoverOpen()) dom.volumePopover.hidePopover();
    dom.volumePopover.classList.add('hidden');
  }
  dom.btnVolume.setAttribute('aria-expanded', String(expanded));
}

function getActiveTab() {
  return APP.tabs.find((tab) => tab.id === APP.activeTabId) || null;
}

window.getActiveTab = getActiveTab;

function activeFPS() {
  return Math.max(1, Number(getActiveTab()?.fps) || 30);
}

function annotationTolerance() {
  const n=frameNumberAt(dom.video.currentTime || 0);
  const span=frameStart(n+1)-frameStart(n);
  return 0.45 * (span>0 ? span : 1/activeFPS());
}

function fileExtension(name) {
  return String(name || '').split('.').pop().toLowerCase();
}

function isVideoFile(file) {
  if (!file) return false;
  if (file.type?.startsWith('video/')) return true;
  return VIDEO_EXTENSIONS.has(fileExtension(file.name));
}

function normalizeRelativePath(path) {
  return String(path || '').replaceAll('\\', '/').replace(/^\/+|\/+$/g, '');
}

function fileKey(file, relativePath = file?.webkitRelativePath || file?.name) {
  const relative = normalizeRelativePath(relativePath) || file.name;
  return `${relative}::${file.size}::${file.lastModified}`;
}

function normalizeFileSource(input) {
  const isSource = input && typeof input === 'object' && input.file instanceof File;
  const file = isSource ? input.file : input;
  const relativePath = normalizeRelativePath(
    isSource ? input.relativePath : (file?.webkitRelativePath || file?.name)
  );
  return {
    file,
    relativePath: relativePath || file?.name || '',
    relativeFromRoot: normalizeRelativePath(
      isSource ? input.relativeFromRoot : (file?.webkitRelativePath || file?.name)
    ),
    fileHandle: isSource ? input.fileHandle || null : null,
    parentDirectoryHandle: isSource ? input.parentDirectoryHandle || null : null,
    rootDirectoryHandle: isSource ? input.rootDirectoryHandle || null : null,
  };
}

function guessFPS(name) {
  const normalized = String(name || '').toLowerCase();
  for (const fps of [...COMMON_FPS].reverse()) {
    if (!Number.isInteger(fps)) continue;
    const pattern = new RegExp(`(?:^|[^0-9])${fps}(?:fps|p)(?:[^0-9]|$)`);
    if (pattern.test(normalized)) return fps;
  }
  return 30;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function formatClock(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const base = `${String(minutes).padStart(2, '0')}:${secs.toFixed(1).padStart(4, '0')}`;
  return hours ? `${String(hours).padStart(2, '0')}:${base}` : base;
}

function formatShort(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.-';
  return formatClock(seconds);
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return '--:--';
  const minutes = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / (1024 ** index)).toFixed(index > 1 ? 1 : 0)} ${units[index]}`;
}

function showToast(message, duration = 2800) {
  clearTimeout(APP._toastTimer);
  if (dom.organizeDialog.open) dom.organizeDialog.appendChild(dom.toast);
  else if (duration <= 2000 && !dom.workspace.classList.contains('hidden') &&
      !dom.workspace.classList.contains('presentation-mode') && window.innerHeight>600 && window.innerWidth>=950) {
    $('#reviewNotice').appendChild(dom.toast);
  } else document.body?.appendChild(dom.toast);
  dom.toast.textContent = message;
  dom.toast.classList.remove('hidden');
  APP._toastTimer = setTimeout(() => dom.toast.classList.add('hidden'), duration);
}

function downloadBlob(blob, filename, lifetime = 1000) {
  const anchor = document.createElement('a');
  const url = URL.createObjectURL(blob);
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), lifetime);
}

function annotationHasContent(annotation) {
  return Boolean(
    annotation &&
    ((Array.isArray(annotation.elements) && annotation.elements.length) ||
      (Array.isArray(annotation.strokes) && annotation.strokes.length))
  );
}

function visibleDrawingGroups() {
  return window.LineUpAnnotationWindow.select(APP.annotations, dom.video.currentTime)
    .filter(annotationHasContent);
}

/* IndexedDB */
let dbPromise;

function openDB() {
  if (!('indexedDB' in window)) return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE, { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  return dbPromise;
}

async function readPersistedState(key) {
  const db = await openDB();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const request = tx.objectStore(DB_STORE).get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => resolve(null);
  });
}

function serializableTab(tab) {
  return {
    key: tab.key,
    sessionId: tab.sessionId,
    roster: tab.roster,
    pendingNames: tab.pendingNames || [],
    fileName: tab.fileName,
    relativePath: tab.relativePath,
    fileSize: tab.file.size,
    lastModified: tab.file.lastModified,
    currentTime: Number(tab.currentTime) || 0,
    duration: Number(tab.duration) || 0,
    fps: Number(tab.fps) || 30,
    fpsMode: tab.fpsMode || 'auto',
    playbackRate: Number(tab.playbackRate) || 1,
    loop: {
      in: Number.isFinite(tab.loop?.in) ? tab.loop.in : null,
      out: Number.isFinite(tab.loop?.out) ? tab.loop.out : null,
      enabled: Boolean(tab.loop?.enabled),
    },
    waves: Array.isArray(tab.waves) ? tab.waves : [],
    annotations: Array.isArray(tab.annotations) ? tab.annotations : [],
    assignments: Array.isArray(tab.assignments) ? tab.assignments : [],
    kept: Boolean(tab.kept),
    rejected: Boolean(tab.rejected),
    starred: Boolean(tab.starred),
    playedSeconds: Number(tab.playedSeconds) || 0,
    played: Boolean(tab.played),
    updatedAt: new Date().toISOString(),
  };
}

async function persistTab(tab) {
  if (!tab?.hydrated) return false;
  const db = await openDB();
  if (!db) {
    dom.autosaveStatus.lastChild.textContent = ' 無法使用本機儲存';
    return false;
  }
  if (tab.id === APP.activeTabId && !tab.loading && !tab.problem) tab.currentTime = Number(dom.video.currentTime) || 0;
  const payload = serializableTab(tab);
  let written = false;
  try {
    written = await new Promise((resolve) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).put(payload);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    });
  } catch {
    written = false;
  }
  if (!written) {
    dom.autosaveStatus.lastChild.textContent = ' 本機儲存失敗';
    return false;
  }
  dom.autosaveStatus.lastChild.textContent = ' 已自動儲存';
  return true;
}

async function putPersistedRecord(payload) {
  const db = await openDB();
  if (!db) return false;
  return new Promise((resolve) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(payload);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
    tx.onabort = () => resolve(false);
  });
}

async function migratePersistedRecord(oldKey, payload) {
  const db = await openDB();
  if (!db || !payload?.key) return false;
  try {
    return await new Promise((resolve) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      const store = tx.objectStore(DB_STORE);
      store.put(payload);
      if (oldKey && oldKey !== payload.key) store.delete(oldKey);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    });
  } catch {
    return false;
  }
}

async function flushSessionPersistence() {
  APP.tabs.forEach((tab) => {
    clearTimeout(APP._persistTimers.get(tab.id));
    APP._persistTimers.delete(tab.id);
  });
  const results = await Promise.all(APP.tabs.map((tab) => persistTab(tab)));
  if (results.some((written) => !written)) {
    throw new Error('無法保存場次分類狀態');
  }
}

function schedulePersist(tab = getActiveTab(), delay = 250) {
  if (!tab?.hydrated) return;
  // Position updates cannot keep deferring a pending classification write.
  if (delay >= 500 && APP._persistTimers.has(tab.id)) return;
  clearTimeout(APP._persistTimers.get(tab.id));
  dom.autosaveStatus.lastChild.textContent = ' 儲存中';
  const timer = setTimeout(() => {
    APP._persistTimers.delete(tab.id);
    persistTab(tab);
  }, delay);
  APP._persistTimers.set(tab.id, timer);
}

function hydrateTab(tab, saved) {
  if (!saved) {
    tab.hydrated = true;
    return;
  }
  tab.sessionId = saved.sessionId;
  if (saved.roster) tab.roster = restoredRoster(saved.roster);
  tab.pendingNames = Array.isArray(saved.pendingNames) ? saved.pendingNames.map(String) : [];
  tab.currentTime = Math.max(0, Number(saved.currentTime) || 0);
  tab.duration = Math.max(0, Number(saved.duration) || 0);
  tab.fps = COMMON_FPS.includes(Number(saved.fps)) ? Number(saved.fps) : tab.fps;
  tab.fpsMode = saved.fpsMode === 'manual' ? 'manual' : 'auto';
  tab.playbackRate = SPEEDS.includes(Number(saved.playbackRate)) ? Number(saved.playbackRate) : 1;
  tab.loop = {
    in: Number.isFinite(saved.loop?.in) ? Math.max(0, saved.loop.in) : null,
    out: Number.isFinite(saved.loop?.out) ? Math.max(0, saved.loop.out) : null,
    enabled: Boolean(saved.loop?.enabled),
  };
  tab.waves = Array.isArray(saved.waves) ? saved.waves.filter(validWave) : [];
  tab.annotations = Array.isArray(saved.annotations)
    ? saved.annotations.filter((annotation) => Number.isFinite(Number(annotation?.timestamp)))
    : [];
  tab.assignments = Array.isArray(saved.assignments)
    ? [...new Set(saved.assignments.map(Number).filter((value) => value >= 0 && value < 8))]
    : [];
  tab.kept = Boolean(saved.kept || tab.assignments.length);
  tab.rejected = Boolean(saved.rejected);
  tab.starred = !tab.rejected && Boolean(saved.starred);
  tab.playedSeconds = Math.max(0, Number(saved.playedSeconds) || 0);
  tab.played = Boolean(saved.played) || tab.playedSeconds >= 2;
  tab.hydrated = true;
}

/* Writable session folders */
function supportsWritableDirectories() {
  return !APP._writableDirectoryUnavailable &&
    window.isSecureContext &&
    typeof window.showDirectoryPicker === 'function';
}

function isIOSLike() {
  return /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isLineUpOutputDirectory(name) {
  return /^(?:_?LineUp_(?:分類|改名|整理)_|\d{4}-\d{2}-\d{2}_LineUp(?:分類|改名|整理)_\d{2}-\d{2}(?: \(\d+\))?$)/i
    .test(String(name || ''));
}

async function collectDirectoryVideoSources(rootDirectoryHandle) {
  const sources = [];
  sources.errors = [];
  async function walk(directoryHandle, parentPath = '') {
    for await (const [name, handle] of directoryHandle.entries()) {
      const relativeFromRoot = normalizeRelativePath(
        parentPath ? `${parentPath}/${name}` : name
      );
      if (handle.kind === 'directory') {
        if (isLineUpOutputDirectory(name)) continue;
        try { await walk(handle, relativeFromRoot); }
        catch { sources.errors.push(relativeFromRoot + ' · 資料夾無法讀取'); }
        continue;
      }
      if (handle.kind !== 'file') continue;
      if (!VIDEO_EXTENSIONS.has(fileExtension(name))) continue;
      let file;
      try { file = await handle.getFile(); }
      catch { sources.errors.push(relativeFromRoot + ' · 無法讀取'); continue; }
      if (!isVideoFile(file)) continue;
      sources.push({
        file,
        relativePath: `${rootDirectoryHandle.name}/${relativeFromRoot}`,
        relativeFromRoot,
        fileHandle: handle,
        parentDirectoryHandle: directoryHandle,
        rootDirectoryHandle,
      });
    }
  }

  await walk(rootDirectoryHandle);
  return sources;
}

async function requestDirectoryWritePermission(handle) {
  if (!handle) return false;
  try {
    if (typeof handle.queryPermission === 'function') {
      const current = await handle.queryPermission({ mode: 'readwrite' });
      if (current === 'granted') return true;
    }
    if (typeof handle.requestPermission === 'function') {
      return await handle.requestPermission({ mode: 'readwrite' }) === 'granted';
    }
    return true;
  } catch {
    return false;
  }
}

async function openDirectorySession() {
  if (!supportsWritableDirectories() || APP._writableDirectoryUnavailable) {
    dom.folderInput.click();
    return;
  }
  try {
    showToast('正在讀取場次資料夾…');
    const rootDirectoryHandle = await window.showDirectoryPicker({
      id: 'lineup-session',
      mode: 'read',
    });
    const sources = await collectDirectoryVideoSources(rootDirectoryHandle);
    await addFiles(sources, { openSession: true, rootDirectoryHandle });
  } catch (error) {
    if (error?.name === 'AbortError') return;
    if (['SecurityError', 'NotSupportedError'].includes(error?.name)) {
      APP._writableDirectoryUnavailable = true;
      showBrowserAdvice();
      showToast('此環境只能唯讀開啟；請再按一次「開啟資料夾」。', 4500);
    } else {
      showToast(`資料夾讀取失敗：${error.message}；原始檔未變更。`, 4500);
    }
  }
}

/* Tabs and media loading */
function createTab(input) {
  const source = normalizeFileSource(input);
  const { file } = source;
  return {
    id: ++APP._tabIdCounter,
    key: fileKey(file, source.relativePath),
    fileName: file.name,
    relativePath: source.relativePath,
    relativeFromRoot: source.relativeFromRoot,
    file,
    fileHandle: source.fileHandle,
    parentDirectoryHandle: source.parentDirectoryHandle,
    rootDirectoryHandle: source.rootDirectoryHandle,
    sourceName: file.name,
    objectURL: null,
    currentTime: 0,
    duration: 0,
    width: 0,
    height: 0,
    fps: guessFPS(file.name),
    fpsMode: 'auto',
    playbackRate: 1,
    loop: { in: null, out: null, enabled: false },
    waves: [],
    waveDraftStart: null,
    annotations: [],
    assignments: [],
    kept: false,
    rejected: false,
    starred: false,
    playedSeconds: 0,
    played: false,
    hydrated: false,
  };
}

const naturalNames = new Intl.Collator('zh-Hant',{numeric:true,sensitivity:'base'});
const compareNames = (a,b) => naturalNames.compare(a.file.name,b.file.name)
  || naturalNames.compare(a.relativePath,b.relativePath) || a.relativePath.localeCompare(b.relativePath);
function compareClips(a,b) {
  if (APP.sort === 'name') return compareNames(a,b);
  const stamp = x => (APP.sort === 'capture' && x.capturedAt) || x.file.lastModified;
  return stamp(a)-stamp(b) || compareNames(a,b);
}
async function inspectDates(tabs) {
  let next = 0;
  // Limit random reads on removable storage. Preserve list order while scanning.
  await Promise.all(Array.from({length:Math.min(tabs.length,4)},async()=>{
    while (next<tabs.length) {
      const tab=tabs[next++];
      if (tab.capturedAt===undefined) tab.capturedAt=await window.LineUpMedia.creationTime(tab.file);
    }
  }));
}
async function resort() {
  const selector = $('#sortClips');
  selector.disabled = true;
  APP.sort = selector.value;
  try {
    if (APP.sort === 'capture') {
      showToast('正在讀取影片建立時間…');
      await inspectDates([...APP.tabs]);
      showToast('使用容器建立時間 · '+APP.tabs.filter(t=>!t.capturedAt).length+' 支改用修改時間');
    }
    APP.tabs.sort(compareClips);
    enforceMemoryWindow(); warmNext();
    renderSession(); updateTriageUI(); followActive();
  } finally { selector.disabled=false; }
}
let importQueue = Promise.resolve();
function addFiles(fileList, options) {
  const snapshot = Array.from(fileList);
  snapshot.errors = fileList.errors || [];
  importQueue = importQueue.then(()=>appendFiles(snapshot,options))
    .catch(e=>showToast('加入影片失敗 · '+e.message,5000));
  return importQueue;
}
async function appendFiles(
  fileList,
  { openSession = false, rootDirectoryHandle = null } = {}
) {
  const sources = [...fileList]
    .map(normalizeFileSource)
    .filter(source => isVideoFile(source.file) && !source.file.name.startsWith('._')
      && !source.relativePath.split('/').slice(1,-1).some(isLineUpOutputDirectory));
  if (!APP.tabs.length) APP.skipped = [];
  APP.skipped.push(...fileList.errors);
  if (!sources.length) {
    showToast('找不到可開啟的影片檔。');
    return;
  }

  const seen = new Set(APP.tabs.map((tab) => tab.key));
  if (APP.sort === 'capture') await inspectDates(sources);
  let duplicate=0, overflow=0;
  const unique=[];
  for (const source of sources.sort(compareClips)) {
    const key=fileKey(source.file,source.relativePath);
    if (seen.has(key)) { duplicate++;continue; }
    seen.add(key);
    if (unique.length+APP.tabs.length>=MAX_TABS) {
      overflow++;
      APP.skipped.push(source.relativePath+' · 超過 '+MAX_TABS+' 支上限');
    } else unique.push(source);
  }
  const message = '已加入 '+unique.length+' 支' + (duplicate ? ' · 重複 '+duplicate : '')
    + (overflow ? ' · 超限 '+overflow : '') + (fileList.errors.length ? ' · 無法讀取 '+fileList.errors.length : '');
  if (!unique.length) {
    renderSession();
    showToast(message,4800);
    return;
  }

  const tabs = await Promise.all(unique.map(async (source) => {
    const tab = createTab(source);
    hydrateTab(tab, await readPersistedState(tab.key));
    tab.capturedAt = source.capturedAt;
    if (APP.tabs.length && APP.batchFPS) {
      tab.fps=APP.batchFPS;
      tab.fpsMode='manual';
    }
    return tab;
  }));

  if (!APP.tabs.length) {
    APP.batchFPS = null;
    APP.lastOrganizationReport = null;
    APP.sourceDirectoryHandle = rootDirectoryHandle || null;
    APP.sourceDirectoryName = rootDirectoryHandle?.name || '';
  }
  const active=getActiveTab();
  restoreRoster(tabs);
  APP.tabs.push(...tabs);
  APP.tabs.sort(compareClips);
  dom.landing.classList.add('hidden');
  dom.workspace.classList.remove('hidden');
  if (!active) {
    await activateTab(APP.tabs[0].id);
  } else {
    enforceMemoryWindow(); warmNext();
    renderSession(); updateTriageUI(); followActive();
  }
  showToast(message,overflow || fileList.errors.length ? 5200 : 2000);
}

// Only current and adjacent tabs retain indexes. An unrecognized container keeps native playback.
function requestIndex(tab) {
  if (!window.LineUpMedia || !tab.objectURL || tab.indexPromise) return;
  const url = tab.objectURL;
  tab.indexPromise = window.LineUpMedia.index(tab.proxy || tab.file).then(index => {
    if (!index || tab.objectURL !== url) return;
    tab.frameIndex = index;
    applyTiming(tab);
    if (getActiveTab() === tab) {
      refreshFPS(tab);
      updateTimeUI(true);
      window.requestAnnotationRender?.();
    }
  });
}

function applyTiming(tab) {
  if (tab.duration && tab.frameIndex?.times.at(-1) >= tab.duration + 0.001) tab.frameIndex=null;
  if (tab.fpsMode !== 'manual') tab.fps=tab.frameIndex?.fps || guessFPS((tab.proxy || tab.file).name);
}

function refreshFPS(tab) {
  dom.fpsIndicator.value = tab.fpsMode === 'manual' ? String(tab.fps) : 'auto';
  const option = dom.fpsIndicator.querySelector('option[value="auto"]');
  const index=tab.frameIndex;
  if (option) option.textContent = index
    ? (index.variable ? 'VFR · ' : '原生 · ') + Number(index.fps.toFixed(3))
    : '推估 · '+guessFPS((tab.proxy || tab.file).name);
  dom.videoMeta.textContent = [
    tab.width && tab.height ? tab.width+'×'+tab.height : '',
    index?.codec,tab.proxy ? '代理預覽' : '',formatBytes(tab.file.size)
  ].filter(Boolean).join(' · ');
}

function indexedTimes() {
  const tab=getActiveTab();
  return tab?.fpsMode==='auto' && tab.frameIndex?.times;
}

function frameNumberAt(seconds) {
  const times=indexedTimes();
  if (times) return window.LineUpMedia.frameAt(times,seconds);
  const duration=timelineDuration();
  const max=duration ? Math.max(0,Math.ceil(duration*activeFPS()-1e-6)-1) : Infinity;
  return clamp(Math.floor(seconds*activeFPS()+1e-5),0,max);
}

function frameStart(frame) {
  const times=indexedTimes();
  return times ? times[clamp(frame,0,times.length-1)] : frame/activeFPS();
}
APP.frameTime = time => frameStart(frameNumberAt(time));

function seekFrame(frame) {
  const duration=timelineDuration();
  if (!duration) return;
  const n=clamp(frame,0,frameNumberAt(duration));
  const time=frameStart(n);
  const next=n===frameNumberAt(duration) ? duration : frameStart(n+1);
  // Seek inside the presentation interval to avoid rounding down at an exact boundary.
  dom.video.currentTime = clamp(time + Math.min(0.0005,(next-time)/8),0,duration);
  updateTimeUI(true);
  window.requestAnnotationRender?.();
}

const mediaHandlers=[];
function onMedia(type,listener) {
  mediaHandlers.push([type,listener]);
  bindMedia(dom.video,type,listener);
}
function bindMedia(video,type,listener) {
  video.addEventListener(type,event=>{
    if (dom.video===video) listener(event);
  });
}

let preload=null, preloadTimer;
function releasePreload() {
  clearTimeout(preloadTimer);
  if (!preload) return;
  const video=preload.video;
  preload=null;
  video.removeAttribute('src');
  video.load();
}
function warmNext() {
  clearTimeout(preloadTimer);
  const tab=APP.tabs[APP.tabs.indexOf(getActiveTab())+1];
  if (preload && preload.tab!==tab) releasePreload();
  if (!tab?.objectURL || preload || !APP.preferences.preload || tab.problem) return;
  preloadTimer=setTimeout(()=>{
    if (APP._organizeRunning || !tab.objectURL || APP.tabs[APP.tabs.indexOf(getActiveTab())+1]!==tab) return;
    const video=document.createElement('video');
    video.muted=true;
    video.preload='auto';
    video.playsInline=true;
    preload={tab,video};
    requestIndex(tab);
    video.addEventListener('loadeddata',()=>{
      if (preload?.video!==video) return;
      tab.duration=video.duration;
      renderSession();
    },{once:true});
    video.src=tab.objectURL;
    video.load();
  },150);
}
function mountPlayer(tab) {
  const warmed=preload?.tab===tab && preload.video.readyState>=2 && !preload.video.error;
  const video=warmed ? preload.video : document.createElement('video');
  if (warmed) preload=null;
  releasePreload();
  const old=dom.video;
  video.id='video';
  video.playsInline=true;
  video.preload='auto';
  video.dataset.tabId=String(tab.id);
  dom.video=APP.video=video;
  old.replaceWith(video);
  for (const [type,listener] of mediaHandlers) bindMedia(video,type,listener);
  old.removeAttribute('src');
  old.load();
  applyGlobalAudio();
  $('#mediaFailure').classList.add('hidden');
  tab.problem='';
  requestIndex(tab);
  if (warmed) onMetadata();
  else {
    video.src=tab.objectURL;
    video.load();
  }
  warmNext();
}

function releaseTabMemory(tab) {
  if (preload?.tab===tab) releasePreload();
  tab.frameIndex=null;
  tab.indexPromise=null;
  if (tab?.objectURL) {
    URL.revokeObjectURL(tab.objectURL);
    tab.objectURL = null;
  }
}

function enforceMemoryWindow() {
  const activeIndex = APP.tabs.findIndex((tab) => tab.id === APP.activeTabId);
  if (activeIndex < 0) return;
  APP.tabs.forEach((tab, index) => {
    if (Math.abs(index - activeIndex) <= 1) {
      if (!tab.objectURL) tab.objectURL = URL.createObjectURL(tab.proxy || tab.file);
    } else {
      releaseTabMemory(tab);
    }
  });
}

function saveActiveTabState(immediate = false) {
  const tab = getActiveTab();
  if (!tab || tab.loading || tab.problem) return;
  tab.currentTime = Number(dom.video.currentTime) || 0;
  tab.playbackRate = dom.video.playbackRate || tab.playbackRate;
  if (immediate) persistTab(tab);
  else schedulePersist(tab);
}

// Window resizing, Spaces transitions and app switching can interrupt a
// pointer sequence before the page sees pointerup or lostpointercapture.
// End only the in-flight edit. Keep the clip, committed marks and zoom.
function interruptPointerInteraction() {
  if (APP._stageScrubbing) finishStageScrub(null, true);
  if (APP._timelineScrubbing) endTimelineScrub(null, true);
  if (APP.isDrawing) window.cancelAnnotationDrawing?.();
}

function cancelMediaInteractionState() {
  interruptPointerInteraction();
  cancelFrameMonitor();
  cancelTimelineSeekQueue();
  APP._timelinePointerId = null;
  APP._timelineWasPlaying = false;
  resetZoom();
  clearTimeout(APP._stageScrubBadgeTimer);
  dom.frameScrubBadge.classList.add('hidden');
}

async function activateTab(id) {
  if (id === APP.activeTabId && dom.video.currentSrc && !getActiveTab()?.problem) {
    return;
  }

  const prior = getActiveTab();
  const speed = prior?.playbackRate;
  stopPlayTracker();
  cancelMediaInteractionState();
  saveActiveTabState(true);
  dom.video.pause();

  const tab = APP.tabs.find((candidate) => candidate.id === id);
  if (!tab) return;

  if (speed && APP.preferences.rememberSpeed) tab.playbackRate = speed;
  tab.playAfterLoad = Boolean(prior && APP.preferences.autoplay);
  APP.activeTabId = id;
  APP.currentStroke = [];
  APP.pendingAnglePoints = [];
  enforceMemoryWindow();
  ++APP._loadGeneration;
  tab.loading=true;
  mountPlayer(tab);

  renderTabs();
  renderSession();
  updateActiveUI();
  followActive();
  updateStageInteraction();


}

function navigateAdjacentVideo(offset) {
  if (
    APP._organizeRunning ||
    dom.organizeDialog?.open ||
    APP._timelineScrubbing ||
    APP._stageScrubbing ||
    APP.isDrawing
  ) return false;
  const activeIndex = APP.tabs.findIndex((tab) => tab.id === APP.activeTabId);
  if (activeIndex < 0 || !APP.tabs.length) return false;
  const direction = offset < 0 ? -1 : 1;
  const nextIndex = activeIndex + direction;
  if (nextIndex < 0 || nextIndex >= APP.tabs.length) return false;
  activateTab(APP.tabs[nextIndex].id);
  return true;
}

function closeTab(id) {
  const index = APP.tabs.findIndex((tab) => tab.id === id);
  if (index < 0) return;
  const tab = APP.tabs[index];
  const hasWork = tab.annotations.some(annotationHasContent) || tab.waves.length ||
    tab.assignments.length || tab.rejected || tab.starred || tab.kept;
  if (hasWork && !confirm(`「${tab.fileName}」有已儲存的分析資料。仍要關閉分頁嗎？`)) return;

  persistTab(tab);
  releaseTabMemory(tab);
  APP.tabs.splice(index, 1);
  APP.history = APP.history.filter(entry => entry.id !== id);

  if (!APP.tabs.length) {
    cancelMediaInteractionState();
    APP.activeTabId = null;
    APP.sourceDirectoryHandle = null;
    APP.sourceDirectoryName = '';
    clearOrganizationOutputDirectory();
    ++APP._loadGeneration;
    dom.video.removeAttribute('src');
    dom.video.load();
    dom.workspace.classList.add('hidden');
    dom.landing.classList.remove('hidden');
  } else if (APP.activeTabId === id) {
    APP.activeTabId = null;
    activateTab(APP.tabs[Math.min(index, APP.tabs.length - 1)].id);
  } else {
    enforceMemoryWindow(); warmNext();
    updateTriageUI();
  }

  renderTabs();
  renderSession();
}

function renderTabs() {
  // The right-side playlist is the single source of truth for open videos.
}

function followActive() {
  requestAnimationFrame(()=>{
    const row=APP.playlist.get(APP.activeTabId)?.item;
    if (!row || !dom.sessionList.clientHeight) return;
    const list=dom.sessionList.getBoundingClientRect(), r=row.getBoundingClientRect();
    if (r.top < list.top) dom.sessionList.scrollTop -= list.top-r.top;
    else if (r.bottom > list.bottom) dom.sessionList.scrollTop += r.bottom-list.bottom;
  });
}

function renderSession() {
  const focusedItem = document.activeElement?.closest?.('.session-item');
  const focusedTabId = focusedItem?.dataset.tabId || null;
  const focusedAction = document.activeElement?.classList?.contains('session-close') ? 'close' : 'open';
  const played = APP.tabs.filter((tab) => tab.played).length;
  const undecided = APP.tabs.filter(tab => !tab.kept && !tab.assignments.length && !tab.rejected).length;
  dom.sessionSummary.textContent = APP.tabs.length
    ? `${APP.tabs.length} 支影片 · 已看 ${played} · 待決 ${undecided}`
    : '尚未載入場次';
  const ids=APP.tabs.map(t=>t.id).join('/');
  const structural=APP.listOrder!==ids;
  if (structural) {
    APP.listOrder=ids;
    APP.playlist.clear();
    dom.sessionList.replaceChildren();
  }
  $('#skipped').textContent = '略過 '+APP.skipped.length;
  $('#skipped').classList.toggle('hidden',!APP.skipped.length);

  if (!APP.tabs.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-state';
    empty.textContent = '開啟場次資料夾後，影片會依拍攝時間排列在這裡。';
    dom.sessionList.appendChild(empty);
    return;
  }

  APP.tabs.forEach((tab, index) => {
    const prior=APP.playlist.get(tab.id);
    const fingerprint=JSON.stringify([tab.id===APP.activeTabId,tab.played,tab.fileName,tab.duration,tab.fps,
      tab.fpsMode,tab.kept,tab.rejected,tab.starred,tab.pendingNames,tab.problem,APP.sort,tab.capturedAt,
      tab.assignments.map(i=>[i,APP.roster[i]])]);
    if (prior?.fingerprint===fingerprint) return;
    const item = document.createElement('div');
    item.className = [
      'session-item',
      tab.id === APP.activeTabId ? 'active' : '',
      tab.played ? 'played' : '',
    ].filter(Boolean).join(' ');
    item.setAttribute('role', 'listitem');
    item.dataset.tabId = String(tab.id);

    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'session-open';
    open.setAttribute('aria-label', `開啟 ${tab.fileName}`);
    open.setAttribute('aria-current', tab.id === APP.activeTabId ? 'true' : 'false');
    open.addEventListener('click', () => activateTab(tab.id));

    const number = document.createElement('span');
    number.className = 'session-index';
    number.textContent = String(index + 1).padStart(2, '0');
    number.dataset.tooltip = tab.played ? '已看' : '尚未播放滿兩秒';

    const body = document.createElement('span');
    const name = document.createElement('span');
    name.className = 'session-item-name';
    name.textContent = tab.fileName;
    const meta = document.createElement('span');
    meta.className = 'session-item-meta';
    const stamp = APP.sort==='capture' && tab.capturedAt;
    const date = new Date(stamp || tab.file.lastModified);
    const time = [date.getHours(),date.getMinutes(),date.getSeconds()].map(v=>String(v).padStart(2,'0')).join(':');
    meta.textContent = tab.problem || ((stamp ? '建 ' : '改 ')+ time+' · '+(tab.duration ? formatDuration(tab.duration) : '—')+' · '+formatBytes(tab.file.size).replace(' ',''));
    if (tab.problem) meta.classList.add('reject');
    open.dataset.tooltip=tab.relativePath+' · '+formatBytes(tab.file.size)+' · '+(stamp ? '建立 ' : '修改 ')+date.toLocaleString();
    body.append(name, meta);

    const flags = document.createElement('span');
    flags.className = 'session-flags';
    if (!tab.rejected) tab.assignments.forEach((rosterIndex) => {
      const flag = document.createElement('span');
      flag.className = 'session-flag student';
      flag.dataset.studentIndex = String(rosterIndex + 1);
      const rosterColor = ROSTER_COLORS[rosterIndex % ROSTER_COLORS.length];
      flag.style.setProperty('--roster-color', rosterColor.color);
      flag.style.setProperty('--roster-soft', rosterColor.soft);
      flag.textContent = APP.roster[rosterIndex];
      flags.appendChild(flag);
    });
    if (tab.kept && !tab.rejected && !tab.assignments.length && !tab.pendingNames?.length) {
      const flag = document.createElement('span');
      flag.className = 'session-flag keep';
      flag.textContent = '待指派';
      flags.appendChild(flag);
    }
    if (tab.pendingNames?.length && !tab.rejected) {
      const flag = document.createElement('span');
      flag.className = 'session-flag star';
      flag.textContent = '待核對';
      flags.appendChild(flag);
    }
    if (tab.starred) {
      const flag = document.createElement('span');
      flag.className = 'session-flag star';
      flag.textContent = '重點';
      flags.appendChild(flag);
    }
    if (tab.rejected) {
      const flag = document.createElement('span');
      flag.className = 'session-flag reject';
      flag.textContent = '淘汰';
      flags.appendChild(flag);
    }

    open.append(number, body, flags);

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'session-close';
    close.textContent = '×';
    close.setAttribute('aria-label', `關閉 ${tab.fileName}`);
    close.addEventListener('click', () => closeTab(tab.id));

    item.append(open, close);
    if (prior) prior.item.replaceWith(item);
    else dom.sessionList.appendChild(item);
    APP.playlist.set(tab.id,{item,fingerprint});
  });

  if (focusedTabId && !document.activeElement?.closest?.('.session-item')) {
    requestAnimationFrame(() => {
      if (!dom.sessionPanel.getClientRects().length) return;
      const item = dom.sessionList.querySelector(`[data-tab-id="${focusedTabId}"]`);
      item?.querySelector(focusedAction === 'close' ? '.session-close' : '.session-open')
        ?.focus({ preventScroll: true });
    });
  }
}

/* Player and timeline */
function updateActiveUI() {
  const tab = getActiveTab();
  if (!tab) return;
  dom.activeFileName.textContent = tab.fileName;
  dom.activeFileName.dataset.tooltip = tab.relativePath;
  dom.timeDuration.textContent = formatClock(tab.duration);
  refreshFPS(tab);
  updateSpeedUI();
  renderLoop();
  renderTimelineMarkers();
  renderWaves();
  renderRoster();
  updateTriageUI();
  updateTimeUI(true);
  setPlayState(!dom.video.paused);
}

function updateStageInteraction() {
  const hasVideo = Boolean(getActiveTab());
  const presentation = dom.workspace.classList.contains('presentation-mode');
  const scrubMode = hasVideo && APP.currentTool === 'scrub' && !presentation;
  const allowDrawing = hasVideo && APP.currentTool !== 'scrub' && !APP.isPlaying && !presentation;
  dom.canvasContainer.style.pointerEvents = allowDrawing ? 'auto' : 'none';
  dom.stage.classList.toggle('scrub-mode', scrubMode);
  dom.drawIndicator.classList.toggle('hidden', !allowDrawing);
}

function setPlayState(playing) {
  APP.isPlaying = Boolean(playing);
  dom.iconPlay.classList.toggle('hidden', playing);
  dom.iconPause.classList.toggle('hidden', !playing);
  dom.btnPlay.setAttribute('aria-pressed', String(playing));
  updateStageInteraction();
  if (playing) {
    startPlayTracker();
    startFrameMonitor();
  } else {
    stopPlayTracker();
    cancelFrameMonitor();
  }
  window.requestAnnotationRender?.();
}

async function togglePlay() {
  if (!getActiveTab()) return;
  if (APP._timelinePendingTime !== null || dom.video.seeking) {
    if (dom.video.paused) {
      APP._timelineResumeAfterSeek = true;
    } else {
      APP._timelineResumeAfterSeek = false;
      dom.video.pause();
    }
    return;
  }
  APP._timelineResumeAfterSeek = false;
  if (dom.video.paused) {
    const video=dom.video;
    try {
      await video.play();
    } catch {
      if (video!==dom.video) return;
      showToast('瀏覽器阻止了播放，請再按一次播放鍵。');
      setPlayState(false);
    }
  } else {
    dom.video.pause();
  }
}

function stepFrames(count) {
  const tab = getActiveTab();
  if (!tab || tab.loading || tab.problem) return;
  const startTime = APP._timelinePendingTime ?? dom.video.currentTime;
  cancelTimelineSeekQueue();
  dom.video.pause();
  seekFrame(frameNumberAt(startTime)+count);
}

function applyStageScrubFrame(frame) {
  if (getActiveTab() && Number.isFinite(frame)) seekFrame(frame);
}

function flushDirectScrub(gesture) {
  clearTimeout(gesture.seekTimer);
  gesture.seekTimer = null;
  const frame = APP._stageScrubPendingFrame;
  APP._stageScrubPendingFrame = null;
  if (frame !== gesture.lastSeek || frameNumberAt(dom.video.currentTime) !== frame) {
    gesture.lastSeek = frame;
    applyStageScrubFrame(frame);
  }
}

function queueStageScrubFrame(frame) {
  // Safari can stop delivering animation frames or delay seeked across Spaces.
  // Issue the first seek immediately, then coalesce while the decoder is busy.
  const gesture = APP._stageScrubGesture;
  if (gesture?.directSeek) {
    APP._stageScrubPendingFrame = frame;
    if (dom.video.seeking && gesture.seekTimer == null) {
      gesture.seekTimer = setTimeout(() => {
        if (gesture !== APP._stageScrubGesture) return;
        gesture.seekTimer = null;
        if (APP._stageScrubPendingFrame !== null) flushDirectScrub(gesture);
      }, 100);
    } else if (!dom.video.seeking) flushDirectScrub(gesture);
    return;
  }
  APP._stageScrubPendingFrame = frame;
  if (APP._stageScrubRAF !== null) return;
  APP._stageScrubRAF = requestAnimationFrame(() => {
    APP._stageScrubRAF = null;
    if (dom.video.seeking) return;
    const pending = APP._stageScrubPendingFrame;
    APP._stageScrubPendingFrame = null;
    applyStageScrubFrame(pending);
  });
}

// Top-left crop coordinates are fractions of the original frame, independent
// of window size. Use the same crop for the player, pen input and snapshots.
function stageViewAt(view, scale, anchorX, anchorY, panX = 0, panY = 0) {
  scale = clamp(scale, 1, 32);
  const limit = 1 - 1 / scale;
  const delta = 1 / view.scale - 1 / scale;
  return {
    scale,
    x: clamp(view.x + anchorX * delta - panX / scale, 0, limit),
    y: clamp(view.y + anchorY * delta - panY / scale, 0, limit),
  };
}

function setStageView(view) {
  const {scale, x, y} = view;
  const prior = APP.stageView;
  if (scale === prior.scale && x === prior.x && y === prior.y) return;
  APP.stageView = view;
  dom.video.style.transform = scale === 1 ? '' :
    `scale(${scale}) translate(${-100 * x}%, ${-100 * y}%)`;
  const reset = $('#resetZoom');
  reset.classList.toggle('hidden', scale === 1);
  if (prior.scale !== scale) reset.textContent = Number(scale.toFixed(2)) + '×  ·  還原';
  window.requestAnnotationRender?.();
}

function resetZoom() {
  if (APP.stageView.scale !== 1) setStageView({scale:1, x:0, y:0});
}

function moveStageView(gesture, dx, dy) {
  const {view, width, height, anchorX, anchorY, deadzone} = gesture;
  if (gesture.axis === 'pan') {
    setStageView(stageViewAt(view, view.scale, 0, 0, dx / width, dy / height));
  } else {
    // Equal drag distances multiply or divide by the same factor.
    const travel = Math.sign(dy) * Math.max(0, Math.abs(dy) - deadzone);
    setStageView(stageViewAt(view, view.scale * 2 ** (-travel / 110), anchorX, anchorY));
  }
}

function beginStageScrub(event) {
  if (event.target === $('#resetZoom') || APP.isDrawing) return;
  if (APP.currentTool !== 'scrub' || !getActiveTab()) return;
  if (APP._stageScrubbing || APP._timelineScrubbing) return;
  if (event.isPrimary === false || (event.pointerType === 'mouse' && event.button !== 0)) return;
  const duration = Number(dom.video.duration) || getActiveTab().duration || 0;
  if (!(duration > 0)) return;

  const scrubStartTime = APP._timelinePendingTime ?? dom.video.currentTime;
  cancelTimelineSeekQueue();
  event.preventDefault();
  clearTimeout(APP._stageScrubBadgeTimer);
  APP._stageScrubBadgeTimer = null;
  const rect = dom.stage.getBoundingClientRect();
  if (!(rect.width > 0 && rect.height > 0)) return;
  APP._stageScrubbing = true;
  APP._stageScrubGesture = {
    pointerId: event.pointerId,
    pointerType: event.pointerType,
    button: event.button,
    startX: event.clientX,
    startY: event.clientY,
    directSeek: isMacSafari(),
    startFrame: frameNumberAt(scrubStartTime),
    maxFrame: frameNumberAt(duration),
    deadzone: event.pointerType === 'touch' ? 10 : 6,
    pixelsPerFrame: event.pointerType === 'touch' ? 7 : 5,
    wasPlaying: !dom.video.paused,
    axis: null,
    moved: false,
    view: APP.stageView,
    pan: event.shiftKey && APP.stageView.scale > 1,
    width: rect.width, height: rect.height,
    anchorX: clamp((event.clientX - rect.left) / rect.width, 0, 1),
    anchorY: clamp((event.clientY - rect.top) / rect.height, 0, 1),
  };
  dom.frameScrubBadge.classList.add('hidden');
  try {
    dom.stage.setPointerCapture?.(event.pointerId);
  } catch {
    // Pointer capture is an enhancement; window fallbacks still finish the gesture.
  }
}

function moveStageScrub(event) {
  const gesture = APP._stageScrubGesture;
  if (!APP._stageScrubbing || !gesture || event.pointerId !== gesture.pointerId) return;
  event.preventDefault();

  const dx = event.clientX - gesture.startX;
  const dy = event.clientY - gesture.startY;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (!gesture.axis) {
    const travel = Math.max(absX, absY);
    if (travel <= gesture.deadzone) return;
    // Wait for a clear direction on diagonal starts, then lock until release.
    gesture.moved = true;
    if (!gesture.pan && travel < gesture.deadzone * 2 && travel < Math.min(absX,absY) * 1.2) return;
    gesture.axis = gesture.pan ? 'pan' : absY > absX ? 'zoom' : 'scrub';
    dom.stage.dataset.drag = gesture.axis;
    if (gesture.axis === 'scrub' && gesture.wasPlaying) {
      dom.video.pause();
      applyStageScrubFrame(gesture.startFrame);
    }
  }
  if (gesture.axis !== 'scrub') {
    moveStageView(gesture, dx, dy);
    return;
  }

  if (absX <= gesture.deadzone) {
    queueStageScrubFrame(gesture.startFrame);
    dom.frameScrubBadge.textContent = '0 格';
    dom.frameScrubBadge.classList.remove('hidden');
    return;
  }

  const magnitude = Math.floor((absX - gesture.deadzone) / gesture.pixelsPerFrame) + 1;
  const delta = Math.sign(dx) * Math.max(1, magnitude);
  const targetFrame = clamp(gesture.startFrame + delta, 0, gesture.maxFrame);
  const appliedDelta = targetFrame - gesture.startFrame;
  queueStageScrubFrame(targetFrame);
  dom.frameScrubBadge.textContent = `${appliedDelta > 0 ? '+' : ''}${appliedDelta} 格`;
  dom.frameScrubBadge.classList.remove('hidden');
}

function finishStageScrub(event, cancelled = false) {
  const gesture = APP._stageScrubGesture;
  if (!gesture || (event && event.pointerId !== gesture.pointerId)) return;
  if (event?.cancelable) event.preventDefault();
  if (!cancelled && event) moveStageScrub(event);
  const shouldTogglePlayback =
    !cancelled &&
    !gesture.moved &&
    !gesture.pan &&
    gesture.pointerType === 'mouse' &&
    gesture.button === 0;

  clearTimeout(gesture.seekTimer);
  if (APP._stageScrubRAF !== null) {
    cancelAnimationFrame(APP._stageScrubRAF);
    APP._stageScrubRAF = null;
  }
  const pending = APP._stageScrubPendingFrame;
  APP._stageScrubPendingFrame = null;
  if (!cancelled && Number.isFinite(pending) &&
      (pending !== gesture.lastSeek || frameNumberAt(dom.video.currentTime) !== pending)) applyStageScrubFrame(pending);

  APP._stageScrubbing = false;
  APP._stageScrubGesture = null;
  delete dom.stage.dataset.drag;
  try {
    if (dom.stage.hasPointerCapture?.(gesture.pointerId)) {
      dom.stage.releasePointerCapture(gesture.pointerId);
    }
  } catch {
    // The browser may already have released capture.
  }

  if (cancelled && (gesture.axis === 'zoom' || gesture.axis === 'pan')) setStageView(gesture.view);
  if (shouldTogglePlayback) void togglePlay();

  if (cancelled || gesture.axis !== 'scrub') {
    dom.frameScrubBadge.classList.add('hidden');
  } else {
    updateTimeUI(true);
    saveActiveTabState();
    APP._stageScrubBadgeTimer = setTimeout(() => {
      dom.frameScrubBadge.classList.add('hidden');
      APP._stageScrubBadgeTimer = null;
    }, 450);
  }
}

function setPlaybackRate(rate) {
  const numeric = Number(rate);
  if (!SPEEDS.includes(numeric)) return;
  const tab = getActiveTab();
  if (!tab) return;
  tab.playbackRate = numeric;
  dom.video.playbackRate = numeric;
  updateSpeedUI();
  schedulePersist(tab);
}

function updateSpeedUI() {
  const rate = Number(getActiveTab()?.playbackRate) || 1;
  dom.speedGroup.querySelectorAll('[data-speed]').forEach((button) => {
    const active = Number(button.dataset.speed) === rate;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

function enforceLoop() {
  const tab = getActiveTab();
  if (
    !tab?.loop.enabled
    || APP._timelineScrubbing
    || APP._timelinePendingTime !== null
    || (APP._stageScrubbing && APP._stageScrubGesture?.axis === 'scrub')
  ) return;
  const { in: start, out: end } = tab.loop;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return;
  if (!dom.video.seeking && dom.video.currentTime >= end - (0.35 / activeFPS())) {
    dom.video.currentTime = start;
  }
}

function hasActiveLoop() {
  const loop = getActiveTab()?.loop;
  return Boolean(
    loop?.enabled
    && Number.isFinite(loop.in)
    && Number.isFinite(loop.out)
    && loop.out > loop.in
  );
}

function cancelFrameMonitor() {
  ++APP._frameMonitorToken;
  if (APP._frameMonitorId === null) return;
  if (
    APP._frameMonitorKind === 'video'
    && typeof dom.video.cancelVideoFrameCallback === 'function'
  ) {
    dom.video.cancelVideoFrameCallback(APP._frameMonitorId);
  } else {
    cancelAnimationFrame(APP._frameMonitorId);
  }
  APP._frameMonitorId = null;
  APP._frameMonitorKind = '';
}

function startFrameMonitor() {
  cancelFrameMonitor();
  if (dom.video.paused || !hasActiveLoop()) return;
  const token = APP._frameMonitorToken;
  const usesVideoFrames =
    typeof dom.video.requestVideoFrameCallback === 'function'
    && typeof dom.video.cancelVideoFrameCallback === 'function';

  const schedule = (callback) => {
    APP._frameMonitorKind = usesVideoFrames ? 'video' : 'animation';
    APP._frameMonitorId = usesVideoFrames
      ? dom.video.requestVideoFrameCallback(callback)
      : requestAnimationFrame(callback);
  };

  const monitor = () => {
    APP._frameMonitorId = null;
    if (token !== APP._frameMonitorToken || dom.video.paused || !hasActiveLoop()) {
      APP._frameMonitorKind = '';
      return;
    }
    enforceLoop();
    schedule(monitor);
  };
  schedule(monitor);
}

function setLoopPoint(kind) {
  const tab = getActiveTab();
  if (!tab) return;
  const time = effectiveMediaTime();
  if (kind === 'in') {
    tab.loop.in = time;
    if (Number.isFinite(tab.loop.out) && tab.loop.out <= time) {
      tab.loop.out = null;
      tab.loop.enabled = false;
    }
    showToast(`循環起點：${formatClock(time)}`);
  } else {
    if (!Number.isFinite(tab.loop.in)) {
      tab.loop.in = Math.max(0, time - 2);
    }
    if (time <= tab.loop.in + (1 / activeFPS())) {
      showToast('循環終點必須在起點之後。');
      return;
    }
    tab.loop.out = time;
    tab.loop.enabled = true;
    showToast(`A–B 循環：${formatClock(tab.loop.in)} → ${formatClock(time)}`);
  }
  renderLoop();
  startFrameMonitor();
  schedulePersist(tab);
}

function toggleLoop() {
  const tab = getActiveTab();
  if (!tab) return;
  if (!Number.isFinite(tab.loop.in) || !Number.isFinite(tab.loop.out) || tab.loop.out <= tab.loop.in) {
    showToast('請先用 I 和 O 設定循環起點與終點。');
    return;
  }
  tab.loop.enabled = !tab.loop.enabled;
  renderLoop();
  startFrameMonitor();
  schedulePersist(tab);
}

function clearLoop() {
  const tab = getActiveTab();
  if (!tab) return;
  tab.loop = { in: null, out: null, enabled: false };
  renderLoop();
  startFrameMonitor();
  schedulePersist(tab);
}

function renderLoop() {
  const tab = getActiveTab();
  const loop = tab?.loop || {};
  dom.abInLabel.textContent = formatShort(loop.in);
  dom.abOutLabel.textContent = formatShort(loop.out);
  dom.btnToggleLoop.setAttribute('aria-pressed', String(Boolean(loop.enabled)));
  dom.loopBadge.classList.toggle('hidden', !loop.enabled);
  const valid = tab?.duration > 0 && Number.isFinite(loop.in) && Number.isFinite(loop.out) && loop.out > loop.in;
  dom.loopRange.classList.toggle('hidden', !valid);
  if (valid) {
    dom.loopRange.style.left = `${clamp(loop.in / tab.duration, 0, 1) * 100}%`;
    dom.loopRange.style.right = `${(1 - clamp(loop.out / tab.duration, 0, 1)) * 100}%`;
    dom.loopRange.style.opacity = loop.enabled ? '1' : '.35';
  }
}

function updateTimeUI(forceTimeline = false) {
  const tab = getActiveTab();
  if (!tab) return;
  const current = Number(dom.video.currentTime) || 0;
  const duration = Number(dom.video.duration) || tab.duration || 0;
  dom.timeCurrent.textContent = formatClock(current);
  dom.timeDuration.textContent = formatClock(duration);
  dom.frameNumber.textContent = `F ${String(frameNumberAt(current)).padStart(6, '0')}`;
  if ((forceTimeline || !APP._timelineScrubbing) && duration > 0) {
    dom.timeline.value = String((current / duration) * 100);
    dom.timeline.style.setProperty('--played',dom.timeline.value+'%');
  }
  updateAnnotationUI();
}

function updateAnnotationUI() {
  const visible = visibleDrawingGroups();
  const total = APP.annotations.filter(annotationHasContent).length;
  dom.annotationCount.textContent = `${total} 格標註`;
  dom.frameAnnotationHint.classList.toggle('hidden', visible.length === 0);
}

function renderTimelineMarkers() {
  dom.timelineMarkers.replaceChildren();
  const duration = Number(getActiveTab()?.duration) || Number(dom.video.duration);
  if (!duration) return;
  const seen = new Set();
  APP.annotations.filter(annotationHasContent).forEach((annotation) => {
    const percent = clamp((Number(annotation.timestamp) / duration) * 100, 0, 100);
    const key = percent.toFixed(3);
    if (seen.has(key)) return;
    seen.add(key);
    const marker = document.createElement('span');
    marker.className = 'tm';
    marker.style.left = `${percent}%`;
    dom.timelineMarkers.appendChild(marker);
  });
}

/* Waves */
function validWave(wave) {
  return wave && Number.isFinite(Number(wave.start)) &&
    Number.isFinite(Number(wave.end)) && Number(wave.end) > Number(wave.start);
}

function toggleWaveMarker() {
  const tab = getActiveTab();
  if (!tab) return;
  const time = effectiveMediaTime();
  if (!Number.isFinite(tab.waveDraftStart)) {
    tab.waveDraftStart = time;
    dom.waveDraftBadge.classList.remove('hidden');
    showToast(`浪段起點：${formatClock(time)}。再按 M 完成。`);
    return;
  }

  const start = Math.min(tab.waveDraftStart, time);
  const end = Math.max(tab.waveDraftStart, time);
  if (end - start < 1 / activeFPS()) {
    tab.waveDraftStart = null;
    dom.waveDraftBadge.classList.add('hidden');
    showToast('浪段太短，已取消。');
    return;
  }

  tab.waves.push({
    id: globalThis.crypto?.randomUUID?.() || `wave-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    start,
    end,
    label: `第 ${tab.waves.length + 1} 道浪`,
  });
  tab.waves.sort((a, b) => a.start - b.start);
  tab.waveDraftStart = null;
  dom.waveDraftBadge.classList.add('hidden');
  renderWaves();
  schedulePersist(tab);
  showToast(`已標記 ${formatClock(start)} → ${formatClock(end)}`);
}

function cancelWaveDraft() {
  const tab = getActiveTab();
  if (!tab || !Number.isFinite(tab.waveDraftStart)) return false;
  tab.waveDraftStart = null;
  dom.waveDraftBadge.classList.add('hidden');
  showToast('已取消浪段起點。');
  return true;
}

function jumpToWave(wave) {
  cancelTimelineSeekQueue();
  dom.video.pause();
  dom.video.currentTime = wave.start;
  updateTimeUI(true);
}

function loopWave(wave) {
  const tab = getActiveTab();
  if (!tab) return;
  cancelTimelineSeekQueue();
  tab.loop = { in: wave.start, out: wave.end, enabled: true };
  dom.video.currentTime = wave.start;
  renderLoop();
  startFrameMonitor();
  schedulePersist(tab);
  showToast(`正在循環「${wave.label}」。`);
}

function deleteWave(id) {
  const tab = getActiveTab();
  if (!tab) return;
  tab.waves = tab.waves.filter((wave) => wave.id !== id);
  renderWaves();
  schedulePersist(tab);
}

function renderWaves() {
  const tab = getActiveTab();
  const waves = tab?.waves || [];
  dom.waveCount.textContent = String(waves.length);
  dom.waveList.replaceChildren();
  dom.waveTimeline.replaceChildren();

  if (!waves.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-state compact';
    empty.textContent = '尚未標記浪段';
    dom.waveList.appendChild(empty);
    return;
  }

  for (const wave of waves) {
    const item = document.createElement('div');
    item.className = 'wave-item';
    item.setAttribute('role', 'listitem');

    const jump = document.createElement('button');
    jump.type = 'button';
    jump.className = 'wave-jump';
    jump.textContent = `${wave.label} · ${formatClock(wave.start)}`;
    jump.setAttribute('aria-label', `跳到${wave.label}`);
    jump.addEventListener('click', () => jumpToWave(wave));

    const loop = document.createElement('button');
    loop.type = 'button';
    loop.className = 'wave-loop';
    loop.textContent = '循環';
    loop.setAttribute('aria-label', `循環${wave.label}`);
    loop.addEventListener('click', () => loopWave(wave));

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'wave-delete';
    remove.textContent = '刪';
    remove.setAttribute('aria-label', `刪除${wave.label}`);
    remove.addEventListener('click', () => deleteWave(wave.id));
    item.append(jump, loop, remove);
    dom.waveList.appendChild(item);

    if (tab.duration > 0) {
      const band = document.createElement('button');
      band.type = 'button';
      band.className = 'wave-segment';
      band.style.left = `${clamp(wave.start / tab.duration, 0, 1) * 100}%`;
      band.style.width = `${clamp((wave.end - wave.start) / tab.duration, 0, 1) * 100}%`;
      band.dataset.tooltip = `${wave.label} · ${formatClock(wave.start)}–${formatClock(wave.end)}`;
      band.setAttribute('aria-label', `跳到${wave.label}`);
      band.addEventListener('click', () => jumpToWave(wave));
      dom.waveTimeline.appendChild(band);
    }
  }
}

/* Drawing controls */
const TOOL_LABELS = {
  scrub: '逐格',
  brush: '筆刷',
  line: '直線',
  arrow: '箭頭',
  angle: '角度',
  'guide-h': '水平線',
  'guide-v': '垂直線',
};

function setTool(tool) {
  if (!(tool in TOOL_LABELS)) return;
  if (APP._stageScrubbing) finishStageScrub(null, true);
  dom.video.pause();
  APP.currentTool = tool;
  APP.currentStroke = [];
  APP.pendingAnglePoints = [];
  $$('#toolRail [data-tool]').forEach((button) => {
    const active = button.dataset.tool === tool;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  dom.currentToolLabel.textContent = TOOL_LABELS[tool];
  updateStageInteraction();
  window.requestAnnotationRender?.();
}

function undoAnnotation() {
  if (APP.isDrawing) return;
  if (APP.pendingAnglePoints.length) {
    APP.pendingAnglePoints.pop();
    window.requestAnnotationRender?.();
    return;
  }
  // Earlier saves lack drawOrder. For ties use the canvas stacking order.
  let lastGroup;
  let lastOrder = -1;
  for (const group of visibleDrawingGroups()) {
    const order = group.elements?.at(-1)?.drawOrder ?? 0;
    if (order >= lastOrder) {
      lastGroup = group;
      lastOrder = order;
    }
  }
  if (!lastGroup) return;
  const marks = lastGroup.elements?.length ? lastGroup.elements : lastGroup.strokes;
  marks.pop();
  if (!annotationHasContent(lastGroup)) {
    APP.annotations = APP.annotations.filter(group => group !== lastGroup);
  }
  window.onAnnotationChange();
}

function clearVisibleAnnotations() {
  if (APP.isDrawing) return;
  const visible = new Set(visibleDrawingGroups());
  if (!visible.size && !APP.pendingAnglePoints.length) return;
  APP.pendingAnglePoints = [];
  APP.annotations = APP.annotations.filter(group => !visible.has(group));
  window.onAnnotationChange();
}

window.onAnnotationChange = function onAnnotationChange() {
  updateAnnotationUI();
  renderTimelineMarkers();
  window.requestAnnotationRender?.();
  schedulePersist(getActiveTab());
};

/* Triage */
function editRoster(event) {
  // Avoid returning pointer focus to the opener, which consumes Space and Enter.
  if (event.detail) event.currentTarget.blur();
  const grid = $('#rosterFields');
  grid.replaceChildren();
  APP.roster.forEach((name, i) => {
    const label = document.createElement('label');
    label.append(rosterKey(i));
    const field = document.createElement('input');
    field.value = name;
    field.placeholder = '學員' + (i + 1);
    field.setAttribute('aria-label', field.placeholder + '姓名');
    field.maxLength = 24;
    field.required = true;
    field.addEventListener('input', () => {
      for (const input of grid.querySelectorAll('input')) input.setCustomValidity('');
    });
    label.append(field);
    grid.append(label);
  });
  $('#rosterDialog').showModal();
  grid.querySelector('input').select();
}

function saveRoster(event) {
  event.preventDefault();
  const fields = [...$('#rosterFields').querySelectorAll('input')];
  const names = fields.map(field => field.value.trim());
  const seen = new Set();
  for (const [i, name] of names.entries()) {
    const key = name.normalize().toLowerCase();
    if (!name || seen.has(key)) {
      fields[i].setCustomValidity(name ? '請使用不同的姓名或暱稱' : '請填寫學員姓名');
      fields[i].reportValidity();
      return;
    }
    seen.add(key);
  }
  if (names.some((name, i) => name !== APP.roster[i])) {
    setSessionRoster(names);
    APP.history.length = 0;
    renderRoster(); renderSession(); updateTriageUI();
  }
  $('#rosterDialog').close();
}
function rememberDecision(tab) {
  const {id,rejected,starred,assignments,pendingNames,kept} = tab;
  APP.history.push({id,rejected,starred,assignments:[...assignments],pendingNames,kept});
  if (APP.history.length > 100) APP.history.shift();
}
function undoDecision() {
  let prior, tab;
  while ((prior = APP.history.pop())) {
    tab = APP.tabs.find(t => t.id === prior.id);
    if (tab) break;
  }
  if (!tab) return showToast('尚無分類可復原');
  Object.assign(tab, prior);
  if (tab.id !== APP.activeTabId) activateTab(tab.id);
  renderRoster(); renderSession(); updateTriageUI(); schedulePersist(tab);
  showToast('已復原分類 · ' + tab.fileName);
}
function renderRoster() {
  const tab = getActiveTab();
  if (APP.rosterControls && APP.rosterLabels===JSON.stringify(APP.roster)) {
    APP.rosterControls.forEach((button,i)=>{
      const assigned=Boolean(!tab?.rejected && tab?.assignments.includes(i));
      button.classList.toggle('assigned',assigned);
      button.setAttribute('aria-pressed',String(assigned));
    });
    return;
  }
  APP.rosterControls=[];
  APP.rosterLabels=JSON.stringify(APP.roster);
  dom.rosterList.replaceChildren();
  APP.roster.forEach((name, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    const assigned=Boolean(!tab?.rejected && tab?.assignments.includes(index));
    button.className = `roster-button${assigned ? ' assigned' : ''}`;
    button.setAttribute('aria-pressed', String(assigned));
    button.dataset.tooltip = `指派給${name}（${index + 1}），可複選`;
    button.dataset.studentIndex = String(index + 1);
    const rosterColor = ROSTER_COLORS[index % ROSTER_COLORS.length];
    button.style.setProperty('--roster-color', rosterColor.color);
    button.style.setProperty('--roster-soft', rosterColor.soft);

    const key = rosterKey(index);
    const label = document.createElement('span');
    label.className = 'roster-name';
    label.textContent = name;
    button.append(key, label);
    button.addEventListener('click', () => toggleAssignment(index));
    APP.rosterControls.push(button);
    dom.rosterList.appendChild(button);
  });
}

function toggleAssignment(index) {
  const tab = getActiveTab();
  if (!tab) return;
  rememberDecision(tab);
  tab.pendingNames = [];
  if (tab.assignments.includes(index)) tab.assignments = tab.assignments.filter((value) => value !== index);
  else tab.assignments.push(index);
  tab.assignments.sort((a, b) => a - b);
  tab.kept = true;
  tab.rejected = false;
  renderRoster();
  updateTriageUI();
  renderTabs();
  renderSession();
  schedulePersist(tab);
}

function toggleRejected() {
  const tab = getActiveTab();
  if (!tab) return;
  rememberDecision(tab);
  tab.rejected = !tab.rejected;
  if (tab.rejected) tab.starred = false;
  renderRoster();
  updateTriageUI();
  renderSession();
  schedulePersist(tab);
  if (tab.rejected && APP.preferences.advanceReject) advanceReview(tab);
}

function advanceReview(tab) {
  if (!navigateAdjacentVideo(1)) showToast('已到最後一支 · 按 G 找下一支待決影片');
  else showToast((tab.rejected ? '已淘汰' : '已保留') + ' · ' + tab.fileName,1000);
}

function keepAndNext() {
  const tab = getActiveTab();
  if (!tab || APP.isDrawing || APP._stageScrubbing || APP._timelineScrubbing) return;
  rememberDecision(tab);
  tab.kept = true;
  tab.rejected = false;
  schedulePersist(tab);
  renderRoster(); renderSession(); updateTriageUI();
  advanceReview(tab);
}

function toggleStarred() {
  const tab = getActiveTab();
  if (!tab) return;
  rememberDecision(tab);
  tab.starred = !tab.starred;
  if (tab.starred) tab.rejected = false;
  renderRoster();
  updateTriageUI();
  renderSession();
  schedulePersist(tab);
}

function updateTriageUI() {
  const tab = getActiveTab();
  $('#btnKeep').setAttribute('aria-pressed',String(Boolean(tab?.kept && !tab.rejected)));
  const index = APP.tabs.indexOf(tab);
  $('#position').textContent = (index+1) + ' / ' + APP.tabs.length;
  $('#prevClip').disabled = index<=0;
  $('#nextClip').disabled = index>=APP.tabs.length-1;
  $('#undoDecision').disabled = !APP.history.length;
  dom.btnReject.setAttribute('aria-pressed', String(Boolean(tab?.rejected)));
  dom.btnStar.setAttribute('aria-pressed', String(Boolean(tab?.starred)));
  if (!tab) {
    dom.currentAssignment.textContent = '未標記學員';
    return;
  }
  const labels = tab.rejected ? [] : tab.assignments.map((index) => APP.roster[index]);
  if (!tab.rejected && tab.pendingNames?.length) labels.push('請重新指派 · 原名單 ' + tab.pendingNames.join(' / '));
  if (tab.kept && !tab.rejected && !labels.length) labels.push('保留 · 待指派');
  if (tab.rejected) labels.push('淘汰');
  if (tab.starred) labels.push('重點');
  dom.currentAssignment.textContent = labels.length ? labels.join(' · ') : '未標記學員';
}

function startPlayTracker() {
  if (APP._playTrackerTimer) return;
  APP._playTrackerLast = performance.now();
  APP._playTrackerTimer = setInterval(() => {
    if (dom.video.paused) return;
    const tab = getActiveTab();
    if (!tab) return;
    const now = performance.now();
    tab.playedSeconds += Math.max(0, now - APP._playTrackerLast) / 1000;
    APP._playTrackerLast = now;
    if (!tab.played && tab.playedSeconds >= 2) {
      tab.played = true;
      renderTabs();
      renderSession();
      schedulePersist(tab);
    }
  }, 250);
}

function stopPlayTracker() {
  if (APP._playTrackerTimer) {
    clearInterval(APP._playTrackerTimer);
    APP._playTrackerTimer = null;
  }
}

function goToFirstUnplayed() {
  const current = APP.tabs.indexOf(getActiveTab());
  const tab = [...APP.tabs.slice(current+1), ...APP.tabs.slice(0,current+1)]
    .find(t => !t.rejected && !t.kept && !t.assignments.length);
  if (!tab) {
    showToast('已完成快篩 · 交付前請確認待指派影片');
    return;
  }
  activateTab(tab.id);
}

/* Export / import */
function exportJSON() {
  if (!APP.tabs.length) return;
  saveActiveTabState();
  const data = {
    version: 3,
    product: 'LineUp',
    exportedAt: new Date().toISOString(),
    roster: APP.roster,
    tabs: APP.tabs.map(serializableTab),
  };
  downloadBlob(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
    `LineUp_${new Date().toISOString().slice(0, 10)}.json`
  );
  showToast('已匯出 LineUp 分析資料。');
}

function applyImportedState(tab, imported) {
  if (Array.isArray(imported.annotations)) tab.annotations = imported.annotations;
  if (Array.isArray(imported.waves)) tab.waves = imported.waves.filter(validWave);
  if (Array.isArray(imported.waveMarkers)) tab.waves = imported.waveMarkers.filter(validWave);
  if (Number.isFinite(Number(imported.currentTime))) tab.currentTime = Math.max(0, Number(imported.currentTime));
  if (SPEEDS.includes(Number(imported.playbackRate))) tab.playbackRate = Number(imported.playbackRate);
  if (COMMON_FPS.includes(Number(imported.fps))) {
    tab.fps = Number(imported.fps);
    tab.fpsMode = imported.fpsMode === 'manual' ? 'manual' : 'auto';
  }
  if (imported.loop && typeof imported.loop === 'object') {
    tab.loop = {
      in: Number.isFinite(imported.loop.in) ? imported.loop.in : null,
      out: Number.isFinite(imported.loop.out) ? imported.loop.out : null,
      enabled: Boolean(imported.loop.enabled),
    };
  }
  if (Array.isArray(imported.assignments)) {
    tab.assignments = [...new Set(imported.assignments)];
    tab.pendingNames = Array.isArray(imported.pendingNames) ? imported.pendingNames.map(String) : [];
  }
  tab.kept = Boolean(imported.kept || tab.assignments.length);
  tab.rejected = Boolean(imported.rejected);
  tab.starred = !tab.rejected && Boolean(imported.starred);
  tab.playedSeconds = Math.max(0, Number(imported.playedSeconds) || tab.playedSeconds);
  tab.played = Boolean(imported.played) || tab.playedSeconds >= 2;
  schedulePersist(tab, 0);
}

function findImportedTab(imported) {
  if (imported.key) {
    const exactKey = APP.tabs.find((candidate) => candidate.key === imported.key);
    if (exactKey) return exactKey;
  }
  if (imported.relativePath) {
    const path = normalizeRelativePath(imported.relativePath).toLocaleLowerCase();
    const exactPath = APP.tabs.find((candidate) =>
      normalizeRelativePath(candidate.relativePath).toLocaleLowerCase() === path &&
      (!Number.isFinite(Number(imported.fileSize)) ||
        candidate.file.size === Number(imported.fileSize))
    );
    if (exactPath) return exactPath;
  }
  const sameName = APP.tabs.filter((candidate) =>
    candidate.fileName === imported.fileName &&
    (!Number.isFinite(Number(imported.fileSize)) ||
      candidate.file.size === Number(imported.fileSize))
  );
  return sameName.length === 1 ? sameName[0] : null;
}

async function importJSON(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (Array.isArray(data)) {
      const tab = getActiveTab();
      if (!tab) throw new Error('請先開啟影片');
      tab.annotations = data;
      schedulePersist(tab, 0);
    } else if ((data.version === 2 || data.version === 3) && Array.isArray(data.tabs)) {
      const matches = new Map();
      for (const record of data.tabs) {
        const tab = findImportedTab(record);
        if (!tab) continue;
        if (matches.has(tab)) throw new Error('多筆資料指向同一影片，請核對檔案');
        if (record.assignments != null && (!Array.isArray(record.assignments) ||
            record.assignments.some(i => !Number.isInteger(i) || i < 0 || i >= 8))) throw new Error('學員編號錯誤');
        matches.set(tab,record);
      }
      if (!matches.size) throw new Error('匯入檔內的檔名與目前場次不相符');
      const names = data.roster ? restoredRoster(data.roster) : null;
      const rosterChanges = names && names.some((n,i) => n !== APP.roster[i]);
      if (rosterChanges && matches.size !== APP.tabs.length) {
        throw new Error('部分影片與名單不符，未變更場次。請先開啟同一堂課的影片。');
      }
      if (!names && [...matches.values()].some(r=>r.assignments?.length)) throw new Error('備份缺少學員名單');
      if (!confirm(`比對到 ${matches.size} / ${data.tabs.length} 支影片。確定還原分析與分類？` +
          (rosterChanges ? '\n本場名單將更新為 ' + names.join('、') : ''))) return;
      APP.history.length = 0;
      if (rosterChanges) setSessionRoster(names);
      for (const [tab,record] of matches) applyImportedState(tab,record);
      const active = getActiveTab();
      if (matches.has(active)) {
        dom.video.pause();
        dom.video.currentTime = Math.min(active.currentTime,active.duration);
        dom.video.playbackRate = active.playbackRate;
      }
    } else {
      throw new Error('不支援的資料格式');
    }
    updateActiveUI();
    renderTabs();
    renderSession();
    showToast('標註與場次狀態已匯入。');
  } catch (error) {
    showToast(`無法匯入：${error.message}`, 4500);
  }
}

function csvCell(value) {
  const string = String(value ?? '').replace(/^(?=[=+@-])/, "'");
  return /[",\n]/.test(string) ? `"${string.replaceAll('"', '""')}"` : string;
}

function exportCSV() {
  if (!APP.tabs.length) return;
  const rows = [
    ['序號', '檔名', '相對路徑', '已看', '學員', '淘汰', '重點', '浪段數', '標註格數'],
    ...APP.tabs.map((tab, index) => [
      index + 1,
      tab.fileName,
      tab.relativePath,
      tab.played ? '是' : '否',
      tab.rejected ? '' : tab.assignments.map((value) => APP.roster[value]).join(' / '),
      tab.rejected ? '是' : '否',
      tab.starred ? '是' : '否',
      tab.waves.length,
      tab.annotations.filter(annotationHasContent).length,
    ]),
  ];
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'LineUp_場次分類.csv');
  showToast('已匯出分類 CSV；原始影片沒有被移動或刪除。');
}

/* Coach-friendly file organization */
function organizationDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function organizationRunKey(date = new Date()) {
  const time = [
    date.getHours(),
    date.getMinutes(),
  ].map((value) => String(value).padStart(2, '0')).join('-');
  return `${organizationDateKey(date)}_${time}`;
}

function organizationOutputFolderName(mode = 'folder', runKey = organizationRunKey()) {
  const match = String(runKey).match(/^(\d{4}-\d{2}-\d{2})_(\d{2}-\d{2})$/);
  const normalizedRunKey = match ? String(runKey) : organizationRunKey();
  const separatorIndex = normalizedRunKey.lastIndexOf('_');
  const dateKey = normalizedRunKey.slice(0, separatorIndex);
  const timeKey = normalizedRunKey.slice(separatorIndex + 1);
  const label = ORGANIZE_OUTPUT_LABELS[mode] || ORGANIZE_OUTPUT_LABELS.folder;
  return `${dateKey}_${label}_${timeKey}`;
}

function organizationStats() {
  const rejected = APP.tabs.filter((tab) => tab.rejected).length;
  const classified = APP.tabs.filter((tab) => tab.rejected || tab.assignments.length).length;
  const unassigned = APP.tabs.length - classified;
  const multiAssigned = APP.tabs.filter((tab) => tab.assignments.length > 1).length;
  return { classified, rejected, unassigned, multiAssigned };
}

function sanitizePathSegment(value, fallback = '未命名') {
  let safe = String(value || '').normalize()
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, '_')
    .replace(/[. ]+$/g, '')
    .trim();
  if (!safe) safe = fallback;
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(safe)) safe = `_${safe}`;
  const extension = safe.match(/\.[A-Za-z0-9]{1,8}$/)?.[0] || '';
  const base = safe.slice(0,safe.length-extension.length);
  return Array.from(base).slice(0, 80-extension.length).join('').replace(/[. ]+$/g,'') + extension;
}

function splitOutputFileName(name) {
  const safeName = sanitizePathSegment(name, '影片');
  const index = safeName.lastIndexOf('.');
  if (index <= 0) return { base: safeName, extension: '' };
  return {
    base: safeName.slice(0, index),
    extension: safeName.slice(index),
  };
}

function prefixedOutputFileName(prefix, originalName) {
  const { base, extension } = splitOutputFileName(originalName);
  return `${sanitizePathSegment(prefix)}_${base}${extension}`;
}

function uniqueRosterFolderNames() {
  const used = new Set(['淘汰']);
  return APP.roster.map((name, index) => {
    const base = sanitizePathSegment(name, `學員${index + 1}`);
    let candidate = base;
    let suffix = 2;
    while (used.has(candidate.toLocaleLowerCase())) {
      candidate = `${base} (${suffix})`;
      suffix += 1;
    }
    used.add(candidate.toLocaleLowerCase());
    return candidate;
  });
}

function selectedOrganizationMode() {
  return dom.organizeModeRename?.checked ? 'rename' : 'folder';
}

function selectedOrganizationAction() {
  return dom.organizeActionMove?.checked ? 'move' : 'copy';
}

function buildOrganizationPlan({
  mode = selectedOrganizationMode(),
  action = selectedOrganizationAction(),
} = {}) {
  const delivery = Boolean(APP.delivery);
  const targetStudent = $('#recipient').value;
  const allStudents = !delivery || !targetStudent || targetStudent === 'all';
  if (delivery) { mode = 'folder'; action = 'copy'; }
  const rosterFolders = uniqueRosterFolderNames();
  const items = APP.tabs
    .filter(tab => delivery
      ? !tab.rejected && !tab.pendingNames?.length && tab.assignments.some(i => allStudents || i===Number(targetStudent))
      : tab.rejected || tab.assignments.length)
    .map((tab) => {
      const labels = tab.rejected
        ? [{ folder: '淘汰', prefix: '淘汰', assignmentIndex: null, rejected: true }]
        : tab.assignments.filter(i => allStudents || i===Number(targetStudent)).map((index) => ({
          folder: rosterFolders[index],
          prefix: APP.roster[index],
          assignmentIndex: index,
          rejected: false,
        }));
      const targets = labels.map((label) => ({
        folderName: label.folder,
        assignmentIndex: label.assignmentIndex,
        rejected: label.rejected,
        fileName: mode === 'folder'
          ? sanitizePathSegment(tab.fileName, '影片')
          : prefixedOutputFileName(label.prefix, tab.fileName),
      }));
      return {
        tab,
        targets,
        deleteSource: mode === 'folder' && action === 'move',
        copies: [],
      };
    });

  return {
    mode,
    action: mode === 'rename' ? 'copy' : action,
    outputDirectoryHandle: APP.organizationOutputDirectoryHandle,
    outputDirectoryName: APP.organizationOutputDirectoryName,
    outputFolderName: organizationOutputFolderName(
      mode,
      APP._organizeOutputToken || organizationRunKey()
    ),
    items,
    totalCopies: items.reduce((total, item) => total + item.targets.length, 0),
    delivery,
    unassignedCount: APP.tabs.filter(t => !t.rejected && !t.assignments.length).length,
  };
}

function organizationHandlesReady(plan = buildOrganizationPlan()) {
  return plan.items.every(({ tab }) =>
    tab.fileHandle &&
    tab.parentDirectoryHandle &&
    tab.rootDirectoryHandle === APP.sourceDirectoryHandle
  );
}

function renderDeliveryPlan(plan) {
  const totals = new Map();
  let bytes = 0;
  for (const {tab,targets} of plan.items) for (const {folderName} of targets) {
    const t = totals.get(folderName) || {names:[],bytes:0};
    t.names.push(tab.relativePath);
    t.bytes += tab.file.size;
    bytes += tab.file.size;
    totals.set(folderName,t);
  }
  const summary = $('#recipientSummary');
  summary.replaceChildren();
  for (const [name,group] of totals) {
    const details = document.createElement('details');
    const head = document.createElement('summary');
    head.textContent = name+'  ·  '+group.names.length+' 份  ·  '+formatBytes(group.bytes);
    const files = document.createElement('div');
    files.textContent = group.names.join('\n');
    details.append(head,files);
    summary.appendChild(details);
  }
  $('#deliverySize').textContent = plan.items.length+' 支影片 → '+plan.totalCopies+' 份副本 · '+formatBytes(bytes);
  const pending = APP.tabs.filter(t=>!t.rejected && !t.assignments.length && (t.kept || t.starred || t.pendingNames?.length));
  $('#pendingWarning').textContent = pending.length
    ? pending.length+' 支保留、重點或待核對影片尚未指派，將略過。'
    : '只複製已指派的原片，不含標註、全班名單或淘汰片。';
}

function downloadMode() {
  if (supportsWritableDirectories()) return 'direct';
  if (isIOSLike() || /Android/i.test(navigator.userAgent) ||
      typeof HTMLAnchorElement === 'undefined' || !('download' in HTMLAnchorElement.prototype) ||
      typeof URL.createObjectURL !== 'function') return 'csv';
  return 'local';
}

function isSafari() {
  const ua = navigator.userAgent;
  return /Version\/[\d.]+.*Safari\//.test(ua) &&
    !/Chrome|Chromium|Edg|CriOS|FxiOS|OPiOS|DuckDuckGo|Android/i.test(ua);
}

function supportsFinderExport() {
  return isMacSafari();
}

function isMacSafari() {
  return isSafari() && /Macintosh/.test(navigator.userAgent) && !isIOSLike();
}

function showBrowserAdvice() {
  const mode = downloadMode();
  const safari = isSafari();
  $('#helperHint').classList.toggle('hidden', !supportsFinderExport());
  const advice = $('#browserAdvice');
  const text = $('#safariLimit');
  const help = $('#downloadGuide');
  $('#browserNote').classList.toggle('limited', mode !== 'direct');
  help.classList.toggle('hidden', mode !== 'local');
  if (mode === 'direct') {
    advice.textContent = '已支援資料夾交付';
    text.textContent = '可指定輸出位置，依學員建立資料夾並複製影片。建議使用電腦版 Chrome 或 Edge。';
    return;
  }
  if (safari) {
    advice.textContent = '建議使用電腦版 Chrome 或 Edge';
    text.textContent = mode === 'local'
      ? 'Chrome 和 Edge 可依學員自動建立資料夾。Safari 會將影片存到同一個下載位置，交付前請先設定專用資料夾。'
      : 'Safari 在此裝置僅能匯出 CSV 清單。要自動建立學員資料夾，請改用電腦版 Chrome 或 Edge。';
  } else {
    advice.textContent = '此瀏覽器無法自動建立學員資料夾';
    text.textContent = mode === 'local'
      ? '交付時，每份影片都會存到瀏覽器的下載位置。請先設定專用資料夾，或改用電腦版 Chrome 或 Edge。'
      : '可檢討與分類，交付僅能匯出 CSV 清單。要整理影片請用電腦版 Chrome 或 Edge。';
  }
  const guide = safari
    ? 'Safari → 設定 → 一般 → 檔案下載位置 → 其他，選擇這堂課的專用資料夾。若有提示，請允許此網站下載。'
    : '請在瀏覽器的下載設定選擇這堂課的專用資料夾，並允許此網站下載多個檔案。';
  for (const id of ['#landingGuide', '#deliveryGuide']) {
    $(id).textContent = guide + ' 這會影響其他網站，課後記得改回。';
  }
}

// Flat downloads use the original File, never the preview proxy or a re-encode.
function deliveryDownloads(plan) {
  const used = new Set();
  const files = [];
  for (const {tab, targets} of plan.items) {
    for (const {folderName} of targets) {
      const {base,extension} = splitOutputFileName(prefixedOutputFileName(folderName, tab.fileName));
      let name = base + extension;
      for (let n=2; used.has(name.toLowerCase()); n++) name = base + ' (' + n + ')' + extension;
      used.add(name.toLowerCase());
      files.push({name, file:tab.file});
    }
  }
  return files;
}

function exportDeliveryList(plan) {
  const rows = [['學員','影片'], ...plan.items.flatMap(item =>
    item.targets.map(t=>[t.folderName,item.tab.fileName]))];
  downloadBlob(new Blob(['\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')],
    {type:'text/csv;charset=utf-8'}),'LineUp_交片清單.csv');
}

async function deliverLocalFiles(plan) {
  if (!$('#confirmDownloads').checked || !plan.delivery || !plan.totalCopies) return;
  const files = deliveryDownloads(plan);
  const retries = $('#downloadRetries');
  const stop = $('#stopDownloads');
  const panel = dom.organizeProgressPanel;
  APP._organizeRunning = true;
  setOrganizationControlsDisabled(true);
  dom.btnCloseOrganize.disabled = dom.btnStartOrganize.disabled = true;
  dom.btnCancelOrganize.classList.add('hidden');
  dom.organizeReady.classList.add('hidden');
  panel.classList.remove('hidden');
  stop.classList.remove('hidden');
  let stopped = false, sent = 0;
  stop.onclick = () => { stopped = true; };
  const request = ({file,name}) => downloadBlob(file,name,60000);
  try {
    const rows = files.map(entry => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = '補下載 · ' + entry.name;
      button.onclick = () => {
        try { request(entry); button.textContent = '已再送出 · ' + entry.name; }
        catch { button.textContent = '送出失敗 · ' + entry.name; }
      };
      return button;
    });
    retries.replaceChildren(...rows);
    // Keep the first request inside the original user gesture.
    for (const entry of files) {
      if (stopped) break;
      try { request(entry); sent++; }
      catch { rows[sent].textContent = '送出失敗 · ' + entry.name; break; }
      setOrganizationProgress(sent,files.length,'已送出 '+sent+' / '+files.length+' 份下載要求',entry.name);
      if (sent < files.length) await new Promise(resolve=>setTimeout(resolve,400));
    }
  } finally {
    APP._organizeRunning = false;
    stop.onclick = null;
    stop.classList.add('hidden');
    $('#downloadReview').classList.remove('hidden');
    setOrganizationProgress(sent,files.length,(sent===files.length?'已送出': '已停止，已送出')+' '+sent+' / '+files.length+' 份下載要求',
      '請在瀏覽器下載紀錄核對檔案。若有攔截，請允許下載後補存缺少的影片。已送出的下載不會自動取消。');
    dom.btnCloseOrganize.disabled = dom.btnStartOrganize.disabled = false;
    dom.btnStartOrganize.dataset.state = 'done';
    dom.btnStartOrganize.textContent = '返回檢討';
    panel.scrollIntoView({block:'nearest'});
  }
}

function updateOrganizationDialog() {
  if (!dom.organizeDialog) return;
  const stats = organizationStats();
  const mode = selectedOrganizationMode();
  if (mode === 'rename' && dom.organizeActionMove.checked) {
    dom.organizeActionCopy.checked = true;
  }
  const action = mode === 'rename' ? 'copy' : selectedOrganizationAction();
  const directSupported = supportsWritableDirectories();
  const localDelivery = APP.delivery && downloadMode() === 'local';
  $('#downloadConsent').classList.toggle('hidden', !localDelivery);

  dom.organizeClassifiedCount.textContent = String(stats.classified);
  dom.organizeRejectedCount.textContent = String(stats.rejected);
  dom.organizeUnassignedCount.textContent = String(stats.unassigned);
  dom.organizeUnassignedNotice.classList.toggle('hidden', stats.unassigned === 0);
  dom.organizeActionGroup.classList.toggle('hidden', APP.delivery || mode !== 'folder');
  dom.organizeMoveNote.classList.toggle('hidden', mode !== 'folder' || action !== 'move');
  dom.organizeAccess.classList.remove('hidden');

  const moveAvailable = directSupported;
  dom.organizeActionMove.disabled = !moveAvailable;
  if (mode === 'folder' && action === 'move' && !moveAvailable) {
    dom.organizeActionCopy.checked = true;
  }

  const currentMode = selectedOrganizationMode();
  const currentAction = currentMode === 'rename' ? 'copy' : selectedOrganizationAction();
  const currentPlan = buildOrganizationPlan({ mode: currentMode, action: currentAction });
  if (APP.delivery) {
    renderDeliveryPlan(currentPlan);
    dom.organizeClassifiedCount.textContent = String(currentPlan.items.length);
  }
  const currentNeedsHandles = currentAction === 'move';
  const currentHandlesReady = organizationHandlesReady(currentPlan);
  const sourceHandlesReady = Boolean(APP.sourceDirectoryHandle) && currentHandlesReady;
  const hasOutput = Boolean(currentPlan.outputDirectoryHandle);
  const destinationName = currentPlan.outputDirectoryName || '尚未選擇';
  const sourceName = APP.sourceDirectoryName || '目前載入的影片';
  const writesBackToSource = hasOutput && APP._organizeOutputMatchesSource;
  const readyForDirect = directSupported && hasOutput &&
    (!currentNeedsHandles || sourceHandlesReady);

  dom.organizeAccess.classList.toggle('ready', readyForDirect && !writesBackToSource);
  dom.organizeAccess.classList.toggle('warning', !readyForDirect || writesBackToSource);
  if (!directSupported) {
    dom.organizeAccessText.textContent = localDelivery
      ? `將逐支下載 ${currentPlan.totalCopies} 份原片至瀏覽器的下載位置，無法自動分資料夾。多人同片會各存一份。瀏覽器可能詢問或攔截連續下載。`
      : isIOSLike()
      ? 'iPhone／iPad 無法選擇影片輸出資料夾；可先匯出不含影片的分類清單，或改用電腦版 Chrome／Edge。'
      : '目前環境無法選擇輸出資料夾；請用 Chrome／Edge 開啟 HTTPS 上線版或 localhost。分類清單不包含影片。';
  } else if (!hasOutput) {
    dom.organizeAccessText.textContent =
      '尚未選擇位置。可選桌面、其他硬碟或任一資料夾；複製不會寫入來源。';
  } else if (currentNeedsHandles && !sourceHandlesReady) {
    const missing = currentPlan.items.filter(({ tab }) =>
      !tab.fileHandle || !tab.parentDirectoryHandle
    ).length;
    dom.organizeAccessText.textContent =
      `輸出至「${destinationName}」。${missing} 支影片尚未核對原資料夾，不能安全移動。`;
  } else if (writesBackToSource) {
    dom.organizeAccessText.textContent =
      `請改選來源資料夾以外的位置，避免寫回原場次。`;
  } else if (currentMode === 'rename') {
    dom.organizeAccessText.textContent = stats.multiAssigned
      ? `輸出至「${destinationName}」；${stats.multiAssigned} 支多人影片會各保留一份改名副本。`
      : `輸出至「${destinationName}」；只在目的地建立改名副本。`;
  } else if (currentAction === 'move') {
    dom.organizeAccessText.textContent =
      `輸出至「${destinationName}」；完成全部副本與內容指紋驗證後，才從「${sourceName}」移除原片。`;
  } else {
    dom.organizeAccessText.textContent =
      `輸出至「${destinationName}」；來源「${sourceName}」只讀並保留，不會寫回原場次。`;
  }

  dom.btnGrantOrganizeAccess.textContent = hasOutput
    ? '更改輸出位置'
    : '選擇輸出位置';
  dom.btnGrantOrganizeAccess.classList.toggle(
    'hidden',
    !directSupported
  );
  dom.btnGrantOrganizeSourceAccess.textContent = '核對原資料夾';
  dom.btnGrantOrganizeSourceAccess.classList.toggle(
    'hidden',
    !directSupported || !currentNeedsHandles || sourceHandlesReady
  );
  const firstTarget = currentPlan.items[0]?.targets[0];
  const sampleRoster = firstTarget?.folderName || '學員';
  const previewRoot = hasOutput
    ? `${destinationName} / ${currentPlan.outputFolderName}`
    : `尚未選擇位置 / ${currentPlan.outputFolderName}`;
  dom.organizePreviewCode.textContent = !firstTarget ? '尚無符合條件的影片' : currentMode === 'folder'
    ? `${previewRoot} / ${sampleRoster} / ${firstTarget.fileName}`
    : `${previewRoot} / ${firstTarget.fileName}`;
  dom.organizeReadyText.textContent = currentMode === 'folder' && currentAction === 'copy'
    ? `來源：${sourceName}（只讀，原始影片保留）`
    : currentMode === 'rename'
      ? `來源：${sourceName}（只讀，原始影片保留）`
      : `來源：${sourceName}（驗證副本後才移除已分類原片）`;

  dom.btnStartOrganize.disabled =
    !currentPlan.items.length || writesBackToSource ||
    APP._organizationPreparing ||
    APP._organizeRunning ||
    (directSupported && !readyForDirect);
  if (localDelivery) {
    dom.btnStartOrganize.disabled ||= !$('#confirmDownloads').checked;
    dom.btnStartOrganize.textContent = '一次下載 ' + currentPlan.totalCopies + ' 份影片';
    $('#listOnly').disabled = !currentPlan.totalCopies;
    dom.organizePreviewCode.textContent = deliveryDownloads(currentPlan)[0]?.name || '尚無符合條件的影片';
    dom.organizeReadyText.textContent = '本機原片直接另存，不上傳、不壓縮。請核對下載紀錄。';
  } else if (!directSupported) {
    dom.organizePreviewCode.textContent = APP.delivery ? 'LineUp_交片清單.csv' : 'LineUp_場次分類.csv';
    dom.btnStartOrganize.textContent = APP.delivery ? '匯出交片清單（不含影片）' : '匯出分類清單（不含影片）';
  } else if (!hasOutput) {
    dom.btnStartOrganize.textContent = '請先選擇輸出位置';
  } else if (currentNeedsHandles && !sourceHandlesReady) {
    dom.btnStartOrganize.textContent = '請先核對原資料夾';
  } else if (currentMode === 'rename') {
    dom.btnStartOrganize.textContent =
      `建立 ${currentPlan.totalCopies} 份改名副本到「${destinationName}」`;
  } else if (currentAction === 'move') {
    dom.btnStartOrganize.textContent =
      `確認移動 ${stats.classified} 支到「${destinationName}」`;
  } else {
    dom.btnStartOrganize.textContent =
      `建立 ${currentPlan.totalCopies} 份副本到「${destinationName}」`;
  }
}

function clearOrganizationOutputDirectory() {
  APP.organizationOutputDirectoryHandle = null;
  APP.organizationOutputDirectoryName = '';
  APP._organizeOutputMatchesSource = false;
}

async function refreshOrganizationOutputRelationship() {
  APP._organizeOutputMatchesSource = false;
  const output = APP.organizationOutputDirectoryHandle;
  const source = APP.sourceDirectoryHandle;
  if (!output || !source || typeof output.isSameEntry !== 'function') return false;
  try {
    APP._organizeOutputMatchesSource = await output.isSameEntry(source) ||
      (typeof source.resolve === 'function' && await source.resolve(output) !== null);
  } catch {
    APP._organizeOutputMatchesSource = true;
  }
  return APP._organizeOutputMatchesSource;
}

function openOrganizationDialog(delivery = false) {
  if (!APP.tabs.length || !dom.organizeDialog) return;
  APP.delivery = delivery === true;
  $('#confirmDownloads').checked = false;
  $('#downloadRetries').replaceChildren();
  $('#downloadReview').open = false;
  $('#downloadReview').classList.add('hidden');
  dom.video.pause();
  $('#organizeDialogTitle').textContent = APP.delivery ? '交付學員' : '整理母檔';
  $('#organizeKind').textContent = APP.delivery ? 'DELIVERY' : 'ARCHIVE';
  $('#modeField').classList.toggle('hidden',APP.delivery);
  $('#deliveryPanel').classList.toggle('hidden',!APP.delivery);
  $('#finderExport').classList.toggle('hidden', !APP.delivery || !supportsFinderExport());
  $('#finderStatus').textContent = '';
  $('#countTitle').textContent = APP.delivery ? '待交付' : '可整理';
  $('#rejectTitle').textContent = APP.delivery ? '排除淘汰' : '其中淘汰';
  const select = $('#recipient');
  select.replaceChildren();
  ['全體學員',...uniqueRosterFolderNames()].forEach((name,i)=>{
    const option = document.createElement('option');
    option.textContent=name; option.value=i ? String(i-1) : 'all';
    select.appendChild(option);
  });
  clearOrganizationOutputDirectory();
  APP._organizeOutputToken = organizationRunKey();
  APP.lastOrganizationReport = null;
  dom.organizeModeFolder.checked = true;
  dom.organizeActionCopy.checked = true;
  dom.organizeReady.classList.remove('hidden');
  dom.organizeProgressPanel.classList.add('hidden');
  dom.btnCancelOrganize.classList.remove('hidden');
  dom.btnStartOrganize.dataset.state = 'ready';
  APP._organizeRunning = false;
  APP._organizationPreparing = false;
  setOrganizationControlsDisabled(false);
  dom.btnCloseOrganize.disabled = false;
  updateOrganizationDialog();
  if (!dom.organizeDialog.open) dom.organizeDialog.showModal();
  requestAnimationFrame(() => (APP.delivery ? $('#recipient') : dom.organizeModeFolder).focus({ preventScroll:true }));
}

async function resetSessionAfterOrganization({alreadySaved = false} = {}) {
  stopPlayTracker();
  cancelMediaInteractionState();
  try {
    if (!alreadySaved) await flushSessionPersistence();
  } catch {
    // Organized destination aliases were already persisted before any source removal.
  }
  ++APP._loadGeneration;
  dom.video.pause();
  dom.video.removeAttribute('src');
  dom.video.load();
  APP.tabs.forEach((tab) => {
    clearTimeout(APP._persistTimers.get(tab.id));
    releaseTabMemory(tab);
  });
  APP._persistTimers.clear();
  APP.history.length = 0;
  APP.tabs = [];
  APP.activeTabId = null;
  APP.sourceDirectoryHandle = null;
  APP.sourceDirectoryName = '';
  clearOrganizationOutputDirectory();
  APP.currentStroke = [];
  APP.pendingAnglePoints = [];
  APP.isDrawing = false;
  APP.isPlaying = false;
  dom.workspace.classList.add('hidden');
  dom.landing.classList.remove('hidden');
  renderTabs();
  renderSession();
  updateStageInteraction();
}

async function closeOrganizationDialog() {
  if (
    APP._organizationPickerOpen ||
    APP._organizationPreparing ||
    APP._organizeRunning ||
    !dom.organizeDialog?.open
  ) return;
  const shouldResetSession = Boolean(APP.lastOrganizationReport?.sessionResetRequired);
  dom.organizeDialog.close();
  $('#downloadRetries').replaceChildren();
  document.body?.appendChild(dom.toast);
  APP.delivery = false;
  APP._organizeOutputToken = '';
  clearOrganizationOutputDirectory();
  APP.lastOrganizationReport = null;
  if (shouldResetSession) {
    await resetSessionAfterOrganization();
    dom.btnOpenSession?.focus({ preventScroll: true });
    return;
  }
  dom.btnOrganize?.focus({ preventScroll: true });
}

function pathInsideRoot(path, rootName) {
  const normalized = normalizeRelativePath(path);
  const prefix = `${normalizeRelativePath(rootName)}/`;
  return normalized.toLocaleLowerCase().startsWith(prefix.toLocaleLowerCase())
    ? normalized.slice(prefix.length)
    : normalized;
}

async function rebindSessionDirectory(rootDirectoryHandle) {
  const sources = await collectDirectoryVideoSources(rootDirectoryHandle);
  const byPath = new Map();
  const bySignature = new Map();
  sources.forEach((source) => {
    const pathKey = normalizeRelativePath(source.relativeFromRoot).toLocaleLowerCase();
    byPath.set(pathKey, source);
    const signature = `${source.file.name}::${source.file.size}::${source.file.lastModified}`;
    const matches = bySignature.get(signature) || [];
    matches.push(source);
    bySignature.set(signature, matches);
  });

  const matches = new Map();
  for (const tab of APP.tabs) {
    const relativeFromRoot = pathInsideRoot(
      tab.relativeFromRoot || tab.relativePath,
      rootDirectoryHandle.name
    );
    let source = byPath.get(relativeFromRoot.toLocaleLowerCase()) || null;
    if (
      source &&
      (source.file.size !== tab.file.size ||
        source.file.lastModified !== tab.file.lastModified)
    ) {
      source = null;
    }
    if (!source) {
      const signature = `${tab.file.name}::${tab.file.size}::${tab.file.lastModified}`;
      const candidates = bySignature.get(signature) || [];
      if (candidates.length === 1) [source] = candidates;
    }
    if (source && tab.fileHandle) {
      const sameEntry = typeof tab.fileHandle.isSameEntry === 'function' &&
        await tab.fileHandle.isSameEntry(source.fileHandle);
      if (!sameEntry) source = null;
    } else if (source) {
      const originalFingerprint = await fileContentFingerprint(tab.file);
      const candidateFingerprint = await fileContentFingerprint(source.file);
      if (originalFingerprint !== candidateFingerprint) source = null;
    }
    if (source) matches.set(tab, source);
  }

  APP.sourceDirectoryHandle = rootDirectoryHandle;
  APP.sourceDirectoryName = rootDirectoryHandle.name;
  for (const tab of APP.tabs) {
    const source = matches.get(tab);
    if (!source) {
      tab.fileHandle = null;
      tab.parentDirectoryHandle = null;
      tab.rootDirectoryHandle = null;
      continue;
    }
    const oldKey = tab.key;
    tab.file = source.file;
    tab.fileHandle = source.fileHandle;
    tab.parentDirectoryHandle = source.parentDirectoryHandle;
    tab.rootDirectoryHandle = rootDirectoryHandle;
    tab.relativeFromRoot = source.relativeFromRoot;
    tab.relativePath = source.relativePath;
    tab.sourceName = source.file.name;
    tab.fileName = source.file.name;
    tab.key = fileKey(source.file, source.relativePath);
    if (tab.id === APP.activeTabId) {
      tab.currentTime = Number(dom.video.currentTime) || tab.currentTime;
    }
    const migrated = await migratePersistedRecord(oldKey, serializableTab(tab));
    if (!migrated) throw new Error(`無法保存「${tab.fileName}」的資料夾識別資料`);
    dom.autosaveStatus.lastChild.textContent = ' 已自動儲存';
  }
  return new Set(matches.keys());
}

async function chooseOrganizationOutputDirectory() {
  if (!supportsWritableDirectories() || APP._organizationPickerOpen) return false;
  APP._organizationPickerOpen = true;
  try {
    dom.organizeAccessText.textContent = '正在選擇影片輸出位置…';
    const outputDirectoryHandle = await window.showDirectoryPicker({
      id: 'lineup-output',
      mode: 'readwrite',
    });
    if (!await requestDirectoryWritePermission(outputDirectoryHandle)) {
      throw new Error('未取得輸出位置寫入權限');
    }
    APP.organizationOutputDirectoryHandle = outputDirectoryHandle;
    APP.organizationOutputDirectoryName = outputDirectoryHandle.name;
    APP._organizeOutputToken = organizationRunKey();
    const writesBackToSource = await refreshOrganizationOutputRelationship();
    updateOrganizationDialog();
    showToast(writesBackToSource
      ? '目前輸出位置就是原場次，會寫回來源磁碟。'
      : `已選擇輸出位置：${outputDirectoryHandle.name}`);
    return true;
  } catch (error) {
    if (['SecurityError', 'NotSupportedError'].includes(error?.name)) {
      APP._writableDirectoryUnavailable = true;
      showBrowserAdvice();
    }
    if (error?.name !== 'AbortError') {
      showToast(`無法選擇輸出位置：${error.message}`, 4500);
    }
    updateOrganizationDialog();
    return false;
  } finally {
    APP._organizationPickerOpen = false;
  }
}

async function grantOrganizationSourceAccess() {
  if (!supportsWritableDirectories() || APP._organizationPickerOpen) return false;
  APP._organizationPickerOpen = true;
  try {
    dom.organizeAccessText.textContent = '正在核對原場次資料夾…';
    const rootDirectoryHandle = await window.showDirectoryPicker({
      id: 'lineup-session',
      mode: 'readwrite',
    });
    const permissionGranted = await requestDirectoryWritePermission(rootDirectoryHandle);
    if (!permissionGranted) throw new Error('未取得原資料夾修改權限');
    const matchedTabs = await rebindSessionDirectory(rootDirectoryHandle);
    await refreshOrganizationOutputRelationship();
    updateOrganizationDialog();
    const plan = buildOrganizationPlan();
    const matchedOrganized = plan.items.filter(({ tab }) => matchedTabs.has(tab)).length;
    if (matchedOrganized < plan.items.length) {
      showToast(`只對上 ${matchedOrganized}/${plan.items.length} 支待整理影片，尚未啟用移動。`, 4500);
      return false;
    }
    showToast(`已核對 ${matchedOrganized} 支待整理原始影片。`);
    return true;
  } catch (error) {
    if (['SecurityError', 'NotSupportedError'].includes(error?.name)) {
      APP._writableDirectoryUnavailable = true;
      showBrowserAdvice();
    }
    if (error?.name !== 'AbortError') {
      showToast(`無法核對原資料夾：${error.message}`, 4500);
    }
    updateOrganizationDialog();
    return false;
  } finally {
    APP._organizationPickerOpen = false;
  }
}

async function directoryEntryNames(directoryHandle, cache) {
  if (cache.has(directoryHandle)) return cache.get(directoryHandle);
  const names = new Set();
  for await (const [name] of directoryHandle.entries()) names.add(name.toLocaleLowerCase());
  cache.set(directoryHandle, names);
  return names;
}

async function createUniqueDirectory(parentDirectoryHandle, preferredName) {
  const preferred = sanitizePathSegment(preferredName, 'LineUp_分類');
  for (let suffix = 1; suffix <= 999; suffix += 1) {
    const names = new Set();
    for await (const [name] of parentDirectoryHandle.entries()) {
      names.add(name.toLocaleLowerCase());
    }
    const name = suffix === 1 ? preferred : `${preferred} (${suffix})`;
    if (names.has(name.toLocaleLowerCase())) continue;
    const handle = await parentDirectoryHandle.getDirectoryHandle(name, { create: true });
    let empty = true;
    for await (const _entry of handle.entries()) {
      empty = false;
      break;
    }
    if (empty) return { name, handle };
  }
  throw new Error('無法建立全新的整理資料夾');
}

async function createUniqueFileHandle(directoryHandle, preferredName, nameCache) {
  const names = await directoryEntryNames(directoryHandle, nameCache);
  const { base, extension } = splitOutputFileName(preferredName);
  let name = `${base}${extension}`;
  let suffix = 2;
  while (names.has(name.toLocaleLowerCase())) {
    name = `${base} (${suffix})${extension}`;
    suffix += 1;
  }
  names.add(name.toLocaleLowerCase());
  return {
    name,
    handle: await directoryHandle.getFileHandle(name, { create: true }),
  };
}

async function verifiedSourceFile(tab, requireHandle = false) {
  if (!tab.fileHandle) {
    if (requireHandle) throw new Error(`「${tab.fileName}」沒有原資料夾權限`);
    return tab.file;
  }
  if (requireHandle && typeof tab.fileHandle.remove !== 'function') {
    throw new Error('此瀏覽器版本不支援安全搬移；請改用複製模式');
  }
  const current = await tab.fileHandle.getFile();
  if (
    current.size !== tab.file.size ||
    current.lastModified !== tab.file.lastModified
  ) {
    throw new Error(`「${tab.fileName}」已在外部被修改，原檔未動`);
  }
  return current;
}

async function copyFileVerified(sourceFile, directoryHandle, preferredName, nameCache) {
  const destination = await createUniqueFileHandle(
    directoryHandle,
    preferredName,
    nameCache
  );
  let writable;
  try {
    writable = await destination.handle.createWritable();
    await sourceFile.stream().pipeTo(writable);
    const copiedFile = await destination.handle.getFile();
    if (copiedFile.size !== sourceFile.size) {
      throw new Error(`「${destination.name}」複製後大小不一致`);
    }
    return { ...destination, file: copiedFile, directoryHandle };
  } catch (error) {
    try {
      if (writable && typeof writable.abort === 'function') await writable.abort();
    } catch {
      // A completed or already-aborted stream can reject abort().
    }
    // Leave a failed partial file inside this run's unique output folder.
    // Removing by name could delete a concurrently replaced entry.
    throw error;
  }
}

async function fileContentFingerprint(file, onProgress = null) {
  if (!crypto.subtle) throw new Error('此瀏覽器無法執行安全內容驗證');
  const chunkSize = 8 * 1024 * 1024;
  const chunkDigests = [];
  const totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));
  for (let offset = 0; offset < file.size; offset += chunkSize) {
    const chunk = await file.slice(offset, Math.min(file.size, offset + chunkSize)).arrayBuffer();
    chunkDigests.push(new Uint8Array(await crypto.subtle.digest('SHA-256', chunk)));
    onProgress?.(chunkDigests.length, totalChunks);
  }
  if (!chunkDigests.length) {
    chunkDigests.push(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array())));
    onProgress?.(1, 1);
  }

  const fingerprintInput = new Uint8Array(16 + (chunkDigests.length * 32));
  const header = new DataView(fingerprintInput.buffer, 0, 16);
  header.setBigUint64(0, BigInt(file.size));
  header.setBigUint64(8, BigInt(chunkDigests.length));
  chunkDigests.forEach((digest, index) => {
    fingerprintInput.set(digest, 16 + (index * 32));
  });
  const fingerprint = new Uint8Array(
    await crypto.subtle.digest('SHA-256', fingerprintInput)
  );
  return [...fingerprint]
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('');
}

function outputRelativePath(tab, destinationName, {
  mode,
  outputFolderName = '',
  folderName = '',
} = {}) {
  if (mode === 'folder') {
    return normalizeRelativePath(
      `${outputFolderName}/${folderName}/${destinationName}`
    );
  }
  return normalizeRelativePath(`${outputFolderName}/${destinationName}`);
}

async function persistOrganizedCopyState(tab, destination) {
  const tabState = serializableTab(tab);
  const payload = {
    ...tabState,
    key: fileKey(destination.file, destination.relativePath),
    fileName: destination.name,
    relativePath: destination.relativePath,
    fileSize: destination.file.size,
    lastModified: destination.file.lastModified,
    assignments: Number.isInteger(destination.assignmentIndex)
      ? [destination.assignmentIndex]
      : [],
    rejected: Boolean(destination.rejected),
    organizedFrom: tab.relativePath,
  };
  if (!await putPersistedRecord(payload)) {
    throw new Error(`無法保存「${destination.name}」的分類狀態`);
  }
}

async function persistOrganizationJournal(report, stage) {
  const journal = {
    key: `organization::${report.startedAt}`,
    type: 'organization',
    stage,
    mode: report.mode,
    action: report.action,
    outputDirectoryName: report.outputDirectoryName,
    outputFolderName: report.outputFolderName,
    copiedFiles: report.copiedFiles,
    removedSources: report.removedSources,
    errors: [...report.errors],
    items: report.items.map((item) => ({ ...item })),
    updatedAt: new Date().toISOString(),
  };
  return putPersistedRecord(journal);
}

async function persistOrganizationJournalWithRetry(report, stage) {
  for (const delay of [0, 120, 360]) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    try {
      if (await persistOrganizationJournal(report, stage)) return true;
    } catch {
      // A closed or unavailable IndexedDB must fail safely before more source removals.
    }
  }
  return false;
}

async function verifyDestinationCopies(item) {
  for (const copy of item.copies) {
    const currentHandle = await copy.directoryHandle.getFileHandle(copy.name);
    if (
      typeof copy.handle.isSameEntry !== 'function' ||
      !await copy.handle.isSameEntry(currentHandle)
    ) {
      throw new Error(`目的檔「${copy.name}」已被替換`);
    }
    const currentFile = await currentHandle.getFile();
    if (
      currentFile.size !== copy.file.size ||
      currentFile.lastModified !== copy.file.lastModified
    ) {
      throw new Error(`目的檔「${copy.name}」已被修改`);
    }
    const destinationFingerprint = await fileContentFingerprint(
      currentFile,
      (current, total) => {
        dom.organizeProgressDetail.textContent =
          `核對副本 ${copy.name} · ${current}/${total}`;
      }
    );
    if (destinationFingerprint !== item.originalFingerprint) {
      throw new Error(`目的檔「${copy.name}」內容驗證失敗`);
    }
  }
}

async function verifyDestinationEntriesCurrent(item) {
  for (const copy of item.copies) {
    const currentHandle = await copy.directoryHandle.getFileHandle(copy.name);
    if (
      typeof copy.handle.isSameEntry !== 'function' ||
      !await copy.handle.isSameEntry(currentHandle)
    ) {
      throw new Error(`目的檔「${copy.name}」已被替換`);
    }
    const currentFile = await currentHandle.getFile();
    if (
      currentFile.size !== copy.file.size ||
      currentFile.lastModified !== copy.file.lastModified
    ) {
      throw new Error(`目的檔「${copy.name}」已被修改`);
    }
  }
}

async function verifyAndRemoveOriginal(item) {
  const { tab, originalFile, originalHandle, originalParentHandle, originalName } = item;
  if (!originalHandle || !originalParentHandle) {
    throw new Error(`「${tab.fileName}」缺少原始檔案權限`);
  }
  const currentHandle = await originalParentHandle.getFileHandle(originalName);
  if (
    typeof originalHandle.isSameEntry !== 'function' ||
    !await originalHandle.isSameEntry(currentHandle)
  ) {
    throw new Error(`「${tab.fileName}」的原始檔案已被替換`);
  }
  const currentFile = await currentHandle.getFile();
  if (
    currentFile.size !== originalFile.size ||
    currentFile.lastModified !== originalFile.lastModified
  ) {
    throw new Error(`「${tab.fileName}」已在外部被修改`);
  }
  const currentFingerprint = await fileContentFingerprint(
    currentFile,
    (current, total) => {
      dom.organizeProgressDetail.textContent =
        `再次核對原片 ${tab.fileName} · ${current}/${total}`;
    }
  );
  if (currentFingerprint !== item.originalFingerprint) {
    throw new Error(`「${tab.fileName}」內容已在外部被修改`);
  }

  const finalHandle = await originalParentHandle.getFileHandle(originalName);
  if (
    typeof originalHandle.isSameEntry !== 'function' ||
    !await originalHandle.isSameEntry(finalHandle)
  ) {
    throw new Error(`「${tab.fileName}」在驗證期間被替換`);
  }
  const finalFile = await finalHandle.getFile();
  if (
    finalFile.size !== originalFile.size ||
    finalFile.lastModified !== originalFile.lastModified
  ) {
    throw new Error(`「${tab.fileName}」在驗證期間被修改`);
  }
  await verifyDestinationEntriesCurrent(item);
  if (typeof finalHandle.remove !== 'function') {
    throw new Error('此瀏覽器版本不支援安全搬移；原片未由 LineUp 移除');
  }
  await finalHandle.remove();
}

async function waitForVideoFileRelease() {
  await new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    dom.video.addEventListener('emptied', finish, { once: true });
    setTimeout(finish, 250);
  });
}

async function removeOriginalWithRetry(item) {
  const delays = [0, 180, 520];
  let lastError;
  for (const delay of delays) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    try {
      await verifyDestinationCopies(item);
      await verifyAndRemoveOriginal(item);
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error(`無法移動「${item.tab.fileName}」`);
}

function setOrganizationProgress(current, total, title, detail = '') {
  const maximum = Math.max(1, total);
  const value = clamp(Number(current) || 0, 0, maximum);
  const percent = Math.round((value / maximum) * 100);
  dom.organizeProgress.max = maximum;
  dom.organizeProgress.value = value;
  dom.organizeProgress.textContent = `${percent}%`;
  dom.organizeProgressPercent.textContent = `${percent}%`;
  dom.organizeProgressTitle.textContent = title;
  dom.organizeProgressDetail.textContent = detail;
}

function setOrganizationControlsDisabled(disabled) {
  [
    $('#recipient'), $('#confirmDownloads'), $('#listOnly'), $('#exportFinder'), $('#helperHow'),
    dom.organizeModeFolder,
    dom.organizeModeRename,
    dom.organizeActionCopy,
    dom.organizeActionMove,
    dom.btnReviewUnassigned,
    dom.btnGrantOrganizeAccess,
    dom.btnGrantOrganizeSourceAccess,
    dom.btnCancelOrganize,
  ].forEach((control) => {
    if (control) control.disabled = Boolean(disabled);
  });
}

async function performOrganization(plan) {
  const requiresHandles = plan.action === 'move';
  const report = {
    mode: plan.mode,
    action: plan.action,
    startedAt: new Date().toISOString(),
    outputDirectoryName: plan.outputDirectoryName,
    outputFolderName: '',
    copiedFiles: 0,
    removedSources: 0,
    retainedSources: 0,
    unassigned: plan.unassignedCount,
    errors: [],
    items: [],
    sessionResetRequired: false,
  };
  APP._activeOrganizationReport = report;
  const deleteCount = plan.items.filter((item) => item.deleteSource).length;
  const totalSteps = plan.totalCopies + deleteCount;
  const nameCache = new Map();
  let completed = 0;

  setOrganizationProgress(0, totalSteps, '正在檢查原始影片', '不會覆寫任何既有檔案');
  for (const item of plan.items) {
    try {
      const sourceFile = await verifiedSourceFile(item.tab, requiresHandles);
      Object.assign(item, {
        sourceFile,
        originalFile: sourceFile,
        originalHandle: item.tab.fileHandle,
        originalParentHandle: item.tab.parentDirectoryHandle,
        originalName: item.tab.sourceName || item.tab.fileName,
      });
      if (requiresHandles) {
        item.originalFingerprint = await fileContentFingerprint(
          sourceFile,
          (current, total) => {
            dom.organizeProgressTitle.textContent = '正在建立安全內容指紋';
            dom.organizeProgressDetail.textContent =
              `${item.tab.fileName} · ${current}/${total}`;
          }
        );
      }
    } catch (error) {
      report.errors.push(error.message);
    }
  }
  if (report.errors.length) {
    report.retainedSources = plan.items.length;
    report.finishedAt = new Date().toISOString();
    return report;
  }

  let outputRoot;
  try {
    if (!plan.outputDirectoryHandle) throw new Error('尚未選擇輸出位置');
    outputRoot = await createUniqueDirectory(
      plan.outputDirectoryHandle,
      plan.outputFolderName
    );
    report.outputFolderName = outputRoot.name;
  } catch (error) {
    report.errors.push(error.message || '無法建立整理資料夾');
    report.retainedSources = plan.items.length;
    report.finishedAt = new Date().toISOString();
    return report;
  }

  const folderHandles = new Map();
  try {
    for (const item of plan.items) {
      item.reportEntry = {
        source: item.tab.relativePath,
        outputs: [],
        sourceRemoved: false,
      };
      report.items.push(item.reportEntry);

      for (const target of item.targets) {
        let directoryHandle = outputRoot.handle;
        if (plan.mode === 'folder') {
          if (!folderHandles.has(target.folderName)) {
            folderHandles.set(
              target.folderName,
              await outputRoot.handle.getDirectoryHandle(target.folderName, { create: true })
            );
          }
          directoryHandle = folderHandles.get(target.folderName);
        }

        setOrganizationProgress(
          completed,
          totalSteps,
          '正在建立整理副本',
          `${item.tab.fileName} → ${target.folderName || target.fileName}`
        );
        const copied = await copyFileVerified(
          item.sourceFile,
          directoryHandle,
          target.fileName,
          nameCache
        );
        copied.relativePath = outputRelativePath(item.tab, copied.name, {
          mode: plan.mode,
          outputFolderName: outputRoot?.name,
          folderName: target.folderName,
        });
        copied.assignmentIndex = target.assignmentIndex;
        copied.rejected = target.rejected;
        item.copies.push(copied);
        item.reportEntry.outputs.push(copied.relativePath);
        report.copiedFiles += 1;
        completed += 1;
        setOrganizationProgress(
          completed,
          totalSteps,
          '正在建立整理副本',
          `已驗證 ${copied.name}`
        );
      }
    }
  } catch (error) {
    report.errors.push(error.message || '複製影片時發生錯誤');
    report.retainedSources = plan.items.length;
    report.finishedAt = new Date().toISOString();
    return report;
  }

  try {
    for (const item of plan.items) {
      for (const copy of item.copies) {
        await persistOrganizedCopyState(item.tab, copy);
      }
    }
  } catch (error) {
    report.errors.push(error.message || '無法保存整理後的分類狀態');
    report.retainedSources = plan.items.length;
    report.finishedAt = new Date().toISOString();
    return report;
  }

  const itemsToDelete = plan.items.filter((item) => item.deleteSource);
  if (!itemsToDelete.length) {
    report.retainedSources = plan.items.length;
    report.finishedAt = new Date().toISOString();
    return report;
  }

  if (!await persistOrganizationJournalWithRetry(report, 'copied')) {
    report.errors.push('無法建立安全搬移紀錄；LineUp 未移除任何原始影片');
    report.retainedSources = itemsToDelete.length;
    report.finishedAt = new Date().toISOString();
    return report;
  }

  if (itemsToDelete.length) {
    const activeId = APP.activeTabId;
    stopPlayTracker();
    cancelMediaInteractionState();
    releasePreload();
    dom.video.pause();
    dom.video.removeAttribute('src');
    dom.video.load();
    APP.tabs.forEach(releaseTabMemory);
    APP.activeTabId = null;
    await waitForVideoFileRelease();

    for (let index = 0; index < itemsToDelete.length; index += 1) {
      const item = itemsToDelete[index];
      setOrganizationProgress(
        completed,
        totalSteps,
        '正在安全移動原片',
        item.tab.fileName
      );
      try {
        await removeOriginalWithRetry(item);
        report.removedSources += 1;
        report.sessionResetRequired = true;
        if (item.reportEntry) item.reportEntry.sourceRemoved = true;

        if (!await persistOrganizationJournalWithRetry(report, 'moving')) {
          report.errors.push('搬移紀錄無法繼續寫入；已停止移除其餘原片');
          report.retainedSources += itemsToDelete.length - index - 1;
          completed += 1;
          break;
        }
      } catch (error) {
        report.errors.push(`${item.tab.fileName}：${error.message}`);
        report.retainedSources += 1;
      }
      completed += 1;
      setOrganizationProgress(
        completed,
        totalSteps,
        '正在安全移動原片',
        item.tab.fileName
      );
    }

    if (!report.sessionResetRequired &&
        activeId &&
        APP.tabs.some((tab) => tab.id === activeId)) {
      await activateTab(activeId);
    }
  }

  report.finishedAt = new Date().toISOString();
  if (!await persistOrganizationJournalWithRetry(report, 'complete')) {
    report.errors.push('搬移已完成，但安全紀錄無法更新；請保留整理資料夾並檢查內容');
  }
  return report;
}

function finishOrganizationUI(report) {
  APP._organizeRunning = false;
  APP._activeOrganizationReport = null;
  setOrganizationControlsDisabled(true);
  APP.lastOrganizationReport = report;
  const hasErrors = report.errors.length > 0;
  const keptMessage = report.action === 'move'
    ? report.retainedSources
      ? `；${report.retainedSources} 支來源未由 LineUp 移除，請檢查原場次`
      : ''
    : '；來源影片保留';
  const outputMessage = report.outputFolderName
    ? `；已在 ${report.outputDirectoryName || '輸出位置'} 建立 ${report.outputFolderName}`
    : '';
  const actionMessage = report.action === 'move'
    ? `已搬移 ${report.removedSources || 0} 支影片`
    : `完成 ${report.copiedFiles || 0} 份副本`;
  const resetMessage = report.sessionResetRequired
    ? hasErrors
      ? '；按「完成」後請分別檢查原場次與新整理資料夾'
      : report.unassigned
        ? '；按「完成」後請開啟新整理資料夾，未標記片仍在原處'
        : '；按「完成」後請開啟新的整理資料夾'
    : '';
  setOrganizationProgress(
    1,
    1,
    hasErrors ? '整理停止，請檢查原場次' : '影片整理完成',
    `${actionMessage}${outputMessage}${keptMessage}` +
      (report.unassigned ? `；${report.unassigned} 支未標記未處理` : '') +
      resetMessage
  );
  if (hasErrors) {
    dom.organizeProgressDetail.textContent += `。${report.errors[0]}`;
  }
  dom.btnCancelOrganize.classList.add('hidden');
  dom.btnStartOrganize.disabled = false;
  dom.btnStartOrganize.dataset.state = 'done';
  dom.btnStartOrganize.textContent = '完成';
  if (!report.sessionResetRequired) {
    renderSession();
    updateActiveUI();
  }
  showToast(
    hasErrors ? '整理已停止在安全狀態；請依畫面提示檢查輸出。' : '影片已整理完成。',
    4500
  );
}

async function startOrganization() {
  if (dom.btnStartOrganize.dataset.state === 'done') {
    closeOrganizationDialog();
    return;
  }
  if (APP._organizationPreparing || APP._organizeRunning) return;
  if (APP._organizationPickerOpen) {
    showToast('請先完成資料夾選擇。');
    return;
  }
  if (['checking', 'preparing', 'applying'].includes(dom.btnOffline.dataset.state)) {
    showToast('版本更新完成後再整理影片。');
    return;
  }

  if (APP.delivery && downloadMode() === 'local') {
    await deliverLocalFiles(buildOrganizationPlan());
    return;
  }

  APP._organizationPreparing = true;
  setOrganizationControlsDisabled(true);
  dom.btnStartOrganize.disabled = true;
  dom.btnCloseOrganize.disabled = true;
  try {
    saveActiveTabState(true);
    try {
      await flushSessionPersistence();
    } catch {
      showToast('無法保存目前分類狀態；整理尚未開始。', 4500);
      return;
    }
    const plan = buildOrganizationPlan();
    if (!plan.items.length) {
      showToast('請先把影片標給學員或標為淘汰。');
      return;
    }
    if (!supportsWritableDirectories()) {
      if (plan.delivery) exportDeliveryList(plan);
      else exportCSV();
      finishOrganizationFallback(
        '分類清單已匯出',
        '此預覽環境無法直接寫入資料夾；請用電腦版 Chrome／Edge 開啟上線版或 localhost 後整理。'
      );
      return;
    }

    if (!plan.outputDirectoryHandle) {
      showToast('請先選擇桌面、其他硬碟或任一輸出資料夾。', 4500);
      updateOrganizationDialog();
      return;
    }
    if (await refreshOrganizationOutputRelationship()) {
      showToast('請改選原場次以外的輸出位置。'); return;
    }
    if (!await requestDirectoryWritePermission(plan.outputDirectoryHandle)) {
      showToast('沒有取得輸出位置寫入權限；來源影片未變更。', 4500);
      updateOrganizationDialog();
      return;
    }

    const needsHandles = plan.action === 'move';
    if (needsHandles &&
        (!APP.sourceDirectoryHandle || !organizationHandlesReady(plan))) {
      showToast('請先按「核對原資料夾」，確認移動來源。', 4500);
      updateOrganizationDialog();
      return;
    }
    if (needsHandles) {
      if (!await requestDirectoryWritePermission(APP.sourceDirectoryHandle)) {
        showToast('沒有取得原資料夾修改權限；原始影片未變更。', 4500);
        return;
      }
      if (!organizationHandlesReady(plan)) {
        showToast('仍有影片無法對上原資料夾；請改用複製，或重新核對來源。', 4500);
        updateOrganizationDialog();
        return;
      }
    }

    APP._organizationPreparing = false;
    APP._organizeRunning = true;
    dom.organizeReady.classList.add('hidden');
    dom.organizeProgressPanel.classList.remove('hidden');
    dom.btnCancelOrganize.classList.add('hidden');
    try {
      const report = await performOrganization(plan);
      finishOrganizationUI(report);
    } catch (error) {
      const activeReport = APP._activeOrganizationReport;
      finishOrganizationUI(activeReport
        ? {
          ...activeReport,
          retainedSources: Math.max(
            activeReport.retainedSources || 0,
            Math.max(0, plan.items.length - (activeReport.removedSources || 0))
          ),
          sessionResetRequired: Boolean(
            activeReport.sessionResetRequired || activeReport.removedSources
          ),
          errors: [
            ...activeReport.errors,
            error.message || '整理影片時發生錯誤',
          ],
        }
        : {
          mode: plan.mode,
          action: plan.action,
          copiedFiles: 0,
          removedSources: 0,
          retainedSources: plan.items.length,
          unassigned: plan.unassignedCount,
          outputDirectoryName: plan.outputDirectoryName,
          outputFolderName: '',
          sessionResetRequired: false,
          errors: [error.message || '整理影片時發生錯誤'],
        });
    }
  } finally {
    APP._organizationPreparing = false;
    if (!APP._organizeRunning) {
      dom.btnCloseOrganize.disabled = false;
      if (dom.btnStartOrganize.dataset.state !== 'done') {
        setOrganizationControlsDisabled(false);
        updateOrganizationDialog();
      }
    }
  }
}

function finishOrganizationFallback(title, detail) {
  setOrganizationControlsDisabled(true);
  dom.organizeReady.classList.add('hidden');
  dom.organizeProgressPanel.classList.remove('hidden');
  setOrganizationProgress(1, 1, title, detail);
  dom.btnCancelOrganize.classList.add('hidden');
  dom.btnStartOrganize.disabled = false;
  dom.btnStartOrganize.dataset.state = 'done';
  dom.btnStartOrganize.textContent = '完成';
}

function snapshotDimensions(sourceWidth, sourceHeight) {
  const scale = Math.min(
    1,
    MAX_SNAPSHOT_EDGE / Math.max(sourceWidth, sourceHeight),
    Math.sqrt(MAX_SNAPSHOT_PIXELS / (sourceWidth * sourceHeight))
  );
  return {
    width: Math.max(1, Math.floor(sourceWidth * scale)),
    height: Math.max(1, Math.floor(sourceHeight * scale)),
  };
}

function canvasToBlob(canvas, type = 'image/png') {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Snapshot encoding failed'));
    }, type);
  });
}

async function exportSnapshot() {
  const tab = getActiveTab();
  if (
    !tab
    || !dom.video.videoWidth
    || dom.video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
    || APP._snapshotPending
  ) return;
  if (dom.video.seeking || APP._timelinePendingTime !== null) {
    showToast('影片仍在定位影格，完成後再儲存快照。');
    return;
  }

  APP._snapshotPending = true;
  const captureTime = Number(dom.video.currentTime) || 0;
  const captureFileName = tab.fileName;
  const wasDisabled = dom.btnSnapshot.disabled;
  dom.btnSnapshot.disabled = true;
  dom.btnSnapshot.setAttribute('aria-busy', 'true');
  let canvas = null;
  try {
    const sourceWidth = dom.video.videoWidth;
    const sourceHeight = dom.video.videoHeight;
    const output = snapshotDimensions(sourceWidth, sourceHeight);
    canvas = document.createElement('canvas');
    canvas.width = output.width;
    canvas.height = output.height;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas 2D is unavailable');
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(
      dom.video,
      APP.stageView.x * sourceWidth,
      APP.stageView.y * sourceHeight,
      sourceWidth / APP.stageView.scale,
      sourceHeight / APP.stageView.scale,
      0,
      0,
      output.width,
      output.height
    );

    const overlay = document.getElementById('annotationCanvas');
    if (overlay?.width && overlay?.height) {
      context.drawImage(
        overlay,
        0,
        0,
        overlay.width,
        overlay.height,
        0,
        0,
        output.width,
        output.height
      );
    }

    const blob = await canvasToBlob(canvas);
    const base = captureFileName.replace(/\.[^.]+$/, '');
    const stamp = formatClock(captureTime).replaceAll(':', '-');
    downloadBlob(blob, `${base}_LineUp_${stamp}.png`);
    showToast(`已儲存目前畫面與標註（${output.width}×${output.height}）。`);
  } catch {
    showToast('這個瀏覽器無法輸出目前畫面。');
  } finally {
    if (canvas) {
      canvas.width = 1;
      canvas.height = 1;
    }
    APP._snapshotPending = false;
    dom.btnSnapshot.disabled = wasDisabled;
    dom.btnSnapshot.removeAttribute('aria-busy');
  }
}

/* Presentation and offline */
const reviewFullscreen = $('#reviewFullscreen');
function webFullscreen() {
  return document.fullscreenElement || document.webkitFullscreenElement;
}
async function toggleWebFullscreen() {
  const root = document.documentElement;
  try {
    if (webFullscreen()) {
      await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    } else if (root.requestFullscreen) {
      await root.requestFullscreen({navigationUI:'hide'});
    } else {
      await root.webkitRequestFullscreen();
    }
  } catch {
    showToast('瀏覽器未允許全螢幕，可改用視窗的全螢幕功能。');
  }
}
function syncWebFullscreen() {
  const full = Boolean(webFullscreen());
  reviewFullscreen.setAttribute('aria-pressed',String(full));
  reviewFullscreen.setAttribute('aria-label', full ? '退出全螢幕檢討' : '全螢幕檢討');
  reviewFullscreen.dataset.tooltip = full ? '退出全螢幕（F 或 Esc）' : '全螢幕檢討，保留工具與清單（F）';
  if (!full && dom.workspace.classList.contains('presentation-mode')) setPresentationMode(false);
}
reviewFullscreen.addEventListener('click',toggleWebFullscreen);
document.addEventListener('fullscreenchange',syncWebFullscreen);
document.addEventListener('webkitfullscreenchange',syncWebFullscreen);
let presentationOwnsFullscreen = false;
function setPresentationMode(enabled) {
  const active = Boolean(enabled);
  interruptPointerInteraction();
  dom.workspace.classList.toggle('presentation-mode', active);
  dom.btnPresentation.setAttribute('aria-pressed', String(active));
  updateStageInteraction();
  if (active) {
    armPresentationIdle();
    presentationOwnsFullscreen = !webFullscreen();
    if (presentationOwnsFullscreen) void toggleWebFullscreen();
  } else {
    clearTimeout(APP._presentationTimer);
    dom.workspace.classList.remove('cursor-hidden');
    if (presentationOwnsFullscreen && webFullscreen()) void toggleWebFullscreen();
    presentationOwnsFullscreen = false;
    followActive();
  }
  requestAnimationFrame(() => window.resizeAnnotationCanvas?.());
}

function armPresentationIdle() {
  if (!dom.workspace.classList.contains('presentation-mode')) return;
  clearTimeout(APP._presentationTimer);
  dom.workspace.classList.remove('cursor-hidden');
  APP._presentationTimer = setTimeout(() => dom.workspace.classList.add('cursor-hidden'), 3000);
}

const PWA_STATE_COPY = {
  checking: {
    status: '正在檢查',
    tooltip: '正在檢查離線與線上版本',
  },
  preparing: {
    status: '準備離線',
    tooltip: '正在下載離線使用所需檔案',
  },
  ready: {
    status: '離線版已就緒',
    tooltip: `離線版已就緒（${CURRENT_SHELL_VERSION}）；按下檢查更新`,
  },
  update: {
    status: '有新版本',
    tooltip: '有新版本可用；按下立即更新',
  },
  detected: {
    status: '偵測到新版',
    tooltip: '新版正在準備；按下重新檢查下載狀態',
  },
  applying: {
    status: '正在更新',
    tooltip: '正在套用新版本，完成後會重新載入',
  },
  offline: {
    status: '目前離線',
    tooltip: '目前離線；LineUp 可繼續使用已快取的功能',
  },
  unavailable: {
    status: '離線功能不可用',
    tooltip: '離線功能需要透過 HTTPS 或 localhost 開啟',
  },
  error: {
    status: '離線功能發生錯誤',
    tooltip: '離線或更新準備失敗；按下重試',
  },
};

function setPWAState(state, overrides = {}) {
  const defaults = PWA_STATE_COPY[state] || PWA_STATE_COPY.error;
  const status = overrides.status || defaults.status;
  const tooltip = overrides.tooltip || defaults.tooltip;
  const busy = ['checking', 'preparing', 'applying'].includes(state);

  dom.btnOffline.dataset.state = state;
  dom.btnOffline.dataset.tooltip = tooltip;
  dom.btnOffline.setAttribute('aria-label', tooltip);
  dom.btnOffline.setAttribute('aria-busy', String(busy));
  dom.btnOffline.setAttribute('aria-disabled', String(busy));
  dom.offlineStatus.textContent = status;
}

async function readDeployedShellVersion() {
  const url = new URL('./', location.href);
  url.searchParams.set('lineup-update-check', String(Date.now()));
  const response = await fetch(url, {
    cache: 'no-store',
    headers: { 'Cache-Control': 'no-cache' },
  });
  if (!response.ok) throw new Error(`Update check returned ${response.status}`);
  const markup = await response.text();
  const documentCopy = new DOMParser().parseFromString(markup, 'text/html');
  return documentCopy.querySelector('meta[name="lineup-version"]')?.content || null;
}

function watchInstallingWorker(registration, worker) {
  if (!worker || WATCHED_SERVICE_WORKERS.has(worker)) return;
  WATCHED_SERVICE_WORKERS.add(worker);

  const handleState = () => {
    if (worker.state === 'installed') {
      APP._pwaInstallFailed = false;
      if (navigator.serviceWorker.controller) {
        setPWAState('update', {
          tooltip: APP._pwaRemoteVersion
            ? `新版本 ${APP._pwaRemoteVersion} 已就緒；按下立即更新`
            : '新版本已就緒；按下立即更新',
        });
        showToast('LineUp 新版本已就緒；按右上角圖示套用。', 4500);
      } else {
        APP._pwaCacheReady = true;
        setPWAState(navigator.onLine ? 'ready' : 'offline');
      }
    } else if (worker.state === 'redundant') {
      APP._pwaInstallFailed = true;
      setPWAState('error', { tooltip: '新版本安裝失敗；舊版本仍可使用，按下重試' });
    }
  };

  worker.addEventListener('statechange', handleState);
  handleState();
}

async function waitForWorkerInstall(worker, timeout = 5000) {
  if (!worker || ['installed', 'activated', 'redundant'].includes(worker.state)) return;
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, timeout);
    const handleState = () => {
      if (!['installed', 'activated', 'redundant'].includes(worker.state)) return;
      clearTimeout(timer);
      worker.removeEventListener('statechange', handleState);
      resolve();
    };
    worker.addEventListener('statechange', handleState);
  });
}

async function checkForPWAUpdate({ force = false, announce = false } = {}) {
  const registration = APP._serviceWorkerRegistration;
  if (!registration || !navigator.onLine) {
    if (!navigator.onLine && APP._pwaCacheReady && dom.btnOffline.dataset.state !== 'update') {
      setPWAState('offline');
    }
    return dom.btnOffline.dataset.state === 'update';
  }

  const now = Date.now();
  if (!force && now - APP._pwaLastCheck < 60_000) {
    return dom.btnOffline.dataset.state === 'update';
  }
  APP._pwaLastCheck = now;

  if (registration.waiting) {
    setPWAState('update');
    return true;
  }

  try {
    await registration.update();
  } catch {
    // The deployment version is only a hint; only a waiting worker may be activated.
  }

  if (registration.waiting) {
    setPWAState('update');
    return true;
  }

  try {
    const deployedVersion = await readDeployedShellVersion();
    APP._pwaRemoteVersion = deployedVersion;
    if (deployedVersion && deployedVersion !== CURRENT_SHELL_VERSION) {
      if (APP._pwaInstallFailed) {
        setPWAState('error', {
          tooltip: `偵測到 ${deployedVersion}，但完整版本下載失敗；按下重試`,
        });
        return false;
      }
      setPWAState('detected', {
        status: `偵測到 ${deployedVersion}`,
        tooltip: `偵測到 ${deployedVersion}；完成下載後才可套用`,
      });
      if (announce) showToast(`LineUp ${deployedVersion} 可更新。`);
      return true;
    }
  } catch {
    if (announce) showToast('目前無法連上更新服務；既有離線版仍可使用。', 4500);
    if (!APP._pwaCacheReady) setPWAState('error');
    return false;
  }

  if (registration.installing) {
    setPWAState('checking', { tooltip: '新版本正在下載；完成後可按下套用' });
  } else if (APP._pwaCacheReady || registration.active) {
    APP._pwaCacheReady = true;
    setPWAState('ready');
  }
  return false;
}

async function persistBeforePWAUpdate() {
  await flushSessionPersistence();
  if (APP.tabs.length) {
    showToast('更新後會嘗試接續檢討，必要時請重新連接影片。', 5000);
  }
}

async function activateWaitingWorker(registration) {
  const waiting = registration.waiting;
  if (!waiting) return false;
  try {
    await persistBeforePWAUpdate();
  } catch {
    setPWAState('error', { tooltip: '無法保存目前場次，因此尚未套用新版本' });
    showToast('無法保存目前場次；新版本尚未套用，請先匯出備份後再重試。', 6000);
    return true;
  }
  APP._reloadOnControllerChange = true;
  setPWAState('applying');
  waiting.postMessage({ type: 'APPLY_UPDATE' });
  return true;
}

async function verifyCurrentShell() {
  let registration = APP._serviceWorkerRegistration;
  if (!registration?.active) {
    registration = await navigator.serviceWorker.ready;
    APP._serviceWorkerRegistration = registration;
  }
  if (!registration.active) throw new Error('No active service worker');

  setPWAState('preparing');
  registration.active.postMessage({ type: 'VERIFY_SHELL' });
}

function requestActiveShellVersion() {
  const worker = navigator.serviceWorker?.controller
    || APP._serviceWorkerRegistration?.active;
  worker?.postMessage({ type: 'GET_SHELL_VERSION' });
}

function scheduleReloadWhenOrganizationSafe(delay = 900) {
  clearTimeout(APP._reloadWaitingTimer);
  APP._reloadWaitingTimer = setTimeout(() => {
    APP._reloadWaitingTimer = null;
    if (APP._organizationPreparing || APP._organizeRunning || APP._organizationPickerOpen) {
      setPWAState('applying', {
        tooltip: '資料夾選擇或影片整理完成後會自動套用新版本',
      });
      scheduleReloadWhenOrganizationSafe(750);
      return;
    }
    location.reload();
  }, delay);
}

async function handleActivatedShell(version) {
  APP._pwaCacheReady = true;
  if (!version || version === CURRENT_SHELL_VERSION) {
    if (!['update', 'applying'].includes(dom.btnOffline.dataset.state)) {
      setPWAState(navigator.onLine ? 'ready' : 'offline');
    }
    return;
  }
  if (APP._controllerChangeHandled) return;
  if (APP._shellActivationPromise) return APP._shellActivationPromise;

  APP._shellActivationPromise = (async () => {
    setPWAState('applying');
    try {
      await persistBeforePWAUpdate();
      APP._controllerChangeHandled = true;
      APP._reloadOnControllerChange = true;
      scheduleReloadWhenOrganizationSafe();
    } catch {
      setPWAState('error', {
        tooltip: '新版已啟用，但無法保存目前場次；請先匯出備份再重新整理',
      });
      showToast('新版已啟用，但目前場次無法自動保存；請先匯出備份再重新整理。', 7000);
    } finally {
      APP._shellActivationPromise = null;
    }
  })();
  return APP._shellActivationPromise;
}

async function enableOffline() {
  if (dom.btnOffline.getAttribute('aria-disabled') === 'true') return;
  if (APP._organizationPreparing || APP._organizeRunning || APP._organizationPickerOpen) {
    showToast('資料夾選擇或影片整理完成後再檢查更新。');
    return;
  }
  if (!('serviceWorker' in navigator) || !APP._serviceWorkerRegistration) {
    setPWAState('unavailable');
    showToast('離線模式需要透過 localhost 或 HTTPS 開啟。');
    return;
  }
  if (!navigator.onLine) {
    setPWAState(APP._pwaCacheReady ? 'offline' : 'error', {
      tooltip: APP._pwaCacheReady
        ? '目前離線；已快取的 LineUp 可繼續使用'
        : '尚未完成離線準備；請連上網路後再按一次',
    });
    showToast(APP._pwaCacheReady ? '目前已在離線模式。' : '請先連上網路完成離線準備。');
    return;
  }

  const registration = APP._serviceWorkerRegistration;
  if (await activateWaitingWorker(registration)) return;

  setPWAState('checking');
  const updateAvailable = await checkForPWAUpdate({ force: true, announce: true });
  if (registration.installing) await waitForWorkerInstall(registration.installing);
  if (await activateWaitingWorker(registration)) return;
  if (APP._pwaInstallFailed) return;

  if (updateAvailable) {
    const stillInstalling = Boolean(registration.installing);
    setPWAState(stillInstalling ? 'checking' : 'detected', {
      tooltip: stillInstalling
        ? '新版本正在完整下載；完成後再按一次即可套用'
        : '新版尚未完整就緒；請稍後再按一次檢查',
    });
    showToast(
      stillInstalling
        ? '新版本仍在完整下載；完成後右上角會再次提示。'
        : '新版尚未完整就緒；舊版本會繼續運作，請稍後再試。',
      4500
    );
    return;
  }

  try {
    await navigator.storage?.persist?.();
  } catch {
    // Persistent storage is best effort; the service worker cache still works.
  }

  if (APP._deferredInstallPrompt) {
    try {
      await APP._deferredInstallPrompt.prompt();
    } finally {
      APP._deferredInstallPrompt = null;
    }
  }

  try {
    await verifyCurrentShell();
  } catch {
    setPWAState('error');
    showToast('離線準備失敗，請確認網路後再試一次。', 4500);
  }
}

async function setupPWA() {
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) {
    setPWAState('unavailable');
    return;
  }

  setPWAState('checking');
  try {
    const registration = await navigator.serviceWorker.register('./sw.js', {
      scope: './',
      updateViaCache: 'none',
    });
    APP._serviceWorkerRegistration = registration;
    APP._pwaCacheReady = Boolean(registration.active);

    if (registration.waiting) {
      setPWAState('update');
    } else if (registration.installing) {
      setPWAState('preparing');
      watchInstallingWorker(registration, registration.installing);
    } else if (registration.active) {
      setPWAState(navigator.onLine ? 'ready' : 'offline');
    }

    registration.addEventListener('updatefound', () => {
      APP._pwaInstallFailed = false;
      watchInstallingWorker(registration, registration.installing);
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      requestActiveShellVersion();
      if (!APP._reloadOnControllerChange || APP._controllerChangeHandled) {
        APP._pwaCacheReady = true;
        if (!APP._reloadOnControllerChange) setPWAState(navigator.onLine ? 'ready' : 'offline');
        return;
      }
      APP._controllerChangeHandled = true;
      scheduleReloadWhenOrganizationSafe();
    });

    navigator.serviceWorker.addEventListener('message', (event) => {
      const message = event.data || {};
      if (message.type === 'OFFLINE_PROGRESS') {
        if (['detected', 'update', 'applying'].includes(dom.btnOffline.dataset.state)) return;
        setPWAState('preparing', {
          status: `${message.completed}/${message.total}`,
          tooltip: `正在準備完整版本 ${message.completed}/${message.total}`,
        });
      } else if (message.type === 'SHELL_INSTALLED') {
        if (message.version && message.version !== CURRENT_SHELL_VERSION) {
          setPWAState('detected', {
            status: `已下載 ${message.version}`,
            tooltip: `完整版本 ${message.version} 已下載；準備完成後即可套用`,
          });
        }
      } else if (message.type === 'OFFLINE_READY') {
        if (
          (message.version && message.version !== CURRENT_SHELL_VERSION)
          || ['update', 'applying'].includes(dom.btnOffline.dataset.state)
        ) {
          return;
        }
        APP._pwaCacheReady = true;
        setPWAState(navigator.onLine ? 'ready' : 'offline');
        showToast('離線使用已就緒；之後也可按右上角圖示檢查更新。');
      } else if (message.type === 'SHELL_ACTIVATED') {
        void handleActivatedShell(message.version);
      } else if (message.type === 'SHELL_VERSION') {
        void handleActivatedShell(message.version);
      } else if (message.type === 'UPDATE_APPLY_ERROR') {
        APP._reloadOnControllerChange = false;
        setPWAState('error', {
          tooltip: '新版快取驗證失敗；舊版本仍在運作，請重新連線後重試',
        });
        showToast('新版檔案不完整，尚未切換版本；請重新連線後再試。', 6000);
      } else if (message.type === 'OFFLINE_ERROR') {
        if (message.version && message.version !== CURRENT_SHELL_VERSION) return;
        setPWAState('error');
        showToast(`離線準備失敗：${message.message}`, 4500);
      }
    });

    navigator.serviceWorker.ready.then((readyRegistration) => {
      APP._serviceWorkerRegistration = readyRegistration;
      APP._pwaCacheReady = true;
      if (!['checking', 'preparing', 'detected', 'update', 'applying'].includes(
        dom.btnOffline.dataset.state
      )) {
        setPWAState(navigator.onLine ? 'ready' : 'offline');
      }
      requestActiveShellVersion();
    });

    await checkForPWAUpdate({ force: true });
    requestActiveShellVersion();
    APP._pwaCheckTimer = setInterval(() => {
      if (document.visibilityState === 'visible') checkForPWAUpdate();
    }, PWA_CHECK_INTERVAL);
  } catch {
    setPWAState('unavailable');
  }
}

// A live window resize can deliver several notifications in one frame.
let fitRequest = null;
let fittedWidth = 0, fittedHeight = 0;
function fitStage() {
  const {videoWidth:w,videoHeight:h} = dom.video;
  if (!(w && h)) return;
  const scale = Math.min(dom.stageWrapper.clientWidth/w,dom.stageWrapper.clientHeight/h);
  if (!(scale>0)) return;
  const width = w*scale, height = h*scale;
  if (width === fittedWidth && height === fittedHeight) return;
  fittedWidth = width;
  fittedHeight = height;
  dom.stage.style.width = width+'px';
  dom.stage.style.height = height+'px';
}
function scheduleStageFit() {
  if (fitRequest !== null) return;
  fitRequest = requestAnimationFrame(() => {
    fitRequest = null;
    fitStage();
  });
}
function handleViewportChange() {
  interruptPointerInteraction();
  scheduleStageFit();
}
if (window.ResizeObserver) new ResizeObserver(scheduleStageFit).observe(dom.stageWrapper);
window.addEventListener('resize', handleViewportChange);
window.visualViewport?.addEventListener('resize', handleViewportChange);
document.addEventListener('fullscreenchange', handleViewportChange);
document.addEventListener('webkitfullscreenchange', handleViewportChange);
window.addEventListener('pageshow', handleViewportChange);
onMedia('resize', scheduleStageFit);
/* Event wiring */
dom.btnOpenSession.addEventListener('click', openDirectorySession);
dom.btnOpenVideo.addEventListener('click', () => dom.videoInput.click());
dom.folderInput.addEventListener('change', (event) => {
  addFiles(event.target.files, { openSession: true });
  event.target.value = '';
});
dom.videoInput.addEventListener('change', (event) => {
  addFiles(event.target.files);
  event.target.value = '';
});
dom.btnAddVideo.addEventListener('click', () => dom.addVideoInput.click());
dom.addVideoInput.addEventListener('change', (event) => {
  addFiles(event.target.files);
  event.target.value = '';
});

function dragOver(event, target) {
  event.preventDefault();
  target.classList.add('dragover');
}

dom.landing.addEventListener('dragover', (event) => dragOver(event, dom.landing));
dom.landing.addEventListener('dragleave', () => dom.landing.classList.remove('dragover'));
dom.landing.addEventListener('drop', (event) => {
  event.preventDefault();
  dom.landing.classList.remove('dragover');
  addFiles(event.dataTransfer.files);
});
dom.stageWrapper.addEventListener('dragover', (event) => {
  event.preventDefault();
  dom.dropOverlay.classList.remove('hidden');
});
dom.stageWrapper.addEventListener('dragleave', (event) => {
  if (!dom.stageWrapper.contains(event.relatedTarget)) dom.dropOverlay.classList.add('hidden');
});
dom.stageWrapper.addEventListener('drop', (event) => {
  event.preventDefault();
  dom.dropOverlay.classList.add('hidden');
  addFiles(event.dataTransfer.files);
});

dom.btnExportCsv.addEventListener('click', exportCSV);
dom.btnOrganize.addEventListener('click', () => openOrganizationDialog(false));
$('#deliver').addEventListener('click', () => openOrganizationDialog(true));
$('#recipient').addEventListener('change', () => {
  $('#confirmDownloads').checked = false;
  updateOrganizationDialog();
});
$('#confirmDownloads').addEventListener('change',updateOrganizationDialog);
$('#listOnly').addEventListener('click',()=>exportDeliveryList(buildOrganizationPlan()));
$('#btnKeep').addEventListener('click', keepAndNext);
$('#prevClip').addEventListener('click', () => navigateAdjacentVideo(-1));
$('#nextClip').addEventListener('click', () => navigateAdjacentVideo(1));
$('#openOptions').addEventListener('click', () => $('#options').showModal());
$('#exitPresentation').addEventListener('click', () => setPresentationMode(false));
for (const input of $$('[data-pref]')) {
  input.checked = APP.preferences[input.dataset.pref];
  input.addEventListener('change',()=>{
    APP.preferences[input.dataset.pref] = input.checked;
    if (input.dataset.pref==='preload') input.checked ? warmNext() : releasePreload();
    try {localStorage.setItem('lineup-review',JSON.stringify(APP.preferences));} catch { /* session only */ }
  });
}
// Pointer clicks return to review shortcuts. Keyboard users keep native button focus.
document.addEventListener('click', e=>{
  if (e.detail && e.target.closest('button') === document.activeElement && !e.target.closest('dialog')) {
    document.activeElement?.blur();
  }
});
dom.organizeModeFolder.addEventListener('change', updateOrganizationDialog);
dom.organizeModeRename.addEventListener('change', updateOrganizationDialog);
dom.organizeActionCopy.addEventListener('change', updateOrganizationDialog);
dom.organizeActionMove.addEventListener('change', updateOrganizationDialog);
dom.btnGrantOrganizeAccess.addEventListener('click', chooseOrganizationOutputDirectory);
dom.btnGrantOrganizeSourceAccess.addEventListener('click', grantOrganizationSourceAccess);
dom.btnStartOrganize.addEventListener('click', startOrganization);
dom.btnCloseOrganize.addEventListener('click', closeOrganizationDialog);
dom.btnCancelOrganize.addEventListener('click', closeOrganizationDialog);
dom.btnReviewUnassigned.addEventListener('click', async () => {
  const tab = APP.tabs.find(t=>!t.rejected && !t.assignments.length && (t.kept || t.starred || t.pendingNames?.length)) ||
    APP.tabs.find(t=>!t.rejected && !t.assignments.length);
  if (!tab) return;
  const tabId = tab.id;
  const shouldResetSession = Boolean(APP.lastOrganizationReport?.sessionResetRequired);
  await closeOrganizationDialog();
  if (shouldResetSession || !APP.tabs.some((candidate) => candidate.id === tabId)) return;
  await activateTab(tabId);
  dom.btnPlay?.focus({ preventScroll: true });
});
dom.organizeDialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  closeOrganizationDialog();
});
dom.btnPlay.addEventListener('click', togglePlay);
dom.btnBackTen.addEventListener('click', () => stepFrames(-10));
dom.btnPrevFrame.addEventListener('click', () => stepFrames(-1));
dom.btnNextFrame.addEventListener('click', () => stepFrames(1));
dom.btnForwardTen.addEventListener('click', () => stepFrames(10));
dom.speedGroup.addEventListener('click', (event) => {
  const button = event.target.closest('[data-speed]');
  if (button) setPlaybackRate(button.dataset.speed);
});
dom.btnSetIn.addEventListener('click', () => setLoopPoint('in'));
dom.btnSetOut.addEventListener('click', () => setLoopPoint('out'));
dom.btnToggleLoop.addEventListener('click', toggleLoop);
dom.btnClearLoop.addEventListener('click', clearLoop);
dom.btnAddWave.addEventListener('click', toggleWaveMarker);
dom.btnUndo.addEventListener('click', undoAnnotation);
dom.btnClearFrame.addEventListener('click', clearVisibleAnnotations);
$('#editRoster').addEventListener('click', editRoster);
$('#rosterForm').addEventListener('submit', saveRoster);
$('#cancelRoster').addEventListener('click', () => $('#rosterDialog').close());
$('#undoDecision').addEventListener('click', undoDecision);
dom.btnReject.addEventListener('click', toggleRejected);
dom.btnStar.addEventListener('click', toggleStarred);
dom.btnVolume.addEventListener('click', () => setVolumePopover(!isVolumePopoverOpen()));
dom.btnMute.addEventListener('click', toggleGlobalMute);
dom.volumeSlider.addEventListener('input', () => {
  const volume = Number(dom.volumeSlider.value) / 100;
  setGlobalAudio({ volume, muted: volume === 0 }, { persist: false });
});
dom.volumeSlider.addEventListener('change', () => {
  const volume = Number(dom.volumeSlider.value) / 100;
  setGlobalAudio({ volume, muted: volume === 0 }, { persist: true });
});
dom.volumePopover.addEventListener('toggle', (event) => {
  const open = event.newState === 'open';
  dom.btnVolume.setAttribute('aria-expanded', String(open));
  dom.volumePopover.classList.toggle('hidden', !open);
  if (open) requestAnimationFrame(positionVolumePopover);
});
function handleVolumeEscape(event) {
  if (event.code !== 'Escape' || !isVolumePopoverOpen()) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  setVolumePopover(false);
  dom.btnVolume.focus({ preventScroll: true });
}
dom.btnVolume.addEventListener('keydown', handleVolumeEscape);
dom.volumePopover.addEventListener('keydown', handleVolumeEscape);
document.addEventListener('keydown', handleVolumeEscape);
document.addEventListener('pointerdown', (event) => {
  if (!isVolumePopoverOpen()) return;
  if (dom.btnVolume.contains(event.target) || dom.volumePopover.contains(event.target)) return;
  setVolumePopover(false);
});
window.addEventListener('resize', positionVolumePopover);
dom.btnSnapshot.addEventListener('click', exportSnapshot);
dom.btnExport.addEventListener('click', exportJSON);
for (const id of ['#getHelper', '#helperHow']) {
  $(id).addEventListener('click', () => {
    if (supportsFinderExport()) $('#helperDialog').showModal();
  });
}

$('#exportFinder').addEventListener('click', () => {
  if (!APP.delivery || !dom.organizeDialog.open || !supportsFinderExport()) return;
  const status = $('#finderStatus');
  try {
    const manifest = globalThis.lineUpFinderManifest({
      product:'LineUp',version:3,roster:APP.roster,tabs:APP.tabs.map(serializableTab)
    });
    downloadBlob(new Blob([JSON.stringify(manifest)],{type:'application/octet-stream'}),
      'LineUp_'+organizationRunKey()+'.lineup');
    status.textContent = '已匯出 '+manifest.clips.length+' 支影片的標籤資料，請用 LineUp Helper 開啟。';
  } catch (error) {
    status.textContent = /folder|path/.test(error.message)
      ? '請用「開啟資料夾」載入同一堂課的完整資料夾，確認路徑沒有重複。'
      : '匯出失敗。請先核對學員名單、待指派資料與原片資訊。';
  }
});
dom.btnImport.addEventListener('click', () => dom.importInput.click());
dom.importInput.addEventListener('change', (event) => {
  importJSON(event.target.files[0]);
  event.target.value = '';
});
dom.btnPresentation.addEventListener('click', () => {
  setPresentationMode(!dom.workspace.classList.contains('presentation-mode'));
});
dom.btnOffline.addEventListener('click', enableOffline);

dom.toolRail.addEventListener('click', (event) => {
  const button = event.target.closest('[data-tool]');
  if (!button) return;
  const requested = button.dataset.tool;
  setTool(requested === APP.currentTool && requested !== 'scrub' ? 'scrub' : requested);
});
dom.colorPalette.addEventListener('click', (event) => {
  const swatch = event.target.closest('.color-swatch');
  if (!swatch) return;
  APP.currentColor = swatch.dataset.color;
  dom.colorPalette.querySelectorAll('.color-swatch').forEach((button) => {
    const active = button === swatch;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  window.requestAnnotationRender?.();
});

$('#sortClips').addEventListener('change',resort);
$('#skipped').addEventListener('click',()=>alert(APP.skipped.join('\n')));
$('#applyFPS').addEventListener('click',()=>{
  const tab=getActiveTab();
  if (!tab) return;
  const fps=tab.fpsMode==='manual' ? tab.fps : null;
  if (!confirm('將 '+APP.tabs.length+' 支影片改為'+(fps ? fps+' fps' : '自動判讀')+'？會取代單片設定。')) return;
  APP.batchFPS=fps;
  for (const clip of APP.tabs) {
    clip.fpsMode=fps ? 'manual' : 'auto';
    clip.fps=fps || clip.frameIndex?.fps || guessFPS(clip.fileName);
    schedulePersist(clip);
  }
  renderSession();updateActiveUI();
  showToast('已套用整場幀率');
});
dom.fpsIndicator.addEventListener('change', () => {
  const tab = getActiveTab();
  if (!tab) return;
  if (dom.fpsIndicator.value === 'auto') {
    tab.fpsMode = 'auto';
    tab.fps = tab.frameIndex?.fps || guessFPS(tab.fileName);
  } else {
    tab.fpsMode = 'manual';
    tab.fps = Number(dom.fpsIndicator.value);
  }
  renderSession();
  updateActiveUI();
  schedulePersist(tab);
  dom.fpsIndicator.blur?.();
});

$('#resetZoom').addEventListener('click', () => {
  if (!APP._stageScrubbing && !APP.isDrawing) resetZoom();
});
dom.stage.addEventListener('pointerdown', beginStageScrub, { passive: false });
dom.stage.addEventListener('pointermove', moveStageScrub, { passive: false });
dom.stage.addEventListener('pointerup', finishStageScrub, { passive: false });
dom.stage.addEventListener('pointercancel', (event) => finishStageScrub(event, true), { passive: false });
dom.stage.addEventListener('lostpointercapture', (event) => finishStageScrub(event, true), { passive: false });
dom.stageWrapper.addEventListener('wheel', (event) => {
  if (
    !APP.preferences.wheel ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    APP._organizeRunning ||
    dom.organizeDialog?.open ||
    APP.isDrawing ||
    APP._stageScrubbing ||
    APP._timelineScrubbing ||
    Math.abs(event.deltaY) <= Math.abs(event.deltaX)
  ) return;

  if (event.cancelable) event.preventDefault();
  clearTimeout(APP._wheelNavigationResetTimer);
  APP._wheelNavigationResetTimer = setTimeout(() => {
    APP._wheelNavigationDelta = 0;
    APP._wheelNavigationConsumed = false;
  }, WHEEL_NAVIGATION_RESET_MS);
  if (APP._wheelNavigationConsumed) return;

  const deltaScale = event.deltaMode === 1
    ? 16
    : event.deltaMode === 2
      ? Math.max(1, window.innerHeight)
      : 1;
  APP._wheelNavigationDelta += event.deltaY * deltaScale;
  if (Math.abs(APP._wheelNavigationDelta) < WHEEL_NAVIGATION_THRESHOLD) return;

  const direction = APP._wheelNavigationDelta > 0 ? 1 : -1;
  APP._wheelNavigationDelta = 0;
  APP._wheelNavigationConsumed = true;
  navigateAdjacentVideo(direction);
}, { passive: false });

function timelineDuration() {
  return Number(dom.video.duration) || getActiveTab()?.duration || 0;
}

function effectiveMediaTime() {
  const candidate = Number(APP._timelinePendingTime ?? dom.video.currentTime) || 0;
  const duration = timelineDuration();
  return clamp(candidate, 0, Math.max(0, duration || candidate));
}

function updateTimelinePreview(time, duration = timelineDuration()) {
  const target = clamp(Number(time) || 0, 0, Math.max(0, duration));
  dom.timeCurrent.textContent = formatClock(target);
  dom.timeDuration.textContent = formatClock(duration);
  dom.frameNumber.textContent =
    `F ${String(frameNumberAt(target)).padStart(6, '0')}`;
}

function maybeResumeAfterTimelineSeek() {
  if (
    !APP._timelineResumeAfterSeek
    || APP._timelinePendingTime !== null
    || dom.video.seeking
  ) return;
  APP._timelineResumeAfterSeek = false;
  dom.video.play().catch(() => setPlayState(false));
}

function flushTimelineSeek() {
  APP._timelineSeekRAF = null;
  if (APP._timelinePendingTime === null) {
    maybeResumeAfterTimelineSeek();
    return;
  }
  if (dom.video.seeking) return;

  const duration = timelineDuration();
  const target = clamp(APP._timelinePendingTime, 0, Math.max(0, duration));
  APP._timelinePendingTime = null;
  const tolerance = Math.max(0.0005, 0.1 / activeFPS());
  if (Math.abs(dom.video.currentTime - target) <= tolerance) {
    updateTimeUI(true);
    window.requestAnnotationRender?.();
    schedulePersist(getActiveTab(), 500);
    maybeResumeAfterTimelineSeek();
    return;
  }

  dom.video.currentTime = target;
  updateTimeUI(false);
  window.requestAnnotationRender?.();
}

function queueTimelineSeek(time) {
  const duration = timelineDuration();
  if (!(duration > 0)) return;
  const target = clamp(Number(time) || 0, 0, duration);
  APP._timelinePendingTime = target;
  updateTimelinePreview(target, duration);
  if (APP._timelineSeekRAF !== null || dom.video.seeking) return;
  APP._timelineSeekRAF = requestAnimationFrame(flushTimelineSeek);
}

function queueTimelineSeekFromValue() {
  const duration = timelineDuration();
  if (duration > 0) queueTimelineSeek((Number(dom.timeline.value) / 100) * duration);
}

function cancelTimelineSeekQueue() {
  if (APP._timelineSeekRAF !== null) {
    cancelAnimationFrame(APP._timelineSeekRAF);
    APP._timelineSeekRAF = null;
  }
  APP._timelinePendingTime = null;
  APP._timelineResumeAfterSeek = false;
}

function updateTimelineFromPointer(event) {
  if (!APP._timelineScrubbing || event.pointerId !== APP._timelinePointerId) return;
  if (event.cancelable) event.preventDefault();
  const rect = dom.timeline.getBoundingClientRect();
  const thumbRadius = 10;
  const usableWidth = Math.max(1, rect.width - (thumbRadius * 2));
  const percent = clamp(((event.clientX - rect.left - thumbRadius) / usableWidth) * 100, 0, 100);
  dom.timeline.value = String(percent);
  dom.timeline.style.setProperty('--played',dom.timeline.value+'%');
  queueTimelineSeekFromValue();
}

dom.timeline.addEventListener('pointerdown', (event) => {
  if (APP._timelineScrubbing || APP._stageScrubbing) return;
  if (event.isPrimary === false || (event.pointerType === 'mouse' && event.button !== 0)) return;
  APP._timelineWasPlaying = !dom.video.paused;
  APP._timelineScrubbing = true;
  APP._timelinePointerId = event.pointerId;
  if (APP._timelineWasPlaying) dom.video.pause();
  dom.timeline.focus({ preventScroll: true });
  try {
    dom.timeline.setPointerCapture?.(event.pointerId);
  } catch {
    // Window pointerup remains as a completion fallback.
  }
  updateTimelineFromPointer(event);
});
dom.timeline.addEventListener('input', () => {
  if (!APP._timelineScrubbing) queueTimelineSeekFromValue();
});
function endTimelineScrub(event, cancelled = false) {
  if (!APP._timelineScrubbing) return;
  if (event && event.pointerId !== APP._timelinePointerId) return;
  if (!cancelled && event) updateTimelineFromPointer(event);
  const pointerId = APP._timelinePointerId;
  APP._timelineScrubbing = false;
  APP._timelinePointerId = null;
  const shouldResume = APP._timelineWasPlaying && !cancelled;
  APP._timelineWasPlaying = false;
  APP._timelineResumeAfterSeek = shouldResume;
  try {
    if (dom.timeline.hasPointerCapture?.(pointerId)) {
      dom.timeline.releasePointerCapture(pointerId);
    }
  } catch {
    // Pointer capture may already have been released.
  }

  if (cancelled) {
    cancelTimelineSeekQueue();
    updateTimeUI(true);
    return;
  }
  if (APP._timelinePendingTime !== null && APP._timelineSeekRAF === null && !dom.video.seeking) {
    APP._timelineSeekRAF = requestAnimationFrame(flushTimelineSeek);
  } else if (APP._timelinePendingTime === null && !dom.video.seeking) {
    updateTimeUI(true);
    maybeResumeAfterTimelineSeek();
  }
}
dom.timeline.addEventListener('pointerup', endTimelineScrub);
dom.timeline.addEventListener('pointercancel', (event) => endTimelineScrub(event, true));
dom.timeline.addEventListener('lostpointercapture', (event) => endTimelineScrub(event, true));
dom.timeline.addEventListener('change', () => {
  if (APP._timelineScrubbing) endTimelineScrub();
});
window.addEventListener('pointermove', updateTimelineFromPointer, { passive: false });
window.addEventListener('pointerup', endTimelineScrub);
window.addEventListener('pointerup', finishStageScrub);
window.addEventListener('pointercancel', (event) => {
  finishStageScrub(event, true);
  endTimelineScrub(event, true);
});
window.addEventListener('blur', interruptPointerInteraction);
// Recovery when the OS took over the mouse without delivering a release.
// Capture phase runs before the new target starts a fresh drag.
function recoverMouseInteraction(event) {
  if (event.pointerType !== 'mouse' || event.isPrimary === false) return;
  if (event.type === 'pointerdown' ? event.button !== 0 : event.buttons !== 0) return;
  if (event.pointerId === APP._stageScrubGesture?.pointerId) finishStageScrub(null, true);
  if (event.pointerId === APP._timelinePointerId) endTimelineScrub(null, true);
  if (APP._activePointerType === 'mouse') window.cancelAnnotationDrawing?.();
}
window.addEventListener('pointerdown', recoverMouseInteraction, true);
window.addEventListener('pointermove', recoverMouseInteraction, {capture:true, passive:true});

onMedia('loadedmetadata',onMetadata);
function onMetadata() {
  const tab = getActiveTab();
  if (!tab || String(tab.id) !== dom.video.dataset.tabId) return;
  if (!dom.video.videoWidth && dom.video.readyState>=1) {
    showMediaFailure('只讀到音軌，沒有可用的影像'); return;
  }
  tab.loading=false;
  fitStage();
  tab.duration = Number(dom.video.duration) || tab.duration;
  applyTiming(tab);
  tab.width = dom.video.videoWidth;
  tab.height = dom.video.videoHeight;
  dom.video.currentTime = clamp(tab.currentTime, 0, Math.max(0, tab.duration - annotationTolerance()));
  dom.video.playbackRate = tab.playbackRate;
  applyGlobalAudio();
  setPlayState(false);
  updateActiveUI();
  renderSession();
  requestAnimationFrame(() => window.resizeAnnotationCanvas?.());
  if (tab.playAfterLoad) {
    tab.playAfterLoad = false;
    if (dom.video.currentTime >= tab.duration - 0.08) dom.video.currentTime = 0;
    void togglePlay();
  }
}
onMedia('durationchange', () => {
  const tab = getActiveTab();
  if (tab && Number.isFinite(dom.video.duration)) {
    tab.duration = dom.video.duration;
    renderLoop();
    renderWaves();
  }
});
onMedia('play', () => setPlayState(true));
onMedia('pause', () => {
  setPlayState(false);
  saveActiveTabState();
});
onMedia('ended', () => {
  enforceLoop();
  if (!getActiveTab()?.loop.enabled) setPlayState(false);
});
onMedia('timeupdate', () => {
  enforceLoop();
  if (APP._timelinePendingTime === null) updateTimeUI();
  else updateTimelinePreview(APP._timelinePendingTime);
  if (APP._timelinePendingTime === null) {
    window.requestAnnotationRender?.();
  }
  schedulePersist(getActiveTab(), 2000);
});
onMedia('seeked', () => {
  if (APP._timelinePendingTime !== null) {
    updateTimelinePreview(APP._timelinePendingTime);
    if (APP._timelineSeekRAF === null) {
      APP._timelineSeekRAF = requestAnimationFrame(flushTimelineSeek);
    }
  } else {
    updateTimeUI();
    window.requestAnnotationRender?.();
    schedulePersist(getActiveTab(), 500);
    maybeResumeAfterTimelineSeek();
  }
  if (APP._stageScrubbing && Number.isFinite(APP._stageScrubPendingFrame)) {
    queueStageScrubFrame(APP._stageScrubPendingFrame);
  }
});
onMedia('ratechange', () => {
  const tab = getActiveTab();
  if (!tab || !SPEEDS.includes(dom.video.playbackRate)) return;
  tab.playbackRate = dom.video.playbackRate;
  updateSpeedUI();
});
function showMediaFailure(reason) {
  const tab=getActiveTab();
  if (!tab) return;
  tab.problem=reason;
  tab.loading=false;
  dom.video.pause();
  setPlayState(false);
  $('#mediaFailure').classList.remove('hidden');
  $('#failureLabel').textContent=tab.fileName+' · '+reason;
  $('#skipFailure').disabled=APP.tabs.at(-1)===tab;
  renderSession();
}
onMedia('error',()=>{
  const tab=getActiveTab();
  if (!tab || !dom.video.error) return;
  showMediaFailure(['mts','m2ts'].includes(fileExtension(tab.fileName))
    ? '此裝置無法播放 MTS，請選同段 MP4 預覽'
    : '無法讀取或解碼，請重試或使用 H.264 預覽');
});
$('#retryMedia').addEventListener('click',()=>{
  const tab=getActiveTab();
  if (!tab) return;
  releaseTabMemory(tab);
  tab.proxy=null;
  activateTab(tab.id);
});
$('#skipFailure').addEventListener('click',()=>navigateAdjacentVideo(1));
$('#chooseProxy').addEventListener('click',()=>$('#proxyFile').click());
$('#proxyFile').addEventListener('change',event=>{
  const tab=getActiveTab(),file=event.target.files[0];
  event.target.value='';
  if (!tab || !file || !tab.problem) return;
  if (!confirm('請確認 '+file.name+' 是 '+tab.fileName+' 的同長度轉檔。僅供預覽，整理與交片仍使用原始檔。')) return;
  releaseTabMemory(tab);
  tab.proxy=file;
  activateTab(tab.id);
});

document.addEventListener('keydown', (event) => {
  const target = event.target instanceof Element ? event.target : null;
  const editingTarget = Boolean(
    target?.isContentEditable ||
    target?.closest('input, textarea, select, [contenteditable="true"], [contenteditable="plaintext-only"]')
  );
  if (dom.workspace.classList.contains('hidden') || event.isComposing || event.defaultPrevented ||
      dom.organizeDialog?.open || APP._organizeRunning || event.altKey || $('#rosterDialog').open ||
      $('#options').open || $('#resumeDialog')?.open) return;
  // Playlist redraws can refocus the open button. Space belongs to the player.
  if (event.code === 'Space' && !event.ctrlKey && !event.metaKey &&
      (!editingTarget || target?.matches('input[type="range"], select'))) {
    event.preventDefault();
    if (!event.repeat) togglePlay();
    return;
  }
  if (editingTarget) return;
  if (event.ctrlKey || event.metaKey) {
    if (event.code === 'KeyZ' && !event.repeat && !event.shiftKey) {
      event.preventDefault();
      if (APP.currentTool === 'scrub') undoDecision();
      else undoAnnotation();
    }
    return;
  }
  if (event.code === 'Escape') {
    if (editingTarget) return;
    if (dom.workspace.classList.contains('presentation-mode')) setPresentationMode(false);
    else if (!$('#wavesDrawer').classList.contains('hidden')) showWaves(false);
    else if (APP.currentTool !== 'scrub') setTool('scrub');
    else if (APP.stageView.scale > 1 && !APP._stageScrubbing) resetZoom();
    else cancelWaveDraft();
    return;
  }

  const toggleCommand = !event.repeat;
  if (event.code === 'ArrowUp' || event.code === 'ArrowDown') {
    if (
      event.isComposing ||
      event.defaultPrevented ||
      editingTarget ||
      dom.organizeDialog?.open ||
      isVolumePopoverOpen() ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    ) return;
    event.preventDefault();
    if (toggleCommand) navigateAdjacentVideo(event.code === 'ArrowUp' ? -1 : 1);
    return;
  }

  if (target?.closest('button') && event.code === 'Enter') return;

  switch (event.code) {
    case 'Enter':
    case 'NumpadEnter':
      event.preventDefault();
      if (toggleCommand) keepAndNext();
      break;
    case 'ArrowLeft':
      event.preventDefault();
      stepFrames(event.shiftKey ? -10 : -1);
      break;
    case 'ArrowRight':
      event.preventDefault();
      stepFrames(event.shiftKey ? 10 : 1);
      break;
    case 'BracketLeft': {
      if (!toggleCommand) break;
      const index = SPEEDS.indexOf(Number(getActiveTab()?.playbackRate) || 1);
      setPlaybackRate(SPEEDS[Math.max(0, index - 1)]);
      break;
    }
    case 'BracketRight': {
      if (!toggleCommand) break;
      const index = SPEEDS.indexOf(Number(getActiveTab()?.playbackRate) || 1);
      setPlaybackRate(SPEEDS[Math.min(SPEEDS.length - 1, index + 1)]);
      break;
    }
    case 'Digit0':
      if (toggleCommand) setPlaybackRate(1);
      break;
    case 'KeyI':
      if (toggleCommand) setLoopPoint('in');
      break;
    case 'KeyO':
      if (toggleCommand) setLoopPoint('out');
      break;
    case 'KeyM':
      if (toggleCommand) toggleWaveMarker();
      break;
    case 'KeyF':
      if (toggleCommand && !dom.workspace.classList.contains('presentation-mode')) void toggleWebFullscreen();
      break;
    case 'KeyP':
      if (toggleCommand) setPresentationMode(!dom.workspace.classList.contains('presentation-mode'));
      break;
    case 'KeyG':
      if (toggleCommand) goToFirstUnplayed();
      break;
    case 'KeyX':
      if (toggleCommand) toggleRejected();
      break;
    case 'KeyS':
      if (toggleCommand) toggleStarred();
      break;
    case 'KeyB':
      if (toggleCommand) setTool('brush');
      break;
    case 'KeyL':
      if (toggleCommand) setTool('line');
      break;
    case 'KeyA':
      if (toggleCommand) setTool('arrow');
      break;
    case 'KeyK':
      if (toggleCommand) setTool('angle');
      break;
    case 'KeyH':
      if (toggleCommand) setTool('guide-h');
      break;
    case 'KeyV':
      if (toggleCommand) setTool('guide-v');
      break;
    default:
      if (/^Digit[1-8]$/.test(event.code) && toggleCommand) {
        toggleAssignment(Number(event.code.slice(-1)) - 1);
      }
  }
});

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  APP._deferredInstallPrompt = event;
});
window.addEventListener('appinstalled', () => {
  APP._deferredInstallPrompt = null;
  showToast('LineUp 已安裝到這台裝置。');
  if (dom.btnOffline.dataset.state !== 'update') setPWAState('ready');
});
window.addEventListener('online', () => {
  checkForPWAUpdate({ force: true, announce: true });
});
window.addEventListener('offline', () => {
  if (dom.btnOffline.dataset.state === 'update') {
    setPWAState('update', { tooltip: '已有新版本；重新連線後按下立即更新' });
  } else if (APP._pwaCacheReady) {
    setPWAState('offline');
  } else {
    setPWAState('error', { tooltip: '尚未完成離線準備；請重新連線後按下重試' });
  }
});
window.addEventListener('focus', () => {
  if (navigator.onLine) checkForPWAUpdate();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') {
    interruptPointerInteraction();
    for (const tab of APP.tabs) {
      if (tab.id === APP.activeTabId || APP._persistTimers.has(tab.id)) void persistTab(tab);
    }
    return;
  }
  scheduleStageFit();
  requestActiveShellVersion();
  if (navigator.onLine) checkForPWAUpdate();
});
window.addEventListener('pageshow', requestActiveShellVersion);
window.addEventListener('pointermove', armPresentationIdle, { passive: true });
window.addEventListener('keydown', armPresentationIdle, { passive: true });
window.addEventListener('beforeunload', (event) => {
  if (APP._organizationPreparing || APP._organizeRunning) {
    event.preventDefault();
    event.returnValue = '';
  }
});
window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  if (!reloadingForWindow) checkpointReview();
  clearInterval(APP._pwaCheckTimer);
  clearTimeout(APP._wheelNavigationResetTimer);
  cancelMediaInteractionState();
  saveActiveTabState(true);
  APP.tabs.forEach(releaseTabMemory);
});

// A single detached bubble avoids clipping by the scrolling tools or playlist.
const tip = $('#tip');
document.body?.appendChild(tip);
let tipTimer;
function hideTip() {
  clearTimeout(tipTimer);
  tip.classList.add('hidden');
}
function queueTip(event) {
  if (!APP.preferences.hints || event.buttons || event.pointerType === 'touch') return;
  const anchor = event.target.closest('#stage, [data-tooltip]');
  if (!anchor || anchor.contains(event.relatedTarget) || anchor.closest('dialog')) return;
  hideTip();
  const onVideo = anchor === dom.stage;
  tipTimer = setTimeout(()=>{
    if (!APP.preferences.hints || !anchor.isConnected || APP._stageScrubbing || APP._timelineScrubbing || APP.isDrawing ||
        APP._organizeRunning || dom.organizeDialog.open || $('#options').open ||
        (onVideo && (!getActiveTab() || getActiveTab().problem || getActiveTab().loading || APP.isPlaying || APP.currentTool !== 'scrub' || dom.workspace.classList.contains('presentation-mode')))) return;
    tip.textContent = onVideo ? (APP.stageView.scale > 1 ? '左右逐格 · 上下縮放 · Shift 拖曳平移 · Esc 還原' : '按住畫面，左右逐格檢查，上拖放大、下拖縮小') : anchor.dataset.tooltip;
    const rect = anchor.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    tip.classList.remove('hidden');
    const mid = rect.x + rect.width/2;
    const left = clamp(mid - tip.offsetWidth/2, 8, window.innerWidth-tip.offsetWidth-8);
    const below = !onVideo && rect.top < tip.offsetHeight+16;
    const top = onVideo ? rect.bottom-tip.offsetHeight-22 : below ? rect.bottom+9 : rect.top-tip.offsetHeight-9;
    tip.classList.toggle('below',below);
    tip.style.left = left+'px';
    tip.style.top = clamp(top,8,window.innerHeight-tip.offsetHeight-8)+'px';
    tip.style.setProperty('--arrow',clamp(mid-left-4,9,tip.offsetWidth-18)+'px');
    tipTimer = setTimeout(hideTip,2600);
  },onVideo ? 720 : 460);
}
document.addEventListener('pointerover',queueTip);
document.addEventListener('focusin',e=>{if (e.target.matches(':focus-visible')) queueTip(e);});
document.addEventListener('pointerout',e=>{
  const anchor = e.target.closest('#stage, [data-tooltip]');
  if (!anchor?.contains(e.relatedTarget)) hideTip();
});
for (const type of ['pointerdown','keydown','wheel','focusout','scroll','blur','resize']) {
  window.addEventListener(type,hideTip,{capture:true,passive:true});
}
onMedia('play',hideTip);
function showWaves(open) {
  $('#wavesDrawer').classList.toggle('hidden',!open);
  $('#showWaves').setAttribute('aria-expanded',String(open));
}
$('#showWaves').addEventListener('click',()=>showWaves($('#wavesDrawer').classList.contains('hidden')));
$('#hideWaves').addEventListener('click',()=>showWaves(false));

renderRoster();
updateTriageUI();
// Refresh shortcuts stay in the live session, including unsaved drawing gestures.
const resumeKey = 'lineup-resume-v1';
window.addEventListener('keydown', event => {
  if (!APP.tabs.length || event.altKey || event.isComposing) return;
  if (event.key !== 'F5' && !(event.code === 'KeyR' && (event.ctrlKey || event.metaKey))) return;
  event.preventDefault();
  if (!event.repeat) showToast('已保留目前畫面。要結束檢討，請按左上角「回到首頁」。');
}, true);

function forgetResume() {
  try { sessionStorage.removeItem(resumeKey); } catch { /* Storage can be disabled. */ }
}

// macOS window fullscreen is distinct from the web Fullscreen API. Safari
// can report display-mode: browser in both Spaces. Observe settled geometry.
function macWindowIsFull(win) {
  const {outerWidth:w,outerHeight:h,screen} = win;
  if (!screen?.width || !screen.height || !w || !h) return null;
  if (Math.abs(screen.width-w)>2) return false;
  if (Math.abs(screen.height-h)<=2) return true;
  // On notched displays the top safe area may stay outside the window.
  return h>screen.availHeight+2 && screen.height-h<=48 && h<screen.height;
}

let reloadingForWindow = false;
function canReloadReview() {
  const active = getActiveTab();
  return active && !active.loading && !active.problem && !returningHome &&
    !APP._reloadOnControllerChange && !APP._snapshotPending && !APP._organizationPickerOpen &&
    !APP._organizationPreparing && !APP._organizeRunning && !APP.lastOrganizationReport?.sessionResetRequired &&
    !APP._stageScrubbing && !APP._timelineScrubbing && !APP.isDrawing && !APP.pendingAnglePoints.length &&
    !APP.tabs.some(t=>Number.isFinite(t.waveDraftStart)) && !document.querySelector('dialog[open]') &&
    !dom.workspace.classList.contains('presentation-mode') && !webFullscreen() &&
    document.visibilityState==='visible';
}

function holdForWindowReload(worker, token, sources) {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const finish = ok => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(ok);
    };
    const timer = setTimeout(()=>finish(false),2000);
    channel.port1.onmessage = ({data}) => finish(data?.token===token && data.count===sources.length);
    channel.port1.onmessageerror = ()=>finish(false);
    try {
      worker.postMessage({type:'HOLD_REVIEW',token,sources},[channel.port2]);
    } catch { finish(false); }
  });
}

function observeMacWindow() {
  if (!isMacSafari()) return;
  let previous = macWindowIsFull(window);
  let timer, generation = 0;
  const inspect = async () => {
    if (webFullscreen() || document.visibilityState!=='visible' || reloadingForWindow) return;
    const full = macWindowIsFull(window);
    if (full===null || full===previous) return;
    const baseline = previous;
    previous = full;
    const ticket = ++generation;
    if (baseline===null || !getActiveTab()) return;
    const queue = importQueue;
    await queue;
    if (!canReloadReview() || ticket!==generation) return;
    const worker = navigator.serviceWorker?.controller;
    const token = newSessionId();
    const sources = reviewSources();
    const held = worker && await holdForWindowReload(worker,token,sources);
    if (ticket!==generation || !canReloadReview() || queue!==importQueue ||
        macWindowIsFull(window)!==full || sources.length!==APP.tabs.length ||
        sources.some((s,i)=>s.file!==APP.tabs[i].file || s.proxy!==APP.tabs[i].proxy)) return;
    // Never leave a live lesson unless the files and every edit can be restored.
    if (!held || worker!==navigator.serviceWorker?.controller || !checkpointReview(token)) {
      showToast('無法確認能接續檢討，已保留目前畫面。',4000);
      return;
    }
    reloadingForWindow = true;
    location.reload();
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(inspect,550);
  };
  window.addEventListener('resize',schedule);
  window.visualViewport?.addEventListener('resize',schedule);
  window.addEventListener('focus',schedule);
  document.addEventListener('visibilitychange',schedule);
  document.addEventListener('fullscreenchange',schedule);
  document.addEventListener('webkitfullscreenchange',schedule);
}

function reviewSources() {
  return APP.tabs.map(tab => ({...normalizeFileSource(tab), proxy:tab.proxy}));
}

function checkpointReview(windowToken = null) {
  const active = getActiveTab();
  if (!active || APP._organizeRunning || APP.lastOrganizationReport?.sessionResetRequired) return;
  if (!active.loading && !active.problem) active.currentTime = dom.video.currentTime;
  const token = windowToken || newSessionId();
  const checkpoint = {
    token, activeKey: active.key, time: active.currentTime, name: active.fileName,
    sort: APP.sort, batchFPS: APP.batchFPS, keys: APP.tabs.map(tab => tab.key),
    records: APP.tabs.map(serializableTab)
  };
  if (windowToken) {
    checkpoint.view = APP.stageView;
    checkpoint.tool = APP.currentTool;
    checkpoint.color = APP.currentColor;
    checkpoint.history = APP.history.map(entry => ({
      ...entry, id: APP.tabs.findIndex(tab => tab.id === entry.id)
    }));
  }
  // The tab stores only metadata. Keep an exact copy of recent edits even if
  // the browser interrupts an IndexedDB write during navigation.
  try {
    sessionStorage.setItem(resumeKey, JSON.stringify(checkpoint));
  } catch {
    if (windowToken) return false;
    delete checkpoint.records;
    try { sessionStorage.setItem(resumeKey, JSON.stringify(checkpoint)); } catch { return; }
  }
  if (windowToken) return true;
  const sources = reviewSources();
  try {
    navigator.serviceWorker?.controller?.postMessage({type:'HOLD_REVIEW', token, sources});
  } catch { /* Reconnect with the original folder if structured cloning fails. */ }
}

function takeReview(token) {
  const worker = navigator.serviceWorker?.controller;
  if (!worker) return Promise.resolve([]);
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const finish = sources => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(sources);
    };
    const timer = setTimeout(() => finish([]), 2500);
    channel.port1.onmessage = event => finish(event.data || []);
    try {
      worker.postMessage({type:'TAKE_REVIEW', token}, [channel.port2]);
    } catch { finish([]); }
  });
}

async function resumeReview() {
  let saved;
  try { saved = JSON.parse(sessionStorage.getItem(resumeKey)); } catch { return; }
  if (!saved?.keys?.length || performance.getEntriesByType('navigation')[0]?.type !== 'reload') {
    forgetResume();
    return;
  }
  const dialog = $('#resumeDialog');
  const status = $('#resumeText');
  const controls = $('#resumeControls');
  const sources = new Map();
  const expected = new Set(saved.keys);
  const records = new Map(saved.records?.map(record => [record.key,record]));
  const label = saved.name + ' · ' + formatClock(saved.time);
  status.textContent = label;
  dom.landing.classList.add('hidden');
  dialog.oncancel = event => event.preventDefault();
  dialog.showModal();
  let busy = false;
  async function reconnect(files) {
    if (busy || !dialog.open) return;
    busy = true;
    controls.classList.add('hidden');
    try {
      for (const entry of files) {
        const source = normalizeFileSource(entry);
        const key = fileKey(source.file, source.relativePath);
        if (expected.has(key)) sources.set(key, {...source, proxy:entry.proxy});
      }
      if (sources.size !== expected.size) {
        status.textContent = label + '。已找回 ' + sources.size + ' / ' + expected.size +
          ' 支，請重新選取原資料夾或影片以繼續。';
        return;
      }
      const tabs = await Promise.all(saved.keys.map(async key => {
        const source = sources.get(key);
        const tab = createTab(source);
        tab.proxy = source.proxy;
        hydrateTab(tab, records.get(key) || await readPersistedState(key));
        return tab;
      }));
      const active = tabs.find(tab => tab.key === saved.activeKey) || tabs[0];
      active.currentTime = saved.time;
      APP.sort = saved.sort;
      $('#sortClips').value = APP.sort;
      if (APP.sort === 'capture') await inspectDates(tabs);
      APP.batchFPS = saved.batchFPS;
      APP.sourceDirectoryHandle = tabs.find(tab => tab.rootDirectoryHandle)?.rootDirectoryHandle || null;
      APP.sourceDirectoryName = APP.sourceDirectoryHandle?.name || '';
      restoreRoster(tabs);
      APP.tabs = tabs;
      dom.workspace.classList.remove('hidden');
      await activateTab(active.id);
      if (saved.view && Number.isFinite(saved.view.scale) && Number.isFinite(saved.view.x) && Number.isFinite(saved.view.y)) {
        setStageView(stageViewAt(saved.view, saved.view.scale, 0, 0));
        if (saved.tool && Object.hasOwn(TOOL_LABELS,saved.tool)) setTool(saved.tool);
        if (saved.color) {
          APP.currentColor = saved.color;
          dom.colorPalette.querySelectorAll('.color-swatch').forEach(swatch => {
            const selected = swatch.dataset.color === saved.color;
            swatch.classList.toggle('active',selected);
            swatch.setAttribute('aria-pressed',String(selected));
          });
        }
        APP.history = (saved.history || []).filter(e=>tabs[e.id]).map(e=>({...e,id:tabs[e.id].id}));
        updateTriageUI();
      }
      dialog.close();
      forgetResume();
      showToast('已接續上次檢討 · ' + label, 2000);
    } catch {
      status.textContent = '讀取失敗，請重新連接原資料夾。';
    } finally {
      busy = false;
      controls.classList.remove('hidden');
    }
  }
  for (const id of ['resumeFolder','resumeFiles']) {
    const input = $('#'+id);
    input.onchange = () => {
      const files = Array.from(input.files);
      input.value = '';
      void reconnect(files);
    };
  }
  $('#resumeHome').onclick = () => {
    if (busy || !confirm('結束這次檢討，回到首頁？')) return;
    forgetResume();
    dialog.close();
    dom.landing.classList.remove('hidden');
  };
  await reconnect(await takeReview(saved.token));
}

let returningHome = false;
$('#returnHome').addEventListener('click', async () => {
  if (returningHome || APP._organizeRunning || APP._organizationPreparing) return;
  if (!confirm('儲存本次檢討並回到首頁？')) return;
  returningHome = true;
  dom.video.pause();
  dom.workspace.inert = true;
  try {
    await importQueue;
    await flushSessionPersistence();
    await resetSessionAfterOrganization({alreadySaved:true});
    APP.lastOrganizationReport = null;
    forgetResume();
    setTool('scrub');
    showWaves(false);
    dom.btnOpenSession.focus();
  } catch {
    showToast('儲存失敗，已保留目前畫面。請先匯出分析資料。', 5000);
  } finally {
    dom.workspace.inert = false;
    returningHome = false;
  }
});

$('#chooseResumeFolder').onclick = () => $('#resumeFolder').click();
$('#chooseResumeFiles').onclick = () => $('#resumeFiles').click();
showBrowserAdvice();
setupPWA();
observeMacWindow();
void resumeReview();
