import { test } from "node:test";
import assert from "node:assert/strict";
import { FixedJoystick } from "../dist/assets/scripts/joystick.js";
import { Game } from "../dist/assets/scripts/core.js";
test("fixed joystick rejects touches outside its bottom-center activation area", () => {
  const j = new FixedJoystick();
  assert.equal(j.begin(100, 300), false);
  assert.equal(j.active, false);
  assert.equal(j.begin(210, 632), true);
  assert.deepEqual(j.move(210.5, 632.5), { x: 0, y: 0 });
  assert.deepEqual(j.move(212, 632), { x: 1, y: 0 });
});
test("center never changes between gestures or when dragging outside the ring", () => {
  const j = new FixedJoystick();
  j.begin(210, 632);
  j.move(400, 632);
  assert.equal(j.x, 210);
  assert.equal(j.y, 632);
  assert.equal(j.offsetX, 28);
  assert.equal(j.move(208, 632).x, -1);
  assert.deepEqual(j.move(210, 632), { x: 0, y: 0 });
  j.end();
  j.begin(235, 632);
  assert.equal(j.x, 210);
  assert.equal(j.move(235, 632).x, 1);
});
test("position around the fixed circle determines direction and cancellation stops", () => {
  const j = new FixedJoystick();
  j.begin(210, 632);
  const d = j.move(212, 634);
  assert.ok(d.x > 0 && d.y > 0);
  assert.deepEqual(j.move(210, 634), { x: 0, y: 1 });
  j.end();
  assert.deepEqual(j.move(210, 634), { x: 0, y: 0 });
});
test("one tiny push with no further events walks over one screen; release stops", () => {
  const j = new FixedJoystick(),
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
