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

test("terrain covers viewport edges across tile boundaries and map corners", async () => {
  const { terrainTiles, TILE } = await import("../dist/assets/scripts/art.js");
  for (const x of [0, 383, 384, 385, 840])
    for (const y of [0, 300, 383, 384, 768, 1040]) {
      const tiles = terrainTiles({ x, y });
      assert.ok(tiles.length <= 30);
      for (const dx of [0, 1, 210, 419, 420])
        for (const dy of [0, 83, 380, 722, 760])
          assert.ok(
            tiles.some(
              (t) =>
                x + dx >= t.x &&
                x + dx <= t.x + TILE &&
                y + dy >= t.y &&
                y + dy <= t.y + TILE,
            ),
          );
    }
});

test("low frame rate movement still animates instead of being mistaken for teleportation", () => {
  const g = new Game(1602),
    motion = new ArtMotion();
  g.enemies = [];
  g.spawnClock = 999;
  g.input = { x: 1, y: 0 };
  motion.update(g);
  g.tick(0.2);
  motion.update(g);
  assert.ok(motion.get(g.player).frame > 0);
  g.player.x += 200;
  motion.update(g);
  assert.equal(motion.get(g.player).frame, 0);
});
