import { test } from "node:test";
import assert from "node:assert/strict";
import { Game } from "../dist/assets/scripts/core.js";
import { groundShapes } from "../dist/assets/scripts/environment.js";
test("random stones are reproducible, spaced, and keep the opening clear", () => {
  const g = new Game(2101),
    h = new Game(2101);
  assert.deepEqual(g.obstacles, h.obstacles);
  assert.notDeepEqual(g.obstacles, new Game(2102).obstacles);
  assert.ok(g.obstacles.length >= 20);
  for (const a of g.obstacles) {
    assert.ok(a.radius >= 16 && a.radius <= 26);
    assert.ok(Math.hypot(a.x - g.player.x, a.y - g.player.y) >= 220);
    for (const b of g.obstacles)
      if (a !== b)
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.radius + b.radius + 130);
  }
  assert.ok(groundShapes(g).length > 0);
});
test("player cannot walk through stones, can slide, and paused map stays stable", () => {
  const g = new Game(2101);
  g.enemies = [];
  g.spawnClock = g.eliteClock = g.nextBossAt = g.bladeDropClock = 9999;
  const p = g.player;
  g.obstacles = [{ x: p.x + 80, y: p.y, radius: 30 }];
  const r = g.obstacles[0];
  g.input = { x: 1, y: 0 };
  for (let i = 0; i < 180; i++) g.tick(1 / 60);
  assert.ok(p.x <= r.x - r.radius - p.radius + 0.01);
  const y = p.y;
  g.input = { x: 1, y: 1 };
  for (let i = 0; i < 30; i++) g.tick(1 / 60);
  assert.ok(p.y > y);
  assert.ok(Math.hypot(p.x - r.x, p.y - r.y) >= p.radius + r.radius - 0.01);
  g.phase = "upgrade";
  const before = JSON.stringify(g.obstacles);
  g.tick(0.1);
  assert.equal(JSON.stringify(g.obstacles), before);
});
test("enemy spawns outside a stone and can navigate past a stone", () => {
  const g = new Game(2101);
  g.enemies = [];
  g.spawnClock = g.eliteClock = g.nextBossAt = g.bladeDropClock = 9999;
  g.obstacles = [{ x: 700, y: 900, radius: 30 }];
  g.spawn("grunt", 700, 900);
  const e = g.enemies[0];
  assert.ok(Math.hypot(e.x - 700, e.y - 900) >= 30 + e.radius);
  e.x = 800;
  e.y = 900;
  e.hp = e.maxHp = 99999;
  g.player.blades = [];
  g.player.hp = 99999;
  for (let i = 0; i < 600; i++) {
    g.tick(1 / 60);
    assert.ok(Math.hypot(e.x - 700, e.y - 900) >= 30 + e.radius - 0.01);
  }
  assert.ok(e.x < 700);
});
