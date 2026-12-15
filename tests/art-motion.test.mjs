import { test } from "node:test";
import assert from "node:assert/strict";
import { Game } from "../dist/assets/scripts/core.js";
import {
  ArtMotion,
  actorArt,
  actorFrame,
  EXTRA_START,
  FRAME_COUNT,
  atlasRect,
  MOTION,
} from "../dist/assets/scripts/art.js";

const DT = 1 / 60;
function quiet(seed = 33) {
  const g = new Game(seed);
  g.enemies = [];
  g.spawnClock = g.eliteClock = g.bladeDropClock = 999;
  return g;
}
function enemy(id, x, y, speed = 40, kind = "grunt") {
  return { id, x, y, speed, kind, radius: 14, hp: 10, maxHp: 10, blades: [] };
}

test("run cycle follows displacement, stops to idle, and freezes in upgrades", () => {
  const g = quiet(),
    motion = new ArtMotion();
  motion.update(g, DT);
  assert.equal(motion.get(g.player).frame, 0);
  const frames = new Set();
  for (let i = 0; i < 60; i++) {
    g.player.x += 2;
    motion.update(g, DT);
    frames.add(motion.get(g.player).frame);
  }
  assert.deepEqual([...frames].sort(), [1, 2, 3, 4, 5, 6]);
  g.phase = "upgrade";
  const pose = motion.get(g.player);
  for (let i = 0; i < 20; i++) {
    g.player.x += 2;
    motion.update(g, DT);
    assert.deepEqual(motion.get(g.player), { ...pose, dust: false });
  }
  g.phase = "playing";
  for (let i = 0; i < 5; i++) motion.update(g, DT);
  assert.equal(motion.get(g.player).frame, 0);
  for (let cell = 0; cell < 35; cell++) {
    const r = atlasRect(cell);
    assert.ok(
      r.x >= 0 && r.y >= 0 && r.x + r.width <= 1484 && r.y + r.height <= 1060,
    );
  }
});

test("hit-stop freezes the pose like a pause", () => {
  const g = quiet(),
    motion = new ArtMotion();
  motion.update(g, DT);
  for (let i = 0; i < 10; i++) {
    g.player.x += 2.5;
    motion.update(g, DT);
  }
  const pose = motion.get(g.player);
  g.hitStop = 0.04;
  for (let i = 0; i < 3; i++) {
    motion.update(g, DT);
    assert.deepEqual(motion.get(g.player), { ...pose, dust: false });
  }
  g.hitStop = 0;
  g.player.x += 2.5;
  motion.update(g, DT);
  assert.ok(motion.get(g.player).frame > 0);
});

test("player faces the stick direction with hysteresis", () => {
  const g = quiet(),
    motion = new ArtMotion();
  motion.update(g, DT);
  const face = (x, y, moveX = 0, moveY = 2) => {
    g.input = { x, y };
    g.player.x += moveX;
    g.player.y += moveY;
    motion.update(g, DT);
    return motion.get(g.player).face;
  };
  assert.equal(face(1, 0, 2, 0), 1);
  // Walking almost straight down, slightly left: no flip.
  assert.equal(face(-0.2, 1), 1);
  assert.equal(face(-0.08, 0.4), 1);
  assert.equal(face(0.1, -0.9), 1);
  // Clearly left: flip. Then a small rightward drift does not flip back.
  assert.equal(face(-0.5, 0.8), -1);
  assert.equal(face(0.2, 0.9), -1);
  // Stick released: keep facing, even if something nudges the body.
  assert.equal(face(0, 0, 3, 0), -1);
  assert.equal(face(0.9, 0.2, 2, 0), 1);
});

test("enemies face their heading with hysteresis and are not turned by knockback", () => {
  const g = quiet(),
    motion = new ArtMotion();
  g.player.x = 1000;
  g.player.y = 1000;
  const e = enemy(901, 600, 600, 40);
  g.enemies = [e];
  motion.update(g, DT);
  // Spawned left of the player: looks right toward the player.
  assert.equal(motion.get(e).face, 1);
  // Walk mostly down with a slight leftward drift: no flip.
  for (let i = 0; i < 30; i++) {
    e.x -= 0.12;
    e.y += 0.65;
    motion.update(g, DT);
  }
  assert.equal(motion.get(e).face, 1);
  // Walk clearly left: flips.
  for (let i = 0; i < 30; i++) {
    e.x -= 0.66;
    motion.update(g, DT);
  }
  assert.equal(motion.get(e).face, -1);
  // Knocked back 24 px to the right in one frame: still facing left.
  e.x += 24;
  motion.update(g, DT);
  assert.equal(motion.get(e).face, -1);
  e.stagger = 0.2;
  for (let i = 0; i < 6; i++) {
    e.x += 1;
    motion.update(g, DT);
  }
  assert.equal(motion.get(e).face, -1);
  e.stagger = 0;
  // Standing still: turns toward the player (to the right).
  for (let i = 0; i < 10; i++) motion.update(g, DT);
  assert.equal(motion.get(e).face, 1);
});

test("bob, lean and squash stay in range and ease in", () => {
  const g = quiet(),
    motion = new ArtMotion();
  motion.update(g, DT);
  g.input = { x: 1, y: 0 };
  let minBob = Infinity,
    maxBob = -Infinity,
    minSq = Infinity,
    maxSq = -Infinity;
  const leans = [];
  for (let i = 0; i < 120; i++) {
    g.tick(DT);
    motion.update(g, DT);
    const p = motion.get(g.player);
    leans.push(p.lean);
    if (i > 15) {
      minBob = Math.min(minBob, p.bob);
      maxBob = Math.max(maxBob, p.bob);
    }
    minSq = Math.min(minSq, p.squash);
    maxSq = Math.max(maxSq, p.squash);
  }
  assert.ok(maxBob >= 2 && maxBob <= 3, `bob max ${maxBob}`);
  assert.ok(minBob <= -2 && minBob >= -3, `bob min ${minBob}`);
  assert.ok(leans[0] > 0 && leans[0] < 0.06, `lean eases in: ${leans[0]}`);
  const lean = leans.at(-1);
  assert.ok(lean > 0.1 && lean <= MOTION.maxLean + 1e-9, `lean ${lean}`);
  assert.ok(minSq >= 0.94 && minSq < 0.985, `start squash ${minSq}`);
  assert.ok(maxSq <= 1.04);
  // Leaning left when running left; no lean running straight down.
  g.input = { x: -1, y: 0 };
  for (let i = 0; i < 60; i++) {
    g.tick(DT);
    motion.update(g, DT);
  }
  assert.ok(motion.get(g.player).lean < -0.1);
  g.input = { x: 0, y: 1 };
  for (let i = 0; i < 60; i++) {
    g.tick(DT);
    motion.update(g, DT);
  }
  assert.ok(Math.abs(motion.get(g.player).lean) < 0.01);
  // Stopping: a landing squash, then idle breathing (tiny bob), lean back to 0.
  g.input = { x: 0, y: 0 };
  minSq = Infinity;
  const idle = [];
  for (let i = 0; i < 240; i++) {
    g.tick(DT);
    motion.update(g, DT);
    const p = motion.get(g.player);
    minSq = Math.min(minSq, p.squash);
    if (i > 30) {
      idle.push(p.bob);
      assert.equal(p.frame, 0);
      assert.ok(p.squash >= 0.99 && p.squash <= 1.01);
    }
  }
  assert.ok(minSq >= 0.94 && minSq < 0.985, `stop squash ${minSq}`);
  assert.ok(Math.max(...idle.map(Math.abs)) <= 0.6);
  assert.ok(Math.max(...idle) - Math.min(...idle) > 0.5, "breathing");
  assert.equal(motion.get(g.player).lean, 0);
});

test("dust fires once per run cycle", () => {
  const g = quiet(),
    motion = new ArtMotion();
  motion.update(g, DT);
  let dust = 0,
    wraps = 0,
    last = 0;
  for (let i = 0; i < 300; i++) {
    g.player.x += 2.5;
    if (g.player.x > 2000) g.player.x = 400;
    motion.update(g, DT);
    const p = motion.get(g.player);
    if (p.dust) {
      dust++;
      assert.equal(p.frame, 4, "dust on the footfall frame");
    }
    if (p.frame === 1 && last === 6) wraps++;
    last = p.frame;
  }
  assert.ok(Math.abs(dust - wraps) <= 1, `${dust} dust vs ${wraps} cycles`);
  assert.ok(dust >= 10);
  // No dust while standing.
  for (let i = 0; i < 60; i++) {
    motion.update(g, DT);
    assert.equal(motion.get(g.player).dust, false);
  }
});

test("cadence follows speed: slow walkers take shorter, slower steps", () => {
  const g = quiet(),
    motion = new ArtMotion();
  g.player.x = 2000;
  const slow = enemy(11, 300, 300, 25),
    fast = enemy(12, 300, 500, 75);
  g.enemies = [slow, fast];
  motion.update(g, DT);
  const changes = { 11: 0, 12: 0 },
    last = { 11: 0, 12: 0 };
  for (let i = 0; i < 180; i++) {
    slow.x += 25 * DT;
    fast.x += 75 * DT;
    motion.update(g, DT);
    for (const e of g.enemies) {
      const f = motion.get(e).frame;
      if (f !== last[e.id]) changes[e.id]++;
      last[e.id] = f;
    }
  }
  const perSecond = (id) => changes[id] / 3,
    perPixel = (id, speed) => changes[id] / (speed * 3);
  assert.ok(perSecond(11) < perSecond(12), "slow enemy animates slower");
  assert.ok(perSecond(11) >= 5, "but still clearly walking");
  assert.ok(perPixel(11, 25) > perPixel(12, 75) * 1.4, "shorter strides");
});

test("low frame rate movement still animates; teleports reset", () => {
  const g = quiet(1602),
    motion = new ArtMotion();
  g.input = { x: 1, y: 0 };
  motion.update(g, 0.2);
  g.tick(0.2);
  motion.update(g, 0.2);
  assert.ok(motion.get(g.player).frame > 0);
  g.player.x += 200;
  motion.update(g, DT);
  assert.equal(motion.get(g.player).frame, 0);
  // A pose for something never seen is neutral.
  assert.deepEqual(motion.get({ id: -5 }), {
    view: "side",
    face: 1,
    frame: 0,
    bob: 0,
    lean: 0,
    squash: 1,
    dust: false,
  });
});

test("actor art maps every kind to a row, tint and scale", () => {
  const kinds = [
    "player",
    "grunt",
    "runner",
    "guard",
    "brawler",
    "elite",
    "boss",
    "shield",
    "bomber",
    "splitter",
    "splitling",
    "caster",
    "summoner",
  ];
  const arts = Object.fromEntries(
    kinds.map((kind) => [kind, actorArt({ kind })]),
  );
  for (const [kind, a] of Object.entries(arts)) {
    assert.ok(Number.isInteger(a.cell) && a.cell >= 0 && a.cell < 9, kind);
    assert.match(a.tint, /^#[0-9a-f]{6}$/i, kind);
    assert.ok(a.scale > 0.5 && a.scale < 1.3, kind);
    assert.ok(a.height > 40 && a.height < 160, kind);
  }
  assert.equal(arts.player.cell, 0);
  assert.equal(arts.grunt.cell, 1);
  assert.equal(arts.runner.cell, 2);
  assert.equal(arts.elite.cell, 3);
  assert.equal(arts.boss.cell, 3);
  assert.equal(arts.player.height, 100);
  assert.equal(arts.grunt.height, 90);
  assert.equal(arts.elite.height, 110);
  assert.equal(arts.boss.height, 139);
  assert.ok(arts.splitling.height < arts.grunt.height * 0.75);
  assert.ok(arts.splitling.scale < 0.75);
  const dedicated = ["bomber", "shield", "splitter", "caster", "summoner"];
  assert.equal(new Set(dedicated.map(k => arts[k].cell)).size, 5);
  for (const k of dedicated) {
    assert.ok(arts[k].cell >= 4);
    assert.equal(arts[k].tint, "#ffffff");
  }
  const look = (a) => `${a.cell}${a.tint}${a.height}`;
  const looks = new Set(kinds.map((k) => look(arts[k])));
  assert.equal(looks.size, kinds.length);
  assert.deepEqual(actorArt({ kind: "unknown-kind" }), arts.grunt);
});

test("vertical movement follows world Y, with diagonal hysteresis and idle retention", () => {
  const g = quiet(), motion = new ArtMotion();
  const e = enemy(999, 300, 240, 100, "shield");
  g.enemies.push(e);
  motion.update(g, DT);
  const move = (x, y) => {
    g.input = { x, y };
    g.player.x += x;
    g.player.y += y;
    e.y -= y;
    motion.update(g, DT);
    return motion.get(g.player).view;
  };
  assert.equal(move(0, -1), "back");
  assert.equal(motion.get(e).view, "front");
  assert.equal(move(1, -1), "back");
  assert.equal(move(1, -0.5), "side");
  assert.equal(move(1, 1), "side");
  assert.equal(move(0, 1), "front");
  for (let i = 0; i < 10; i++) assert.equal(move(0, 0), "front");
  assert.equal(motion.get(g.player).frame, 0);
});

test("each design has separate side, front and rear cycles within the textures", () => {
  const used = new Set();
  for (const kind of ["player", "grunt", "runner", "boss", "bomber", "shield", "splitter", "caster", "summoner"]) {
    for (const view of ["front", "back", "side"]) {
      const cycle = new Set();
      for (let frame = 0; frame <= 6; frame++) {
        const { index } = actorFrame(actorArt({ kind }), { frame, view, face: 1 });
        assert.ok(!used.has(index) && index >= 0 && index < FRAME_COUNT);
        if (index >= EXTRA_START) {
          const r = atlasRect(index);
          assert.ok(r.x + r.width <= 1584 && r.y + r.height <= 1408);
        }
        if (frame) cycle.add(index);
      }
      assert.ok(cycle.size >= 3);
      cycle.forEach(i => used.add(i));
    }
  }
});
