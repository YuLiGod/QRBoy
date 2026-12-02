import { test } from "node:test";
import assert from "node:assert/strict";
import { BoundedJoystick } from "../dist/assets/scripts/joystick.js";
import { Game } from "../dist/assets/scripts/core.js";
test("bounded joystick rejects touches outside its bottom-center activation area", () => {
  const j = new BoundedJoystick();
  assert.equal(j.begin(100, 300), false);
  assert.equal(j.active, false);
  assert.equal(j.begin(210, 632), true);
  assert.deepEqual(j.move(210.5, 632.5), { x: 0, y: 0 });
  assert.deepEqual(j.move(212, 632), { x: 1, y: 0 });
});
test("center follows long drags but stays within the bottom region", () => {
  const j = new BoundedJoystick();
  j.begin(210, 632);
  j.move(300, 632);
  assert.equal(j.x, 268);
  assert.equal(j.offsetX, j.travel);
  j.move(500, 800);
  assert.equal(j.x, j.bounds.right);
  assert.equal(j.y, j.bounds.bottom);
  assert.ok(Math.hypot(j.offsetX, j.offsetY) <= j.travel + 1e-8);
  assert.deepEqual(j.move(j.x, j.y), { x: 0, y: 0 });
  j.end();
  assert.equal(j.x, 210);
  assert.equal(j.y, 632);
  j.begin(150, 580);
  assert.equal(j.x, 150);
  assert.deepEqual(j.move(150, 580), { x: 0, y: 0 });
  assert.equal(j.move(148, 580).x, -1);
});
test("large stick stays above the status bar and rejects combat and HUD touches", () => {
  const j = new BoundedJoystick();
  assert.equal(j.radius, 48);
  assert.ok(j.bounds.bottom + j.radius < 688);
  for (const [x, y] of [
    [210, 700],
    [30, 600],
    [380, 600],
    [210, 400],
  ])
    assert.equal(j.begin(x, y), false);
  j.begin(100, 560);
  j.move(-100, 300);
  assert.equal(j.x, j.bounds.left);
  assert.equal(j.y, j.bounds.top);
});
test("position around the current center determines direction and cancellation stops", () => {
  const j = new BoundedJoystick();
  j.begin(210, 632);
  const d = j.move(212, 634);
  assert.ok(d.x > 0 && d.y > 0);
  assert.deepEqual(j.move(210, 634), { x: 0, y: 1 });
  j.end();
  assert.deepEqual(j.move(210, 634), { x: 0, y: 0 });
});
test("one tiny push with no further events walks over one screen; release stops", () => {
  const j = new BoundedJoystick(),
    g = new Game(1801);
  j.begin(210, 632);
  g.enemies = [];
  g.spawnClock = g.eliteClock = g.bladeDropClock = 100;
  const start = g.player.x;
  g.input = j.move(212, 632);
  for (let i = 0; i < 180; i++) g.tick(1 / 60);
  assert.ok(g.player.x - start > 420);
  j.end();
  g.input = { x: 0, y: 0 };
  const stopped = g.player.x;
  for (let i = 0; i < 60; i++) g.tick(1 / 60);
  assert.equal(g.player.x, stopped);
});
