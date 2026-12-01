import { test } from "node:test";
import assert from "node:assert/strict";
import { FloatingJoystick } from "../dist/assets/scripts/joystick.js";
test("small dead zone rejects taps and finger jitter; small push moves slowly", () => {
  const j = new FloatingJoystick();
  j.begin(100, 300);
  assert.deepEqual(j.move(102, 301), { x: 0, y: 0 });
  const slow = j.move(110, 300);
  assert.ok(slow.x > 0 && slow.x < 0.7);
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

test("short 16px push reaches full speed, 10px exceeds half speed", () => {
  const j = new FloatingJoystick();
  j.begin(0, 0);
  assert.ok(j.move(10, 0).x > 0.5);
  assert.equal(j.move(16, 0).x, 1);
});
