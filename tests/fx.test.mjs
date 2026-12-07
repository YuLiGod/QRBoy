import { test } from "node:test";
import assert from "node:assert/strict";
import { Game } from "../dist/assets/scripts/core.js";
import { BEHAVIOR } from "../dist/assets/scripts/config.js";
import {
  buildFxAtlas,
  telegraphs,
  effectStyle,
  FxWorld,
  Shake,
  SHAKE,
} from "../dist/assets/scripts/fx.js";

function quiet(seed = 7) {
  const g = new Game(seed);
  g.enemies = [];
  g.spawnClock = g.eliteClock = g.nextBossAt = g.bladeDropClock = g.nextWaveAt = 9999;
  return g;
}

test("fx atlas packs every region inside the texture with visible pixels", () => {
  const a = buildFxAtlas();
  assert.equal(a.data.length, a.width * a.height * 4);
  for (const [name, r] of Object.entries(a.regions)) {
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= a.width && r.y + r.h <= a.height, name);
    let alpha = 0;
    for (let j = r.y; j < r.y + r.h; j++)
      for (let i = r.x; i < r.x + r.w; i++) alpha = Math.max(alpha, a.data[(j * a.width + i) * 4 + 3]);
    assert.ok(alpha > 200, `${name} is empty`);
  }
  // Blade body is opaque at its middle (u≈12, v=0) and transparent far outside.
  const b = a.regions.blade,
    at = (u, v) => a.data[((b.y + Math.round((v - -27) * 3)) * a.width + b.x + Math.round((u - -15) * 3)) * 4 + 3];
  assert.ok(at(12, 0) > 250);
  assert.ok(at(-14, 26) < 5);
});

test("warnings follow each kind's real reach (no 145 circle on dash / ranged elites)", () => {
  const g = quiet();
  const p = g.player;
  for (const style of ["dash", "ranged"]) {
    const e = g.spawn("elite", p.x + 200, p.y);
    e.eliteStyle = style;
    e.warn = 0.5;
    e.aimX = -1;
    e.aimY = 0;
    const t = telegraphs(g).filter((t) => t.shape === "circle");
    assert.equal(t.length, 0, `${style} elite draws no area circle`);
    const lines = telegraphs(g).filter((t) => t.shape === "line");
    assert.ok(lines.length > 0);
    assert.ok(lines.some((l) => l.x1 === e.x && l.x2 < e.x - 100), "aim line points at the player");
    g.enemies = [];
  }
  const boss = g.spawn("boss", p.x + 200, p.y);
  boss.warn = 1;
  boss.slamRadius = BEHAVIOR.boss.slamRadius;
  const slam = telegraphs(g).filter((t) => t.shape === "circle");
  assert.ok(slam.some((c) => c.r === BEHAVIOR.boss.slamRadius));
  assert.ok(telegraphs(g).some((t) => t.shape === "text" && t.text.includes("红圈")));
  boss.slamRadius = 0; // orb volley: ticks, no circle
  assert.equal(telegraphs(g).filter((t) => t.shape === "circle").length, 0);
  assert.equal(telegraphs(g).filter((t) => t.shape === "line").length, BEHAVIOR.boss.volley);
  boss.warn = 0;
  boss.lungeWarn = 0.3;
  boss.aimX = -1;
  boss.aimY = 0;
  assert.ok(telegraphs(g).some((t) => t.shape === "line" && t.width > 30));
  g.enemies = [];
  const bomber = g.spawn("bomber", p.x + 100, p.y);
  bomber.fuse = 0.4;
  assert.ok(telegraphs(g).some((t) => t.shape === "circle" && t.r === BEHAVIOR.bomber.radius));
  g.enemies = [];
  const shield = g.spawn("shield", p.x + 100, p.y);
  shield.facing = Math.PI;
  const arc = telegraphs(g).find((t) => t.shape === "arc");
  assert.ok(arc && arc.start < Math.PI && arc.end > Math.PI);
  g.enemies = [];
  g.hazards.push({ x: p.x, y: p.y, radius: 44, warn: 0.6, duration: 1.2, damage: 5 });
  assert.ok(telegraphs(g).some((t) => t.shape === "circle" && t.r === 44));
});

test("events become particles, flashes, shake and cues", () => {
  const g = quiet();
  const fx = new FxWorld();
  const p = g.player;
  let cue = fx.handle([{ type: "hit", x: p.x, y: p.y, amount: 5, crit: false, target: "grunt" }], g, 1);
  assert.equal(cue.sound, "clash");
  assert.equal(cue.vibrate, "light");
  cue = fx.handle([{ type: "hit", x: p.x, y: p.y, amount: 5, crit: false, target: "grunt" }], g, 1.05);
  assert.equal(cue.vibrate, null, "light vibration is throttled");
  cue = fx.handle([{ type: "playerHurt", amount: 9 }], g, 2);
  assert.equal(cue.vibrate, "heavy");
  assert.ok(fx.hurt > 0.3);
  cue = fx.handle([{ type: "explode", x: p.x, y: p.y, radius: 85 }], g, 3);
  assert.equal(cue.sound, "break");
  assert.ok(fx.shake.trauma > 0);
  fx.handle([{ type: "kill", x: p.x, y: p.y, kind: "grunt" }, { type: "bossSpawn" }], g, 4);
  assert.ok(fx.flash.alpha > 0);
  const n = fx.particles.length;
  assert.ok(n > 20);
  for (let i = 0; i < 120; i++) fx.update(1 / 60);
  assert.equal(fx.particles.length, 0);
  assert.equal(fx.flash.alpha, 0);
  assert.equal(fx.hurt, 0);
  for (let i = 0; i < 400; i++) fx.handle([{ type: "kill", x: 0, y: 0, kind: "boss" }], g, 5);
  assert.ok(fx.particles.length <= 320);
});

test("screen shake decays to rest and scales with the setting", () => {
  const s = new Shake();
  s.add(1);
  s.update(1 / 60);
  assert.ok(Math.hypot(s.x, s.y) > 0);
  assert.ok(Math.hypot(s.x, s.y) <= SHAKE.max * 1.01);
  for (let i = 0; i < 120; i++) s.update(1 / 60);
  assert.equal(s.x, 0);
  assert.equal(s.y, 0);
  SHAKE.scale = 0;
  s.add(1);
  s.update(1 / 60);
  assert.equal(Math.hypot(s.x, s.y), 0);
  SHAKE.scale = 1;
});

test("effect texts: crits pop larger than plain numbers, banners are readable", () => {
  const e = (text, color = "#ffffff") => ({ x: 0, y: 0, text, color, life: 0.7, maxLife: 0.7 });
  const crit = effectStyle(e("暴击 23", "#ffe06e")),
    plain = effectStyle(e("7")),
    hurt = effectStyle(e("7", "#ff8a82")),
    banner = effectStyle(e("刀阵统领 · 来袭", "#ffb6a0"));
  assert.ok(crit.size * crit.scale > plain.size * plain.scale);
  assert.ok(hurt.size > plain.size);
  assert.ok(banner.size >= 16);
  assert.ok(effectStyle({ ...e("7"), life: 0.05 }).alpha < 0.2);
});
