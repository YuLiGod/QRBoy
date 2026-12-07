import { test as nodeTest, afterEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Compiled by `tsc -p tsconfig.preview.json` (assets/scripts/platform.ts must be in its include list).
// QRBOY_PLATFORM_JS lets the module be checked from a temporary build directory.
const target = process.env.QRBOY_PLATFORM_JS
  ? new URL(`file://${process.env.QRBOY_PLATFORM_JS}`)
  : new URL("../dist/assets/scripts/platform.js", import.meta.url);

// Until tsconfig.preview.json includes platform.ts the compiled file is absent: skip loudly instead of
// breaking `npm test` for everyone else.
const compiled = existsSync(fileURLToPath(target));
const test = compiled
  ? nodeTest
  : (name) => nodeTest(name, { skip: "dist/assets/scripts/platform.js missing: add platform.ts to tsconfig.preview.json include" });

// Every test gets a fresh module instance (module state = init flag, caches, throttle clock).
let seq = 0;
const fresh = () => import(`${target.href}?case=${++seq}`);

function fakeWx(overrides = {}) {
  const storage = new Map();
  const handlers = {};
  const calls = [];
  const rec = (name) => (arg) => {
    calls.push([name, arg]);
  };
  const on = (name) => (cb) => {
    (handlers[name] ??= []).push(cb);
  };
  const wx = {
    storage,
    handlers,
    calls,
    fire: (name, arg) => (handlers[name] ?? []).map((cb) => cb(arg)),
    count: (name) => calls.filter((c) => c[0] === name).length,
    getStorageSync: (k) => (storage.has(k) ? storage.get(k) : ""),
    setStorageSync: (k, v) => storage.set(k, v),
    showShareMenu: rec("showShareMenu"),
    shareAppMessage: rec("shareAppMessage"),
    vibrateShort: rec("vibrateShort"),
    setKeepScreenOn: rec("setKeepScreenOn"),
    reportEvent: (id, data) => calls.push(["reportEvent", { id, data }]),
    getRealtimeLogManager: () => ({
      info: (...a) => calls.push(["log.info", a]),
      error: (...a) => calls.push(["log.error", a]),
    }),
    getWindowInfo: () => ({
      windowWidth: 393,
      windowHeight: 873,
      statusBarHeight: 30,
      safeArea: { top: 35, bottom: 849, left: 0, right: 393, width: 393, height: 814 },
    }),
    getMenuButtonBoundingClientRect: () => ({ left: 300, top: 40, right: 387, bottom: 72, width: 87, height: 32 }),
  };
  for (const n of [
    "onShareAppMessage",
    "onShareTimeline",
    "onError",
    "onUnhandledRejection",
    "onHide",
    "onShow",
    "onAudioInterruptionBegin",
    "onAudioInterruptionEnd",
    "onWindowResize",
  ])
    wx[n] = on(n);
  return Object.assign(wx, overrides);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

afterEach(() => {
  delete globalThis.wx;
});

test("health notice and age rating constants", async () => {
  const m = await fresh();
  assert.equal(
    m.HEALTH_NOTICE,
    "抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。",
  );
  assert.match(m.AGE_RATING, /^(8|12|16)\+$/);
});

test("init wires WeChat share, errors, lifecycle, audio and keep-screen-on exactly once", async () => {
  const wx = (globalThis.wx = fakeWx());
  const { Platform } = await fresh();
  assert.equal(Platform.isWechat, true);
  Platform.init();
  Platform.init();
  Platform.init();
  assert.equal(wx.count("showShareMenu"), 1);
  const menu = wx.calls.find((c) => c[0] === "showShareMenu")[1];
  assert.equal(menu.withShareTicket, true);
  assert.deepEqual(menu.menus, ["shareAppMessage", "shareTimeline"]);
  assert.equal(wx.count("setKeepScreenOn"), 1);
  for (const n of ["onShareAppMessage", "onShareTimeline", "onError", "onUnhandledRejection", "onHide", "onShow"])
    assert.equal(wx.handlers[n]?.length, 1, n);

  const [msg] = wx.fire("onShareAppMessage");
  assert.equal(typeof msg.title, "string");
  assert.ok(msg.title.length > 0);
  Platform.setShareContent("我撑了 300 秒", "https://example.com/s.png");
  assert.deepEqual(wx.fire("onShareAppMessage")[0], { title: "我撑了 300 秒", imageUrl: "https://example.com/s.png" });
  assert.equal(wx.fire("onShareTimeline")[0].title, "我撑了 300 秒");

  const log = [];
  const off = Platform.onHide(() => log.push("hide"));
  Platform.onShow(() => log.push("show"));
  Platform.onAudioInterrupt(() => log.push("audio-begin"));
  Platform.onAudioResume(() => log.push("audio-end"));
  wx.fire("onHide");
  wx.fire("onHide"); // duplicate hide is collapsed
  wx.fire("onShow");
  wx.fire("onAudioInterruptionBegin");
  wx.fire("onAudioInterruptionEnd");
  assert.deepEqual(log, ["hide", "show", "audio-begin", "audio-end"]);
  assert.equal(wx.count("setKeepScreenOn"), 2, "keep-screen-on re-applied on show");
  off();
  wx.fire("onHide");
  assert.deepEqual(log, ["hide", "show", "audio-begin", "audio-end"]);

  // A throwing listener must not break the others; it is reported as an error event.
  Platform.onShow(() => {
    throw new Error("boom");
  });
  Platform.onShow(() => log.push("show2"));
  wx.fire("onShow");
  assert.equal(log.at(-1), "show2");
  assert.ok(Platform.recentEvents.some((e) => e.event === "error" && e.data.msg === "boom"));

  wx.fire("onError", "TypeError: x is undefined");
  wx.fire("onUnhandledRejection", { reason: new Error("net") });
  const errors = wx.calls.filter((c) => c[0] === "reportEvent" && c[1].id === "error").map((c) => c[1].data.msg);
  assert.ok(errors.includes("TypeError: x is undefined"));
  assert.ok(errors.includes("net"));
  assert.ok(wx.count("log.error") >= 3);
});

test("error reports are de-duplicated and capped", async () => {
  const wx = (globalThis.wx = fakeWx());
  const { Platform } = await fresh();
  Platform.init();
  for (let i = 0; i < 5; i++) wx.fire("onError", "same");
  for (let i = 0; i < 50; i++) wx.fire("onError", `err ${i}`);
  assert.equal(Platform.eventCounts.error, 20);
});

test("WeChat storage uses the qrboy. prefix and JSON, with type-checked fallback", async () => {
  const wx = (globalThis.wx = fakeWx());
  const { Platform } = await fresh();
  assert.deepEqual(Platform.load("meta", { coins: 0 }), { coins: 0 });
  Platform.save("meta", { coins: 12, best: { time: 99 } });
  assert.equal(wx.storage.get("qrboy.meta"), JSON.stringify({ coins: 12, best: { time: 99 } }));
  assert.deepEqual(Platform.load("meta", { coins: 0 }), { coins: 12, best: { time: 99 } });
  Platform.save("n", 5);
  assert.equal(Platform.load("n", 0), 5);
  wx.storage.set("qrboy.bad", "{not json");
  assert.equal(Platform.load("bad", 7), 7);
  wx.storage.set("qrboy.wrongType", JSON.stringify("text"));
  assert.deepEqual(Platform.load("wrongType", { a: 1 }), { a: 1 });
  wx.storage.set("qrboy.arr", JSON.stringify({ a: 1 }));
  assert.deepEqual(Platform.load("arr", []), []);
});

test("storage failures never throw and keep an in-memory copy", async () => {
  globalThis.wx = fakeWx({
    getStorageSync: () => {
      throw new Error("io");
    },
    setStorageSync: () => {
      throw new Error("quota");
    },
  });
  const { Platform } = await fresh();
  assert.doesNotThrow(() => Platform.save("k", { v: 1 }));
  assert.deepEqual(Platform.load("k", null), { v: 1 });
  assert.doesNotThrow(() => Platform.save("cyclic", (() => { const o = {}; o.o = o; return o; })()));
  assert.equal(Platform.load("cyclic", 3), 3);
});

test("settings default to all on, persist, merge defaults and notify", async () => {
  const wx = (globalThis.wx = fakeWx());
  let { Platform } = await fresh();
  assert.deepEqual({ ...Platform.settings }, { sound: true, music: true, vibration: true });
  Platform.settings.music = false;
  Platform.saveSettings();
  assert.deepEqual(JSON.parse(wx.storage.get("qrboy.settings")), { sound: true, music: false, vibration: true });
  const seen = [];
  Platform.onSettingsChange((s) => seen.push({ ...s }));
  Platform.setSetting("sound", false);
  assert.deepEqual(seen, [{ sound: false, music: false, vibration: true }]);

  // A new launch reads the stored settings; missing/invalid fields fall back to defaults.
  wx.storage.set("qrboy.settings", JSON.stringify({ sound: false, vibration: "nope" }));
  ({ Platform } = await fresh());
  assert.deepEqual({ ...Platform.settings }, { sound: false, music: true, vibration: true });
});

test("vibration respects the setting and is throttled", async () => {
  const wx = (globalThis.wx = fakeWx());
  const { Platform } = await fresh();
  Platform.vibrate("light");
  Platform.vibrate("light");
  Platform.vibrate("light");
  assert.equal(wx.count("vibrateShort"), 1);
  assert.equal(wx.calls.find((c) => c[0] === "vibrateShort")[1].type, "light");
  Platform.vibrate("heavy"); // heavy may follow a light one immediately
  Platform.vibrate("heavy");
  assert.equal(wx.count("vibrateShort"), 2);
  assert.equal(wx.calls.filter((c) => c[0] === "vibrateShort")[1][1].type, "heavy");
  await sleep(Platform.vibrateGap + 15);
  Platform.vibrate("light");
  assert.equal(wx.count("vibrateShort"), 3);

  Platform.setSetting("vibration", false);
  await sleep(Platform.vibrateGap + 15);
  Platform.vibrate("heavy");
  assert.equal(wx.count("vibrateShort"), 3);
});

test("track buffers the last 50 events, counts them and reports configured ones", async () => {
  const wx = (globalThis.wx = fakeWx());
  const { Platform, EVENTS } = await fresh();
  Platform.track(EVENTS.runEnd, { time: 312.4567, kills: 120, level: 9, cause: "boss" });
  const rep = wx.calls.find((c) => c[0] === "reportEvent")[1];
  assert.deepEqual(rep, { id: "run_end", data: { time: 312.457, kills: 120, level: 9, cause: "boss" } });
  Platform.track("debug_only", { x: 1 });
  assert.equal(wx.calls.filter((c) => c[0] === "reportEvent").length, 1, "unconfigured events are not reported");
  assert.ok(wx.calls.some((c) => c[0] === "log.info" && c[1][0] === "debug_only"));
  for (let i = 0; i < 60; i++) Platform.track(EVENTS.upgradePick, { id: `opt${i}`, level: i });
  assert.equal(Platform.recentEvents.length, 50);
  assert.equal(Platform.recentEvents.at(-1).data.id, "opt59");
  assert.equal(Platform.eventCounts.upgrade_pick, 60);
  assert.equal(Platform.eventCounts.run_end, 1);
});

test("track survives a failing wx.reportEvent", async () => {
  globalThis.wx = fakeWx({
    reportEvent: () => {
      throw new Error("event not configured");
    },
    getRealtimeLogManager: undefined,
  });
  const { Platform } = await fresh();
  assert.doesNotThrow(() => Platform.track("run_start", { seed: 1 }));
  assert.equal(Platform.eventCounts.run_start, 1);
});

test("safeInsets converts WeChat safe area to 420-wide design units", async () => {
  const wx = (globalThis.wx = fakeWx());
  const { Platform } = await fresh();
  const s = 420 / 393;
  const i = Platform.safeInsets();
  assert.ok(Math.abs(i.top - 35 * s) < 0.1, `top ${i.top}`);
  assert.ok(Math.abs(i.bottom - (873 - 849) * s) < 0.1, `bottom ${i.bottom}`);
  const mb = Platform.menuButton();
  assert.ok(Math.abs(mb.left - 300 * s) < 0.01 && Math.abs(mb.bottom - 72 * s) < 0.01);

  // Falls back to getSystemInfoSync; status bar used when safeArea.top is 0; window resize invalidates the cache.
  delete wx.getWindowInfo;
  wx.getSystemInfoSync = () => ({ windowWidth: 420, windowHeight: 900, statusBarHeight: 24, safeArea: { top: 0, bottom: 900 } });
  Platform.init();
  wx.fire("onWindowResize");
  assert.deepEqual(Platform.safeInsets(), { top: 24, bottom: 0 });
});

test("without wx everything degrades to no-ops and memory storage", async () => {
  delete globalThis.wx;
  const { Platform } = await fresh();
  assert.equal(Platform.isWechat, false);
  assert.doesNotThrow(() => {
    Platform.init();
    Platform.init();
    Platform.vibrate("heavy");
    Platform.share("hi");
    Platform.track("run_start");
    Platform.saveSettings();
  });
  Platform.save("best", { time: 10 });
  assert.deepEqual(Platform.load("best", { time: 0 }), { time: 10 });
  assert.deepEqual(Platform.load("missing", [1]), [1]);
  assert.deepEqual(Platform.safeInsets(), { top: 0, bottom: 0 });
  assert.equal(Platform.menuButton(), null);
  assert.equal(Platform.recentEvents.length, 1);
});
