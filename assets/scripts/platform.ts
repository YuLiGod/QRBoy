// Platform layer: WeChat mini-game / browser / Node (unit tests).
// Deliberately does NOT import "cc" so that Node tests and the browser preview can load it.
// Every platform call is wrapped in try/catch: a missing or failing API degrades to a no-op.

// `wx` is a global only inside WeChat. Module-local declaration; resolved at runtime via `typeof`.
declare const wx: any;

export interface Settings {
  sound: boolean;
  music: boolean;
  vibration: boolean;
}

export type VibrateKind = "light" | "heavy";
export type TrackData = Record<string, string | number>;
export interface TrackedEvent {
  event: string;
  data: TrackData;
  t: number;
}
export interface Insets {
  top: number;
  bottom: number;
}
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PlatformApi {
  /** Share menu, error reporting, lifecycle, audio interruption, keep-screen-on. Idempotent. */
  init(): void;
  /** App goes to background (wx.onHide; browser: visibilitychange hidden / blur). Returns an unsubscribe fn. */
  onHide(cb: () => void): () => void;
  /** App returns to foreground (wx.onShow; browser: visibilitychange visible / focus). Returns an unsubscribe fn. */
  onShow(cb: () => void): () => void;
  /** Audio was interrupted by a call / alarm / other app (wx.onAudioInterruptionBegin). WeChat only. */
  onAudioInterrupt(cb: () => void): () => void;
  /** Audio interruption ended (wx.onAudioInterruptionEnd): resume music here. WeChat only. */
  onAudioResume(cb: () => void): () => void;
  /** Short vibration. Respects settings.vibration; throttled to one per `vibrateGap` ms (heavy may follow light). */
  vibrate(kind: VibrateKind): void;
  /** Minimum ms between vibrations (default 60). */
  vibrateGap: number;
  /** Read a JSON value stored under "qrboy.<key>"; returns fallback if missing / corrupted / wrong type. */
  load<T>(key: string, fallback: T): T;
  /** Write a JSON value under "qrboy.<key>". Never throws. */
  save(key: string, value: unknown): void;
  /** Persisted user settings (loaded lazily, defaults all true). Mutate then call saveSettings(). */
  readonly settings: Settings;
  saveSettings(): void;
  /** Convenience: set one field, persist, notify onSettingsChange listeners. */
  setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void;
  onSettingsChange(cb: (s: Settings) => void): () => void;
  /** Analytics. WeChat: wx.reportEvent (only for names in reportEvents) + realtime log; browser: console.debug when debug. */
  track(event: string, data?: TrackData): void;
  /** Event names forwarded to wx.reportEvent (must be configured in the WeChat admin console). */
  reportEvents: Set<string>;
  /** Last 50 tracked events, newest last (debug aid). */
  readonly recentEvents: readonly TrackedEvent[];
  /** Count per event name since launch (debug aid). */
  readonly eventCounts: Readonly<Record<string, number>>;
  /** Log tracked events to console.debug outside WeChat. */
  debug: boolean;
  /** Active share (wx.shareAppMessage; browser: navigator.share if present). */
  share(title?: string): void;
  /** Content used by the share menu (forward / timeline) and by share() defaults. */
  setShareContent(title: string, imageUrl?: string, query?: string): void;
  /** Safe-area paddings in design units (design width 420). 0 outside WeChat when unknown. */
  safeInsets(): Insets;
  /** WeChat capsule (menu button) rect in design units (y down from the top), or null outside WeChat. */
  menuButton(): Rect | null;
  readonly isWechat: boolean;
}

export const DESIGN_WIDTH = 420;
export const STORAGE_PREFIX = "qrboy.";

/** 国家新闻出版署《健康游戏忠告》标准全文，须原文展示在启动/登录界面。 */
export const HEALTH_NOTICE =
  "抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。";

/** 适龄提示（中国音像与数字出版协会《网络游戏适龄提示》8+/12+/16+）。须以实际申报结果为准。 */
export const AGE_RATING = "8+";

/** Suggested analytics event names (configure the same ids in WeChat 后台 We分析 → 事件管理). */
export const EVENTS = {
  runStart: "run_start",
  runEnd: "run_end",
  upgradePick: "upgrade_pick",
  talentBuy: "talent_buy",
  error: "error",
} as const;

export const DEFAULT_SHARE_TITLE = "千刃小侠：刀阵护身，看你能撑多久！";

const RECENT_MAX = 50;
const ERROR_MAX = 20;
const DEFAULT_SETTINGS: Settings = { sound: true, music: true, vibration: true };

const G: any =
  typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : {};
const noop = () => {};

function wxApi(): any {
  try {
    if (typeof wx !== "undefined" && wx) return wx;
  } catch {
    // ignore
  }
  return G.wx || null;
}

function hasWindow(): boolean {
  return typeof G.window !== "undefined" && typeof G.document !== "undefined";
}

function now(): number {
  return Date.now();
}

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

/* ---------------- listeners ---------------- */

type Listener<A extends unknown[] = []> = (...args: A) => void;

class Emitter<A extends unknown[] = []> {
  private list: Listener<A>[] = [];
  add(cb: Listener<A>): () => void {
    this.list.push(cb);
    return () => {
      const i = this.list.indexOf(cb);
      if (i >= 0) this.list.splice(i, 1);
    };
  }
  emit(...args: A) {
    for (const cb of this.list.slice()) {
      try {
        cb(...args);
      } catch (e) {
        reportError("listener", e);
      }
    }
  }
}

const hideEmitter = new Emitter();
const showEmitter = new Emitter();
const audioBeginEmitter = new Emitter();
const audioEndEmitter = new Emitter();
const settingsEmitter = new Emitter<[Settings]>();

let hidden = false;
function fireHide() {
  if (hidden) return;
  hidden = true;
  hideEmitter.emit();
}
function fireShow() {
  if (!hidden) return;
  hidden = false;
  showEmitter.emit();
}

/* ---------------- storage ---------------- */

const memory = new Map<string, string>();
let lsCache: Storage | null | undefined;

function localStore(): Storage | null {
  if (lsCache !== undefined) return lsCache;
  lsCache = null;
  // Only probe in a browser: Node 22+ emits warnings when touching globalThis.localStorage.
  if (!hasWindow()) return lsCache;
  try {
    const ls: Storage | undefined = G.localStorage;
    if (ls) {
      const probe = STORAGE_PREFIX + "__probe";
      ls.setItem(probe, "1");
      ls.removeItem(probe);
      lsCache = ls;
    }
  } catch {
    lsCache = null;
  }
  return lsCache;
}

function readRaw(key: string): string | null {
  const k = STORAGE_PREFIX + key;
  try {
    const w = wxApi();
    if (w && typeof w.getStorageSync === "function") {
      const v = w.getStorageSync(k);
      if (typeof v === "string" && v !== "") return v;
      return memory.has(k) ? memory.get(k)! : null;
    }
    const ls = localStore();
    if (ls) {
      const v = ls.getItem(k);
      if (v !== null) return v;
    }
  } catch {
    // fall through to memory
  }
  return memory.has(k) ? memory.get(k)! : null;
}

function writeRaw(key: string, raw: string) {
  const k = STORAGE_PREFIX + key;
  memory.set(k, raw);
  try {
    const w = wxApi();
    if (w && typeof w.setStorageSync === "function") {
      w.setStorageSync(k, raw);
      return;
    }
    const ls = localStore();
    if (ls) ls.setItem(k, raw);
  } catch {
    // quota exceeded / sandboxed: memory copy keeps the session consistent
  }
}

function sameShape(value: unknown, fallback: unknown): boolean {
  if (fallback === null || fallback === undefined) return true;
  if (Array.isArray(fallback)) return Array.isArray(value);
  if (typeof fallback === "object") return value !== null && typeof value === "object" && !Array.isArray(value);
  return typeof value === typeof fallback;
}

function load<T>(key: string, fallback: T): T {
  const raw = readRaw(key);
  if (raw === null) return fallback;
  try {
    const v = JSON.parse(raw);
    return sameShape(v, fallback) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown) {
  let raw: string;
  try {
    raw = JSON.stringify(value);
  } catch {
    return;
  }
  if (raw === undefined) return;
  writeRaw(key, raw);
}

/* ---------------- settings ---------------- */

let settingsCache: Settings | null = null;
function settings(): Settings {
  if (!settingsCache) {
    const stored = load<Partial<Settings>>("settings", {});
    settingsCache = { ...DEFAULT_SETTINGS };
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[])
      if (typeof stored[k] === "boolean") settingsCache[k] = stored[k] as boolean;
  }
  return settingsCache;
}

/* ---------------- analytics ---------------- */

const recent: TrackedEvent[] = [];
const counts: Record<string, number> = {};
let realtimeLog: any;
let errorCount = 0;
const errorSeen = new Set<string>();
let reporting = false;

function rtLog(): any {
  if (realtimeLog !== undefined) return realtimeLog;
  realtimeLog = null;
  const w = wxApi();
  if (w && typeof w.getRealtimeLogManager === "function") realtimeLog = safe(() => w.getRealtimeLogManager() || null, null);
  return realtimeLog;
}

function cleanData(data?: Record<string, unknown>): TrackData {
  const out: TrackData = {};
  if (!data) return out;
  for (const k of Object.keys(data)) {
    const v = data[k];
    if (typeof v === "number") out[k] = Number.isFinite(v) ? Math.round(v * 1000) / 1000 : 0;
    else if (typeof v === "string") out[k] = v.length > 200 ? v.slice(0, 200) : v;
    else if (typeof v === "boolean") out[k] = v ? 1 : 0;
  }
  return out;
}

const reportEvents = new Set<string>(Object.values(EVENTS));

function track(event: string, data?: TrackData) {
  const clean = cleanData(data);
  recent.push({ event, data: clean, t: now() });
  if (recent.length > RECENT_MAX) recent.splice(0, recent.length - RECENT_MAX);
  counts[event] = (counts[event] || 0) + 1;
  const w = wxApi();
  if (w) {
    if (reportEvents.has(event) && typeof w.reportEvent === "function") {
      try {
        w.reportEvent(event, clean);
      } catch {
        // event not configured in admin console / old base library: ignore
      }
    }
    const log = rtLog();
    if (log) {
      try {
        if (event === EVENTS.error) log.error?.(event, clean);
        else log.info?.(event, clean);
      } catch {
        // ignore
      }
    }
  } else if (Platform.debug) {
    try {
      console.debug("[track]", event, clean);
    } catch {
      // ignore
    }
  }
}

function errorText(e: unknown): { msg: string; stack: string } {
  if (e && typeof e === "object") {
    const o = e as any;
    const msg = String(o.message ?? o.reason?.message ?? o.reason ?? o.errMsg ?? "unknown");
    const stack = String(o.stack ?? o.reason?.stack ?? o.error?.stack ?? "");
    return { msg, stack };
  }
  return { msg: String(e), stack: "" };
}

function reportError(source: string, e: unknown) {
  if (reporting) return; // never recurse from inside the reporter
  reporting = true;
  try {
    const { msg, stack } = errorText(e);
    const key = source + "|" + msg;
    if (errorSeen.has(key) || errorCount >= ERROR_MAX) return;
    errorSeen.add(key);
    errorCount++;
    track(EVENTS.error, { source, msg: msg.slice(0, 200), stack: stack.slice(0, 200) });
  } catch {
    // ignore
  } finally {
    reporting = false;
  }
}

/* ---------------- share ---------------- */

const shareContent: { title: string; imageUrl?: string; query?: string } = { title: DEFAULT_SHARE_TITLE };

function shareOptions(title?: string) {
  const o: Record<string, string> = { title: title || shareContent.title };
  if (shareContent.imageUrl) o.imageUrl = shareContent.imageUrl;
  if (shareContent.query) o.query = shareContent.query;
  return o;
}

function share(title?: string) {
  const w = wxApi();
  if (w) {
    if (typeof w.shareAppMessage === "function")
      safe(() => w.shareAppMessage({ ...shareOptions(title), fail: noop }), undefined);
    return;
  }
  const nav: any = G.navigator;
  if (nav && typeof nav.share === "function") {
    try {
      const url = G.location?.href;
      const p = nav.share(url ? { title: title || shareContent.title, url } : { title: title || shareContent.title });
      if (p && typeof p.catch === "function") p.catch(noop); // user cancelled
    } catch {
      // ignore
    }
  }
}

/* ---------------- vibration ---------------- */

let lastVibrate = -Infinity;
let lastKind: VibrateKind | null = null;

function vibrate(kind: VibrateKind) {
  if (!settings().vibration) return;
  const t = now();
  const gap = t - lastVibrate;
  if (gap < Platform.vibrateGap && !(kind === "heavy" && lastKind === "light")) return;
  lastVibrate = t;
  lastKind = kind;
  const w = wxApi();
  if (w) {
    if (typeof w.vibrateShort === "function") safe(() => w.vibrateShort({ type: kind, fail: noop }), undefined);
    return;
  }
  const nav: any = G.navigator;
  if (!nav || typeof nav.vibrate !== "function") return;
  // Chrome logs an intervention warning when vibrating before the first user gesture.
  if (nav.userActivation && !nav.userActivation.hasBeenActive) return;
  safe(() => nav.vibrate(kind === "heavy" ? 40 : 15), false);
}

/* ---------------- safe area ---------------- */

let insetsCache: Insets | null = null;
let capsuleCache: Rect | null | undefined;

function windowInfo(w: any): any {
  if (typeof w.getWindowInfo === "function") {
    const info = safe(() => w.getWindowInfo(), null);
    if (info) return info;
  }
  if (typeof w.getSystemInfoSync === "function") return safe(() => w.getSystemInfoSync(), null);
  return null;
}

function clampInset(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 0;
  return Math.min(Math.round(v * 10) / 10, 160);
}

function computeInsets(): Insets {
  const w = wxApi();
  if (w) {
    const info = windowInfo(w);
    const width = info && (info.windowWidth || info.screenWidth);
    if (!info || !width) return { top: 0, bottom: 0 };
    const scale = DESIGN_WIDTH / width;
    const height = info.windowHeight || info.screenHeight || 0;
    const sa = info.safeArea;
    // Some Android builds report safeArea.top = 0 while the status bar still overlays the game.
    const top = Math.max(sa && typeof sa.top === "number" ? sa.top : 0, info.statusBarHeight || 0);
    const bottom = sa && typeof sa.bottom === "number" && height ? height - sa.bottom : 0;
    return { top: clampInset(top * scale), bottom: clampInset(bottom * scale) };
  }
  if (!hasWindow()) return { top: 0, bottom: 0 };
  try {
    const doc = G.document;
    const width = G.innerWidth || doc.documentElement?.clientWidth;
    if (!doc.body || !width || typeof G.getComputedStyle !== "function") return { top: 0, bottom: 0 };
    const el = doc.createElement("div");
    el.style.cssText =
      "position:fixed;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)";
    doc.body.appendChild(el);
    const cs = G.getComputedStyle(el);
    const top = parseFloat(cs.paddingTop) || 0,
      bottom = parseFloat(cs.paddingBottom) || 0;
    doc.body.removeChild(el);
    const scale = DESIGN_WIDTH / width;
    return { top: clampInset(top * scale), bottom: clampInset(bottom * scale) };
  } catch {
    return { top: 0, bottom: 0 };
  }
}

function safeInsets(): Insets {
  if (!insetsCache) insetsCache = computeInsets();
  return { top: insetsCache.top, bottom: insetsCache.bottom };
}

function menuButton(): Rect | null {
  if (capsuleCache !== undefined) return capsuleCache && { ...capsuleCache };
  capsuleCache = null;
  const w = wxApi();
  if (w && typeof w.getMenuButtonBoundingClientRect === "function") {
    const r = safe(() => w.getMenuButtonBoundingClientRect(), null);
    const info = windowInfo(w);
    const width = info && (info.windowWidth || info.screenWidth);
    if (r && width && r.width > 0) {
      const s = DESIGN_WIDTH / width;
      capsuleCache = { left: r.left * s, top: r.top * s, right: r.right * s, bottom: r.bottom * s };
    }
  }
  return capsuleCache && { ...capsuleCache };
}

function invalidateLayout() {
  insetsCache = null;
  capsuleCache = undefined;
}

/* ---------------- init ---------------- */

let initialized = false;

function keepScreenOn(w: any) {
  if (typeof w.setKeepScreenOn === "function") safe(() => w.setKeepScreenOn({ keepScreenOn: true, fail: noop }), undefined);
}

function initWechat(w: any) {
  const on = (name: string, cb: (...a: any[]) => void) => {
    if (typeof w[name] === "function") safe(() => w[name](cb), undefined);
  };
  if (typeof w.showShareMenu === "function")
    safe(
      () => w.showShareMenu({ withShareTicket: true, menus: ["shareAppMessage", "shareTimeline"], fail: noop }),
      undefined,
    );
  on("onShareAppMessage", () => shareOptions());
  on("onShareTimeline", () => {
    const o = shareOptions();
    return { title: o.title, imageUrl: o.imageUrl, query: o.query };
  });
  on("onError", (res: any) => reportError("onError", typeof res === "string" ? { message: res } : res));
  on("onUnhandledRejection", (res: any) => reportError("unhandledRejection", res));
  on("onHide", () => fireHide());
  on("onShow", () => {
    keepScreenOn(w); // re-assert after returning from background
    fireShow();
  });
  on("onAudioInterruptionBegin", () => audioBeginEmitter.emit());
  on("onAudioInterruptionEnd", () => audioEndEmitter.emit());
  on("onWindowResize", () => invalidateLayout());
  keepScreenOn(w);
}

function initBrowser() {
  const win = G.window,
    doc = G.document;
  try {
    doc.addEventListener("visibilitychange", () => (doc.visibilityState === "hidden" ? fireHide() : fireShow()));
    win.addEventListener("blur", () => fireHide());
    win.addEventListener("focus", () => fireShow());
    win.addEventListener("pagehide", () => fireHide());
    win.addEventListener("resize", () => invalidateLayout());
    win.addEventListener("error", (e: any) => reportError("window.onerror", e?.error || { message: e?.message }));
    win.addEventListener("unhandledrejection", (e: any) => reportError("unhandledRejection", { reason: e?.reason }));
  } catch {
    // ignore
  }
}

function init() {
  if (initialized) return;
  initialized = true;
  const w = wxApi();
  if (w) initWechat(w);
  else if (hasWindow()) initBrowser();
}

/* ---------------- facade ---------------- */

export const Platform: PlatformApi = {
  init,
  onHide: (cb) => hideEmitter.add(cb),
  onShow: (cb) => showEmitter.add(cb),
  onAudioInterrupt: (cb) => audioBeginEmitter.add(cb),
  onAudioResume: (cb) => audioEndEmitter.add(cb),
  vibrate,
  vibrateGap: 60,
  load,
  save,
  get settings() {
    return settings();
  },
  saveSettings() {
    save("settings", settings());
  },
  setSetting(key, value) {
    const s = settings();
    s[key] = value;
    save("settings", s);
    settingsEmitter.emit(s);
  },
  onSettingsChange: (cb) => settingsEmitter.add(cb),
  track,
  reportEvents,
  get recentEvents() {
    return recent;
  },
  get eventCounts() {
    return counts;
  },
  debug: false,
  share,
  setShareContent(title, imageUrl, query) {
    shareContent.title = title || DEFAULT_SHARE_TITLE;
    shareContent.imageUrl = imageUrl;
    shareContent.query = query;
  },
  safeInsets,
  menuButton,
  get isWechat() {
    return !!wxApi();
  },
};
