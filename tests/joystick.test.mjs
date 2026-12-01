import { test } from "node:test";
import assert from "node:assert/strict";
import { FloatingJoystick } from "../dist/assets/scripts/joystick.js";
test("small dead zone rejects taps and finger jitter; short push reaches full speed", () => {
  const j = new FloatingJoystick();
  j.begin(100, 300);
  assert.deepEqual(j.move(102, 301), { x: 0, y: 0 });
  const slow = j.move(110, 300);
  assert.equal(slow.x, 1);
  assert.equal(slow.y, 0);
});
test("floating base trails the finger and makes reversal nearby, not at original press", () => {
  const j = new FloatingJoystick();
  j.begin(100, 300);
  assert.equal(j.move(400, 300).x, 1);
  assert.equal(j.x, 384);
  assert.ok(Math.hypot(j.offsetX, j.offsetY) <= 16);
  assert.ok(j.move(355, 300).x < 0); // Still far right of the original 100px origin.
});
test("release/cancel hides the wheel and neutralizes its next movement", () => {
  const j = new FloatingJoystick();
  j.begin(100, 300);
  j.move(150, 300);
  j.end();
  assert.equal(j.active, false);
  assert.deepEqual(j.move(200, 300), { x: 0, y: 0 });
  j.begin(250, 400);
  assert.equal(j.offsetX, 0);
  assert.equal(j.offsetY, 0);
});

test("short 6px push reaches full speed", () => {
  const j = new FloatingJoystick();
  j.begin(0, 0);
  assert.equal(j.move(6, 0).x, 1);
  assert.equal(j.move(16, 0).x, 1);
});

test("small reverse and perpendicular strokes steer without crossing the old base", () => {
  const j = new FloatingJoystick();
  j.begin(100, 300);
  j.move(200, 300);
  assert.equal(j.move(196, 300).x, -1);
  assert.deepEqual(j.move(196, 304), { x: 0, y: 1 });
  for (let i = 0; i < 20; i++)
    assert.deepEqual(j.move(197, 304), { x: 0, y: 1 });
  assert.deepEqual(j.move(196, 300), { x: 0, y: -1 });
});
test("holding at the screen edge preserves full speed without further dragging", () => {
  const j = new FloatingJoystick();
  j.begin(400, 500);
  assert.equal(j.move(406, 500).x, 1);
  for (let i = 0; i < 60; i++) assert.equal(j.move(406, 500).x, 1);
  j.end();
  assert.deepEqual(j.move(406, 500), { x: 0, y: 0 });
});
