import { test } from "node:test";
import assert from "node:assert/strict";
import { Game } from "../dist/assets/scripts/core.js";
import { groundShapes, groundChunks, GROUND_AREA, DETAIL_CHUNK, vertexEstimate } from "../dist/assets/scripts/environment.js";
test("random stones are reproducible, spaced, and keep the opening clear", () => {
  const g = new Game(2101),
    h = new Game(2101);
  assert.deepEqual(g.obstacles, h.obstacles);
  assert.notDeepEqual(g.obstacles, new Game(2102).obstacles);
  const random = g.obstacles.filter((o) => !o.decor);
  // Bamboo rocks take part of the space; together they keep the courtyard about as busy as before.
  assert.ok(random.length >= 12);
  assert.ok(g.obstacles.filter((o) => o.x > 150 && o.x < 1110).length >= 25);
  for (const a of random) {
    assert.ok(a.radius >= 16 && a.radius <= 26);
    assert.ok(Math.hypot(a.x - g.player.x, a.y - g.player.y) >= 220);
    for (const b of g.obstacles)
      if (a !== b)
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.radius + b.radius + 130);
  }
});
test("player cannot walk through stones, can slide, and paused map stays stable", () => {
  const g = new Game(2101);
  g.enemies = [];
  g.spawnClock = g.eliteClock = g.nextBossAt = g.bladeDropClock = g.nextWaveAt = 9999;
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
  g.spawnClock = g.eliteClock = g.nextBossAt = g.bladeDropClock = g.nextWaveAt = 9999;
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

test("ground is generated once for the whole map and split into bounded chunks", () => {
  const g = new Game(2101);
  const shapes = groundShapes(g.obstacles);
  // Same stones → same ground; stones are part of the detail layer.
  assert.deepEqual(shapes, groundShapes(new Game(2101).obstacles));
  const detail = shapes.filter((s) => s.detail);
  assert.ok(detail.length > 0 && detail.length < shapes.length);
  for (const r of g.obstacles.filter((o) => !o.decor))
    assert.ok(detail.some((s) => s.points.some(([x, y]) => Math.hypot(x - r.x, y - r.y) <= r.radius * 1.2 + 9)));
  // Grass never grows on a stone.
  const base = groundChunks(shapes.filter((s) => !s.detail));
  const extra = groundChunks(detail, DETAIL_CHUNK);
  // Few chunks: each Cocos Graphics reserves a 65535-vertex buffer.
  assert.ok(base.length + extra.length <= 3);
  assert.equal(base.reduce((n, c) => n + c.shapes.length, 0) + extra.reduce((n, c) => n + c.shapes.length, 0), shapes.length);
  for (const c of [...base, ...extra]) {
    // Each chunk fits one Graphics buffer (65535 vertices) with room to spare.
    assert.ok(vertexEstimate(c.shapes) < 40000, `chunk needs ~${vertexEstimate(c.shapes)} vertices`);
    for (const s of c.shapes)
      for (const [x, y] of s.points)
        assert.ok(x >= c.bounds.left && x <= c.bounds.right && y >= c.bounds.top && y <= c.bounds.bottom);
  }
  // Paving covers the map plus the margin tall screens can see (no black bars).
  const covered = (x, y) =>
    shapes.some((s) => {
      if (s.detail) return false;
      const xs = s.points.map((p) => p[0]),
        ys = s.points.map((p) => p[1]);
      return x >= Math.min(...xs) - 3 && x <= Math.max(...xs) + 3 && y >= Math.min(...ys) - 3 && y <= Math.max(...ys) + 3;
    });
  for (const x of [0, 420, 1259])
    for (const y of [GROUND_AREA.top + 1, -150, 0, 900, 1800, GROUND_AREA.bottom - 1]) assert.ok(covered(x, y), `${x},${y}`);
});

test("rocks drawn in the bamboo artwork are solid, and are not redrawn as stones", async () => {
  const { DECOR_ROCKS } = await import("../dist/assets/scripts/world.js");
  const g = new Game(2101);
  const decor = g.obstacles.filter((o) => o.decor);
  assert.equal(decor.length, DECOR_ROCKS.length);
  assert.equal(decor.length, 18);
  // Nothing blocks the opening position.
  for (const o of g.obstacles) assert.ok(Math.hypot(o.x - g.player.x, o.y - g.player.y) > o.radius + g.player.radius);
  // Decor rocks block the player like any stone.
  const r = decor[0], p = g.player;
  g.enemies = [];
  g.spawnClock = g.eliteClock = g.nextBossAt = g.bladeDropClock = g.nextWaveAt = 9999;
  g.obstacles = [r];
  p.x = r.x - r.radius - p.radius - 40; p.y = r.y;
  g.input = { x: 1, y: 0 };
  for (let i = 0; i < 120; i++) g.tick(1 / 60);
  assert.ok(p.x <= r.x - r.radius - p.radius + 0.01);
  assert.equal(groundShapes([r]).length, groundShapes([]).length);
});
