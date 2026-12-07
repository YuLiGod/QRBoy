import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BoundedJoystick,
  InputSmoother,
  JOYSTICK_AREA,
} from "../dist/assets/scripts/joystick.js";
import { Game } from "../dist/assets/scripts/core.js";

const mag = (v) => Math.hypot(v.x, v.y);
const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

test("floating stick starts anywhere in the lower half, centered on the press", () => {
  const j = new BoundedJoystick();
  assert.deepEqual(j.bounds, { ...JOYSTICK_AREA });
  // Idle spot stays bottom-center.
  assert.equal(j.x, 210);
  assert.equal(j.y, 632);
  // HUD, status bar and the upper combat area do not start the stick.
  for (const [x, y] of [
    [210, 60],
    [210, 300],
    [210, 399],
    [210, 700],
    [8, 600],
    [412, 600],
  ]) {
    assert.equal(j.begin(x, y), false, `${x},${y}`);
    assert.equal(j.active, false);
  }
  // Corners and edges of the lower half do.
  for (const [x, y] of [
    [16, 400],
    [404, 680],
    [40, 670],
    [380, 420],
    [210, 632],
  ]) {
    assert.equal(j.begin(x, y), true, `${x},${y}`);
    assert.equal(j.x, x);
    assert.equal(j.y, y);
    assert.deepEqual(j.move(x, y), { x: 0, y: 0 });
    j.end();
    assert.equal(j.x, 210);
    assert.equal(j.y, 632);
  }
});

test("dead zone ignores small offsets, then output starts slow", () => {
  const j = new BoundedJoystick();
  assert.ok(j.deadZone >= 6 && j.deadZone <= 8);
  j.begin(200, 500);
  for (const [x, y] of [
    [201, 500],
    [203, 503],
    [200, 494],
    [204.2, 504.2],
  ])
    assert.deepEqual(j.move(x, y), { x: 0, y: 0 });
  const slow = j.move(207, 500);
  assert.ok(mag(slow) >= 0.35 && mag(slow) < 0.45, String(mag(slow)));
  assert.ok(slow.x > 0 && close(slow.y, 0));
  // Back to the center stops.
  assert.deepEqual(j.move(200, 500), { x: 0, y: 0 });
});

test("analog curve is monotonic and reaches full speed by 55% travel", () => {
  const j = new BoundedJoystick();
  let prev = 0;
  for (let r = 0; r <= j.travel * 2; r += 0.25) {
    const m = j.curve(r);
    assert.ok(m >= prev - 1e-12, `not monotonic at ${r}`);
    assert.ok(m >= 0 && m <= 1);
    if (r > j.deadZone) assert.ok(m >= 0.35);
    prev = m;
  }
  assert.equal(j.curve(j.travel * 0.55), 1);
  assert.ok(j.curve(j.travel * 0.4) < 1);
  assert.ok(j.curve(j.travel * 0.4) > j.curve(j.deadZone + 1));
  // Same through move(): 55% of travel in any direction is full speed.
  j.begin(210, 550);
  for (const a of [0, 1, 2, 3, 4, 5]) {
    const r = j.travel * 0.56;
    const v = j.move(210 + Math.cos(a) * r, 550 + Math.sin(a) * r);
    assert.ok(close(mag(v), 1, 1e-9), String(mag(v)));
  }
});

test("dead zone edge has hysteresis instead of flickering on and off", () => {
  const j = new BoundedJoystick();
  j.begin(200, 500);
  assert.ok(mag(j.move(207, 500)) > 0);
  // Drifting back just inside the dead-zone edge keeps a slow walk.
  assert.ok(close(mag(j.move(205.5, 500)), j.minOutput));
  assert.deepEqual(j.move(203, 500), { x: 0, y: 0 });
  assert.deepEqual(j.move(205.5, 500), { x: 0, y: 0 });
});

test("small thumb wobble does not swing the direction; real turns are immediate", () => {
  const j = new BoundedJoystick();
  j.begin(200, 500);
  const first = j.move(208, 500);
  assert.ok(close(first.y, 0));
  for (const wobble of [1, -1, 1.4, -0.6, 0.8, -1.2]) {
    const v = j.move(208, 500 + wobble);
    assert.ok(close(v.y, 0), `wobble ${wobble} -> ${v.y}`);
    assert.ok(v.x > 0);
  }
  // A real turn upward updates at once.
  const up = j.move(200, 490);
  assert.ok(up.y < -0.3 && close(up.x, 0, 1e-9));
  // Far from the center the direction is precise again.
  const diag = j.move(220, 520);
  assert.ok(close(diag.x, diag.y, 1e-9) && diag.x > 0.7);
});

test("center follows long drags but stays inside the area", () => {
  const j = new BoundedJoystick();
  j.begin(210, 632);
  assert.deepEqual(j.move(300, 632), { x: 1, y: 0 });
  assert.equal(j.x, 300 - j.travel);
  assert.equal(j.offsetX, j.travel);
  j.move(500, 800);
  assert.equal(j.x, j.bounds.right);
  assert.equal(j.y, j.bounds.bottom);
  assert.ok(Math.hypot(j.offsetX, j.offsetY) <= j.travel + 1e-8);
  j.move(-200, 100);
  assert.equal(j.x, j.bounds.left);
  assert.equal(j.y, j.bounds.top);
  assert.deepEqual(j.move(j.x, j.y), { x: 0, y: 0 });
  j.end();
  assert.equal(j.active, false);
  assert.equal(j.x, 210);
  assert.equal(j.y, 632);
  assert.deepEqual(j.move(260, 632), { x: 0, y: 0 });
  assert.deepEqual(j.value, { x: 0, y: 0 });
});

test("setArea moves the touch area and the idle spot (safe-area insets)", () => {
  const j = new BoundedJoystick();
  j.setArea({ left: 30, right: 390, top: 420, bottom: 640 });
  assert.deepEqual(j.bounds, { left: 30, right: 390, top: 420, bottom: 640 });
  assert.equal(j.x, 210);
  assert.equal(j.y, 592);
  assert.equal(j.begin(210, 660), false);
  assert.equal(j.begin(20, 500), false);
  assert.equal(j.begin(380, 630), true);
  j.move(600, 900);
  assert.equal(j.x, 390);
  assert.equal(j.y, 640);
  // Shrinking while held clamps the live center.
  j.setArea({ left: 30, right: 300, top: 420, bottom: 600 });
  assert.equal(j.active, true);
  assert.equal(j.x, 300);
  assert.equal(j.y, 600);
  j.end();
  assert.equal(j.x, 165);
  assert.equal(j.y, 552);
});

test("holding still keeps walking; release and cancel stop", () => {
  const j = new BoundedJoystick(),
    g = new Game(1801);
  g.enemies = [];
  g.spawnClock = g.eliteClock = g.bladeDropClock = 100;
  j.begin(210, 632);
  g.input = j.move(210 + j.travel, 632);
  assert.deepEqual(g.input, { x: 1, y: 0 });
  assert.deepEqual(j.value, { x: 1, y: 0 });
  const start = g.player.x;
  for (let i = 0; i < 180; i++) g.tick(1 / 60);
  assert.ok(g.player.x - start > 420);
  // Half deflection walks slower than full.
  const fast = g.player.x - start;
  g.player.x = start;
  g.input = j.move(210 + 10, 632);
  assert.ok(mag(g.input) < 0.7);
  for (let i = 0; i < 180; i++) g.tick(1 / 60);
  assert.ok(g.player.x - start < fast * 0.75);
  j.end();
  g.input = j.value;
  const stopped = g.player.x;
  for (let i = 0; i < 60; i++) g.tick(1 / 60);
  assert.equal(g.player.x, stopped);
});

function timeTo(s, target, done, dt = 1 / 240) {
  let t = 0;
  while (t < 2) {
    const v = s.update(target, dt);
    t += dt;
    if (done(v)) return t;
  }
  return Infinity;
}

test("smoother ramps start and stop in roughly 0.06-0.1 s", () => {
  const s = new InputSmoother();
  const first = s.update({ x: 1, y: 0 }, 1 / 60);
  assert.ok(first.x > 0.2 && first.x < 0.6, String(first.x));
  s.reset();
  assert.deepEqual(s.update({ x: 0, y: 0 }, 1 / 60), { x: 0, y: 0 });
  const start = timeTo(s, { x: 1, y: 0 }, (v) => v.x >= 0.9);
  assert.ok(start >= 0.05 && start <= 0.1, `start ${start}`);
  timeTo(s, { x: 1, y: 0 }, (v) => v.x === 1);
  const stop = timeTo(s, { x: 0, y: 0 }, (v) => mag(v) <= 0.1);
  assert.ok(stop >= 0.04 && stop <= 0.1, `stop ${stop}`);
  // Settles exactly, so the core sees a true stop.
  timeTo(s, { x: 0, y: 0 }, (v) => v.x === 0 && v.y === 0);
  assert.deepEqual(s.update({ x: 0, y: 0 }, 1 / 60), { x: 0, y: 0 });
});

test("smoother reverses and turns without a lingering arc", () => {
  const s = new InputSmoother();
  for (let i = 0; i < 60; i++) s.update({ x: 1, y: 0 }, 1 / 60);
  const cross = timeTo(s, { x: -1, y: 0 }, (v) => v.x <= 0);
  assert.ok(cross <= 0.04, `reverse crosses zero after ${cross}`);
  s.reset();
  for (let i = 0; i < 60; i++) s.update({ x: 1, y: 0 }, 1 / 60);
  let v;
  for (let i = 0; i < 3; i++) v = s.update({ x: 0, y: -1 }, 1 / 60);
  assert.ok(Math.abs(v.x) < 0.1, `old axis lingers: ${v.x}`);
  assert.ok(v.y < -0.6);
  // Over-long targets are normalized; bad dt is harmless.
  s.reset();
  for (let i = 0; i < 120; i++) v = s.update({ x: 3, y: 4 }, 1 / 60);
  assert.ok(close(mag(v), 1, 1e-6));
  assert.deepEqual(s.update({ x: 1, y: 0 }, 0), v);
  assert.deepEqual(s.update({ x: 1, y: 0 }, NaN), v);
  s.reset();
  assert.deepEqual(s.update({ x: 0, y: 0 }, 1 / 60), { x: 0, y: 0 });
});
