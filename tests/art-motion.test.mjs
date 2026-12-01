import { test } from "node:test";
import assert from "node:assert/strict";
import { Game } from "../dist/assets/scripts/core.js";
import { ArtMotion, atlasRect } from "../dist/assets/scripts/art.js";
test("run cycles follow actual displacement, stop idle, and freeze in upgrades", () => {
  const g = new Game(33),
    motion = new ArtMotion();
  motion.update(g);
  assert.equal(motion.get(g.player).frame, 0);
  const frames = new Set();
  for (let i = 0; i < 60; i++) {
    g.player.x += 2;
    motion.update(g);
    frames.add(motion.get(g.player).frame);
  }
  assert.equal(frames.size, 6);
  g.phase = "upgrade";
  const frame = motion.get(g.player).frame;
  motion.update(g);
  assert.equal(motion.get(g.player).frame, frame);
  g.phase = "playing";
  motion.update(g);
  assert.equal(motion.get(g.player).frame, 0);
  g.player.x -= 2;
  motion.update(g);
  assert.equal(motion.get(g.player).face, -1);
  assert.equal("bob" in motion.get(g.player), false);
  for (let cell = 0; cell < 35; cell++) {
    const r = atlasRect(cell);
    assert.ok(
      r.x >= 0 && r.y >= 0 && r.x + r.width <= 1484 && r.y + r.height <= 1060,
    );
  }
});
