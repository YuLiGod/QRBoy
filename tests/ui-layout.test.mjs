import test from "node:test";
import assert from "node:assert/strict";
import {
  Buttons,
  cardLayout,
  homeLayout,
  hudLayout,
  inRect,
  joystickArea,
  normalizeLayout,
  pauseLayout,
  resultLayout,
  settingsLayout,
  splitNotice,
  talentLayout,
  worldOffsetY,
  minimapRect,
  BOTTOM_HUD,
} from "../dist/assets/scripts/ui-layout.js";
import { HudDesign, HUD_LAYERS, BANNER_TIME } from "../dist/assets/scripts/hud-design.js";
import { Game, OPTIONS, MAX_RANK } from "../dist/assets/scripts/core.js";
import { TALENTS } from "../dist/assets/scripts/meta.js";
import { HEALTH_NOTICE } from "../dist/assets/scripts/platform.js";

const LAYOUTS = [
  { width: 420, height: 760, top: 0, bottom: 0 },
  { width: 420, height: 909, top: 50, bottom: 36 },
  { width: 420, height: 934, top: 30, bottom: 0 },
];
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (r, l) => r.x >= 0 && r.x + r.w <= 420 && r.y >= l.top && r.y + r.h <= l.height - l.bottom;

test("buttons confirm on release over the same target, cancel when sliding off", () => {
  const b = new Buttons();
  b.set([
    { id: "a", rect: { x: 0, y: 0, w: 100, h: 50 } },
    { id: "b", rect: { x: 0, y: 60, w: 100, h: 50 } },
    { id: "off", rect: { x: 200, y: 0, w: 50, h: 50 }, enabled: false },
  ]);
  assert.equal(b.start(10, 10, 1, 0, true), true);
  assert.equal(b.active, "a");
  assert.equal(b.busy, true);
  assert.deepEqual(b.end(20, 20, 1, 10), { owned: true, fired: "a" });
  // Slide to another button and release: nothing fires.
  b.start(10, 10, 2, 0, true);
  b.move(10, 80, 2);
  assert.equal(b.active, null);
  assert.deepEqual(b.end(10, 80, 2, 10), { owned: true, fired: null });
  // Slide back onto the pressed button re-arms it.
  b.start(10, 10, 3, 0, true);
  b.move(10, 80, 3);
  b.move(10, 20, 3);
  assert.equal(b.end(10, 20, 3, 10).fired, "a");
  // Disabled buttons never fire.
  b.start(210, 10, 4, 0, true);
  assert.equal(b.end(210, 10, 4, 10).fired, null);
  // Non-capturing start ignores misses (battle screen) and leaves move/end to others.
  assert.equal(b.start(300, 300, 5, 0, false), false);
  assert.equal(b.move(300, 300, 5), false);
  assert.equal(b.end(300, 300, 5, 0).owned, false);
});

test("guard swallows presses on freshly opened screens but keeps the touches owned", () => {
  const b = new Buttons();
  b.set([{ id: "card", rect: { x: 0, y: 0, w: 100, h: 100 } }]);
  b.guard(1000, 500);
  assert.equal(b.start(50, 50, 1, 1200, true), true);
  assert.equal(b.active, null);
  // Released after the guard: still not a confirmation (press happened during the guard).
  assert.deepEqual(b.end(50, 50, 1, 1600), { owned: true, fired: null });
  assert.equal(b.start(50, 50, 2, 1501, true), true);
  assert.equal(b.end(50, 50, 2, 1550).fired, "card");
  // Second finger while one is pressed is consumed but ignored.
  b.start(50, 50, 3, 2000, true);
  b.start(60, 60, 4, 2000, true);
  assert.deepEqual(b.end(60, 60, 4, 2001), { owned: true, fired: null });
  assert.equal(b.end(50, 50, 3, 2002).fired, "card");
  b.start(50, 50, 5, 3000, true);
  b.clear();
  assert.equal(b.end(50, 50, 5, 3001).owned, false);
});

test("layout normalisation, world offset and joystick area follow the safe area", () => {
  assert.deepEqual(normalizeLayout({ height: 500, top: -3, bottom: NaN }), { width: 420, height: 760, top: 0, bottom: 0 });
  assert.equal(worldOffsetY({ width: 420, height: 760, top: 0, bottom: 0 }), 0);
  assert.equal(worldOffsetY({ width: 420, height: 900, top: 0, bottom: 0 }), 70);
  for (const l of LAYOUTS) {
    const area = joystickArea(l);
    assert.equal(area.bottom, l.height - l.bottom - BOTTOM_HUD);
    assert.ok(area.top < area.bottom - 100);
    const hud = hudLayout(l);
    assert.equal(hud.bottomY, area.bottom);
    assert.ok(hud.pauseHit.y >= l.top - 1);
  }
});

test("HUD keeps the capsule, the mini-map and the pause target apart", () => {
  for (const l of LAYOUTS) {
    const capsule = { left: 318, top: l.top + 4, right: 412, bottom: l.top + 40 };
    const plain = hudLayout(l),
      narrow = hudLayout(l, capsule),
      map = minimapRect(l);
    assert.equal(plain.narrow, false);
    assert.equal(narrow.narrow, true);
    assert.ok(narrow.plaqueRight <= capsule.left - 4);
    const cap = { x: capsule.left, y: capsule.top, w: capsule.right - capsule.left, h: capsule.bottom - capsule.top };
    assert.ok(!overlap(narrow.pause, cap), "pause button under the capsule");
    assert.ok(!overlap(narrow.side, cap));
    assert.ok(!overlap(narrow.side, map), "side panel over the mini-map");
    assert.ok(!overlap(plain.pause, map));
    assert.ok(narrow.barRight > 79 + 150);
    assert.ok(narrow.levelX + 32 <= narrow.plaqueRight);
  }
});

test("every screen keeps its buttons inside the safe area without overlaps at 760 and 900+", () => {
  for (const l of LAYOUTS) {
    const home = homeLayout(l);
    const homeButtons = [home.start, home.talents, home.settings, home.record];
    const t = talentLayout(l, TALENTS.length);
    const s = settingsLayout(l);
    const p = pauseLayout(l);
    const r = resultLayout(l);
    const c = cardLayout(l);
    const groups = [
      homeButtons,
      [t.back, ...t.rows],
      [...s.rows, s.back],
      p.buttons,
      [r.again, r.home, r.share],
      [...c.cards, c.reroll],
    ];
    for (const group of groups)
      for (let i = 0; i < group.length; i++) {
        assert.ok(inside(group[i], l), `${JSON.stringify(group[i])} outside ${JSON.stringify(l)}`);
        for (let j = i + 1; j < group.length; j++) assert.ok(!overlap(group[i], group[j]));
      }
    assert.ok(home.help + 20 < home.notice, "help text above the health notice");
    assert.ok(home.start.y + home.start.h < home.talents.y);
    assert.ok(home.notice + 40 <= l.height - l.bottom);
    assert.ok(home.title - 30 > home.age.y + home.age.h);
    for (const b of p.buttons) assert.ok(inRect(p.panel, b.x, b.y) && inRect(p.panel, b.x + b.w, b.y + b.h));
    for (const b of [r.again, r.home, r.share]) assert.ok(inRect(r.panel, b.x + b.w, b.y + b.h));
    assert.ok(t.rows.at(-1).y + t.rows.at(-1).h <= l.height - l.bottom);
    assert.ok(c.help + 20 < c.cards[0].y && c.title < c.help);
    // Cards sit in the vertical middle of the safe area.
    const mid = c.cards[0].y + c.cards[0].h / 2;
    assert.ok(Math.abs(mid - (l.top + l.height - l.bottom) / 2 - 38) < 2);
    // Buy buttons stay inside their rows.
    for (const row of t.rows) {
      const buy = t.buy(row);
      assert.ok(inRect(row, buy.x, buy.y) && inRect(row, buy.x + buy.w, buy.y + buy.h));
    }
  }
});

test("health notice splits into two full sentences", () => {
  const lines = splitNotice(HEALTH_NOTICE);
  assert.equal(lines.length, 2);
  assert.equal(lines.join(""), HEALTH_NOTICE);
  assert.ok(lines.every((l) => l.length <= 30));
});

test("HUD draws eight seals with MAX_RANK dots and shifts with the safe area", () => {
  const g = new Game(7);
  g.ranks = { blade: 2, speed: MAX_RANK };
  const hud = new HudDesign();
  hud.setView({ height: 900, top: 40, bottom: 30 });
  const { shapes, texts } = hud.draw(g, 0.02);
  for (const c of OPTIONS) assert.ok(texts.some((t) => t.text === c.name));
  const dots = shapes.filter((s) => s.kind === "circle" && s.r === 2.2);
  assert.equal(dots.length, OPTIONS.length * MAX_RANK);
  assert.equal(dots.filter((s) => s.fill === "#edc576").length, 2 + MAX_RANK);
  const B = 900 - 30 - BOTTOM_HUD;
  assert.ok(dots.every((s) => s.y > B && s.y < 900 - 30));
  const title = texts.find((t) => t.text === "千刃小侠");
  assert.equal(title.y, 40 + 17);
  // Player foot bar follows the centred world frame.
  const foot = texts.find((t) => t.text === `${Math.ceil(g.player.hp)} / ${g.player.maxHp}`);
  assert.equal(foot.y, g.player.y - g.camera.y + 70 + 43 + 7);
});

test("HUD layers rebuild only when their key changes; the wave banner fades out", () => {
  const g = new Game(3);
  const hud = new HudDesign();
  const keys = {};
  const pass = (dt) => {
    const out = hud.layers(g, dt, keys);
    for (const l of out) keys[l.id] = l.key;
    return Object.fromEntries(out.map((l) => [l.id, l]));
  };
  let ls = pass(0);
  assert.deepEqual(Object.keys(ls), HUD_LAYERS);
  assert.ok(HUD_LAYERS.every((id) => !ls[id].skipped));
  ls = pass(0);
  assert.ok(HUD_LAYERS.every((id) => ls[id].skipped), "nothing changed → nothing rebuilt");
  g.player.hp -= 10;
  ls = pass(0.016);
  assert.equal(ls.stats.skipped, false);
  assert.equal(ls.frame.skipped, true);
  assert.equal(ls.seals.skipped, true);
  g.ranks.damage = 1;
  ls = pass(0.016);
  assert.equal(ls.seals.skipped, false);
  // A new wave name raises the banner, which then disappears.
  g.waveName = "四面埋伏";
  ls = pass(0.016);
  assert.ok(ls.banner.texts.some((t) => t.text === "四面埋伏"));
  for (let t = 0; t < BANNER_TIME + 0.5; t += 0.1) ls = pass(0.1);
  ls = hud.layers(g, 0.1);
  assert.equal(ls.find((l) => l.id === "banner").texts.length, 0);
  // Revives are shown while available.
  g.revives = 1;
  assert.ok(hud.draw(g, 0).texts.some((t) => t.text === "还魂 ×1"));
});
