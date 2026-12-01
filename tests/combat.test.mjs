import { test } from "node:test";
import assert from "node:assert/strict";
import { Game } from "../dist/assets/scripts/core.js";
test("three weak blades trade for one blade with three toughness", () => {
  const g = new Game(1),
    p = g.player,
    e = g.spawn("grunt", 100, 100);
  g.toughness = 3;
  const blade = p.blades[0];
  blade.hp = blade.maxHp = 3;
  for (let i = 0; i < 3; i++) {
    e.blades = [{ id: 900 + i, hp: 1, maxHp: 1, stun: 0 }];
    blade.stun = 0;
    g.clash(p, blade, e, e.blades[0]);
    assert.equal(e.blades.length, 0);
  }
  assert.equal(p.blades.includes(blade), false);
  assert.equal(p.blades.length, 2);
});
test("last blade survives but cannot block during stun; player can die", () => {
  const g = new Game(2);
  g.player.blades = g.player.blades.slice(0, 1);
  g.player.blades[0].hp = 1;
  const e = g.spawn("grunt");
  g.clash(g.player, g.player.blades[0], e, e.blades[0]);
  assert.equal(g.player.blades.length, 1);
  assert.equal(g.player.blades[0].hp, 1);
  assert.ok(g.player.blades[0].stun >= 0.6);
  g.damage(g.player, 1000);
  g.tick(0.01);
  assert.equal(g.phase, "lost");
});
test("collecting shards restores blades and inherits upgraded toughness", () => {
  const g = new Game(3);
  g.player.blades.length = 1;
  g.toughness = 4;
  g.drops = [{ x: g.player.x, y: g.player.y, xp: 0, shards: 6 }];
  g.tick(0.01);
  assert.equal(g.player.blades.length, 3);
  assert.equal(g.player.blades[2].hp, 4);
});
test("pause and upgrade freeze battle; legal choice resumes", () => {
  const g = new Game(4);
  g.pause();
  g.tick(1);
  assert.equal(g.time, 0);
  g.pause();
  g.offer();
  g.tick(1);
  assert.equal(g.time, 0);
  assert.equal(g.choose("invalid"), false);
  assert.equal(g.choose(g.choices[0].id), true);
  assert.equal(g.phase, "playing");
});
test("boss spawns once and death wins the stage", () => {
  const g = new Game(5);
  g.time = 149.99;
  g.tick(0.02);
  assert.equal(g.enemies.filter((e) => e.kind === "boss").length, 1);
  g.enemies.find((e) => e.kind === "boss").hp = 0;
  g.tick(0.02);
  assert.equal(g.phase, "won");
});
test("same contact cannot drain blade multiple times in one collision", () => {
  const g = new Game(6),
    e = g.spawn("elite");
  const a = g.player.blades[0],
    b = e.blades[0];
  a.hp = b.hp = 5;
  g.clash(g.player, a, e, b);
  a.stun = b.stun = 0;
  g.clash(g.player, a, e, b);
  assert.equal(a.hp, 4);
  assert.equal(b.hp, 4);
});
test("quality upgrade repairs and changes all present and future blades", () => {
  const g = new Game(7);
  g.choices = [{ id: "tier" }];
  g.phase = "upgrade";
  g.choose("tier");
  assert.equal(g.player.tier, 1);
  assert.equal(g.toughness, 3);
  assert.ok(g.player.blades.every((b) => b.hp === 3));
});
test("long deterministic battle remains bounded and free from NaN", () => {
  const g = new Game(9);
  g.player.hp = g.player.maxHp = 1e8;
  for (let i = 0; i < 12000; i++) {
    if (g.phase === "upgrade") g.choose(g.choices[0].id);
    g.input = { x: Math.cos(i / 100), y: Math.sin(i / 100) };
    g.tick(0.02);
    assert.ok(Number.isFinite(g.player.x));
    assert.ok(g.player.blades.length >= 1 && g.player.blades.length <= 12);
    assert.ok(g.enemies.length <= 22);
  }
  assert.equal(g.bossSpawned, true);
});

test("relative drag stops without drift, reverses immediately, and respects boundaries", () => {
  const g = new Game(12);
  g.enemies = [];
  g.spawnClock = 100;
  const x = g.player.x;
  g.drag(40, 0);
  assert.ok(Math.abs(g.player.x - x - 40) < 0.001);
  const stopped = g.player.x;
  for (let i = 0; i < 30; i++) g.tick(0.02);
  assert.equal(g.player.x, stopped);
  g.drag(-10, 0);
  assert.ok(Math.abs(g.player.x - stopped + 10) < 0.001);
  g.drag(5000, 5000);
  assert.equal(g.player.x, 397);
  assert.equal(g.player.y, 725);
  g.pause();
  g.drag(-100, -100);
  assert.equal(g.player.x, 397);
});
test("fast swipe checks enemies along its path instead of teleporting through them", () => {
  const g = new Game(13);
  g.enemies = [];
  g.spawnClock = 100;
  g.player.x = 90;
  const enemy = g.spawn("guard", 210, g.player.y);
  enemy.blades = [];
  enemy.speed = 0;
  g.drag(240, 0);
  assert.ok(g.player.hp < g.player.maxHp);
});
