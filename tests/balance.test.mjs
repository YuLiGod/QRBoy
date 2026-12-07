// Fast balance regression: a few fixed seeds through the headless simulator
// (tools/simulate.mjs). Full tables: `npm run sim -- --n 16 --curve`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Game } from "../dist/assets/scripts/core.js";
import { runOne, median } from "../tools/simulate.mjs";

const seeds = [1000, 1001, 1002, 1003, 1004, 1005];

test("XP pacing: second level in ~15 s, 6–8 by 3:00, 20+ by 10:00 for a steady fighter", () => {
  const runs = [2000, 2001, 2002].map((seed) => runOne(Game, { seed, ai: "hunt", policy: "random", max: 600, god: true }));
  const lv2 = median(runs.map((r) => r.lv2));
  assert.ok(lv2 >= 10 && lv2 <= 28, `lv2 at ${lv2}s`);
  const at180 = median(runs.map((r) => r.levelAt[180]));
  assert.ok(at180 >= 6 && at180 <= 9, `level ${at180} at 3:00`);
  const at600 = median(runs.map((r) => r.levelAt[600]));
  assert.ok(at600 >= 18, `level ${at600} at 10:00`);
});

test("standing still dies within a few minutes, but not instantly", () => {
  // Idle runs end at the first or second boss (16-seed median ≈ 105 s).
  const runs = seeds.map((seed) => runOne(Game, { seed, ai: "idle", max: 400 }));
  const t = median(runs.map((r) => r.time));
  assert.ok(t >= 60 && t <= 240, `idle median ${t}s`);
  assert.ok(runs.every((r) => r.time >= 30 && r.time < 400));
});

test("an active fighter lasts minutes, and kiting forever is impossible", () => {
  const hunt = seeds.slice(0, 4).map((seed) => runOne(Game, { seed, ai: "hunt", policy: "random", max: 900 }));
  const h = median(hunt.map((r) => r.time));
  assert.ok(h >= 150 && h <= 840, `hunt median ${h}s`);
  assert.ok(hunt.every((r) => r.kills > 50));
  const kite = seeds.slice(0, 4).map((seed) => runOne(Game, { seed, ai: "kite", policy: "random", max: 900 }));
  assert.ok(kite.some((r) => r.time < 900), "some kiting run must end");
  assert.ok(median(kite.map((r) => r.time)) < 720);
});
