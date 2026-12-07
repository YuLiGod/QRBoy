import { test } from "node:test";
import assert from "node:assert/strict";
import { Game, RULES } from "../dist/assets/scripts/core.js";
function makeGame(seed) {
  const game = new Game(seed);
  game.player.x = 210;
  game.player.y = 420;
  game.enemies = [];
  game.spawnClock = 100;
  return game;
}
test("three weak blades trade for one blade with three toughness", () => {
  const g = makeGame(1),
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
  const g = makeGame(2);
  g.player.blades = g.player.blades.slice(0, 1);
  g.player.blades[0].hp = 1;
  const e = g.spawn("elite");
  g.clash(g.player, g.player.blades[0], e, e.blades[0]);
  assert.equal(g.player.blades.length, 1);
  assert.equal(g.player.blades[0].hp, 1);
  assert.ok(g.player.blades[0].stun >= 0.6);
  g.damage(g.player, 1000);
  g.tick(0.01);
  assert.equal(g.phase, "lost");
});
test("ordinary experience does not restore or award blades", () => {
  const g = makeGame(3);
  g.player.blades.length = 1;
  g.drops = [{ x: g.player.x, y: g.player.y, xp: 3, shards: 0 }];
  g.tick(0.01);
  assert.equal(g.player.blades.length, 1);
  assert.equal(g.xp, 3);
});
test("pause and upgrade freeze battle; legal choice resumes", () => {
  const g = makeGame(4);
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
test("boss defeat continues survival and schedules another boss", () => {
  const g = makeGame(5);
  g.time = RULES.bossAt - 0.01;
  g.tick(0.02);
  assert.equal(g.enemies.filter((e) => e.kind === "boss").length, 1);
  g.enemies.find((e) => e.kind === "boss").hp = 0;
  g.tick(0.02);
  assert.equal(g.phase, "playing");
  assert.equal(g.bossesDefeated, 1);
  g.time = g.nextBossAt - 0.01;
  g.tick(0.02);
  const bosses = g.enemies.filter((e) => e.kind === "boss");
  assert.equal(bosses.length, 1);
  assert.ok(bosses[0].maxHp > 600);
  g.time += 600;
  g.tick(0.02);
  assert.equal(g.enemies.filter((e) => e.kind === "boss").length, 1);
});
test("same contact cannot drain blade multiple times in one collision", () => {
  const g = makeGame(6),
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
test("old global quality upgrade is removed and guard does not repair blades", () => {
  const g = makeGame(7);
  g.choices = [{ id: "tier" }];
  g.phase = "upgrade";
  assert.equal(g.choose("tier"), false);
  g.player.blades[0].hp = 1;
  g.choices = [{ id: "guard" }];
  assert.equal(g.choose("guard"), true);
  assert.equal(g.player.blades[0].hp, 1);
  assert.equal(g.toughness, 2);
});
test("long deterministic battle remains bounded and free from NaN", () => {
  const g = makeGame(9);
  g.player.hp = g.player.maxHp = 1e8;
  for (let i = 0; i < 12000; i++) {
    if (g.phase === "upgrade") g.choose(g.choices[0].id);
    g.input = { x: Math.cos(i / 100), y: Math.sin(i / 100) };
    g.tick(0.02);
    assert.ok(Number.isFinite(g.player.x));
    assert.ok(
      g.player.blades.length >= 1 && g.player.blades.length <= RULES.maxBlades,
    );
    assert.ok(g.enemies.length <= 22);
  }
  assert.ok(g.bossSpawned || g.bossesDefeated > 0);
});

test("relative drag stops without drift, reverses immediately, and respects boundaries", () => {
  const g = makeGame(12);
  g.enemies = [];
  g.spawnClock = 100;
  const x = g.player.x;
  g.drag(40, 0);
  assert.ok(Math.abs(g.player.x - x - 43.3664) < 0.001);
  const stopped = g.player.x;
  for (let i = 0; i < 30; i++) g.tick(0.02);
  assert.equal(g.player.x, stopped);
  g.drag(-10, 0);
  assert.ok(Math.abs(g.player.x - stopped + 10.8416) < 0.001);
  g.drag(5000, 5000);
  assert.ok(Math.abs(g.player.x - (RULES.width - 23)) < 0.002);
  assert.ok(Math.abs(g.player.y - (RULES.height - 30)) < 0.002);
  const edge = g.player.x;
  g.pause();
  g.drag(-100, -100);
  assert.equal(g.player.x, edge);
});
test("fast swipe checks enemies along its path instead of teleporting through them", () => {
  const g = makeGame(13);
  g.enemies = [];
  g.spawnClock = 100;
  g.player.x = 90;
  const enemy = g.spawn("guard", 210, g.player.y);
  enemy.blades = [];
  enemy.speed = 0;
  g.drag(240, 0);
  assert.ok(g.player.hp < g.player.maxHp);
});

test("solid monster body blocks fast drags, permits sliding, and uses boss radius", () => {
  const g = makeGame(20);
  g.enemies = [];
  g.spawnClock = 100;
  g.player.x = 90;
  const enemy = g.spawn("guard", 210, 420);
  enemy.blades = [];
  enemy.hp = enemy.maxHp = 1e6;
  enemy.speed = 0;
  g.drag(350, 0);
  assert.ok(g.player.x <= 180.001);
  assert.ok(g.player.x >= 179.9);
  const y = g.player.y;
  g.drag(30, -45);
  assert.ok(g.player.y < y);
  assert.ok(
    Math.hypot(g.player.x - enemy.x, g.player.y - enemy.y) >= 30 - 0.001,
  );
  g.enemies = [];
  g.player.x = 90;
  g.player.y = 420;
  const boss = g.spawn("boss", 210, 420);
  boss.hp = 1e6;
  boss.blades = [];
  g.drag(350, 0);
  assert.ok(g.player.x <= 210 - 42 + 0.001);
});
test("walls and multiple bodies remain solid through repeated diagonal drags", () => {
  const g = makeGame(21);
  g.enemies = [];
  g.spawnClock = 100;
  g.player.x = 80;
  g.player.y = 200;
  for (const [x, y] of [
    [145, 200],
    [175, 230],
    [220, 180],
    [350, 500],
  ]) {
    const e = g.spawn("guard", x, y);
    e.blades = [];
    e.hp = e.maxHp = 1e9;
    e.speed = 0;
  }
  for (let i = 0; i < 1000; i++) {
    g.drag((g.random() - 0.5) * 140, (g.random() - 0.5) * 140);
    assert.ok(
      g.player.x >= 23 - 0.001 && g.player.x <= RULES.width - 23 + 0.001,
    );
    assert.ok(
      g.player.y >= 30 - 0.001 && g.player.y <= RULES.height - 30 + 0.001,
    );
    for (const e of g.enemies)
      assert.ok(
        Math.hypot(g.player.x - e.x, g.player.y - e.y) >=
          g.player.radius + e.radius - 0.001,
      );
  }
});
test("enemies cannot spawn inside the player and dead enemies do not block", () => {
  const g = makeGame(22);
  g.enemies = [];
  const e = g.spawn("grunt", g.player.x, g.player.y);
  assert.ok(
    Math.hypot(e.x - g.player.x, e.y - g.player.y) > e.radius + g.player.radius,
  );
  g.enemies = [];
  g.player.x = 90;
  const dead = g.spawn("grunt", 160, 420);
  dead.hp = 0;
  g.drag(160, 0);
  assert.ok(g.player.x > 200);
});

test("world exceeds the viewport and camera follows without exposing out-of-world space", () => {
  const g = new Game(30);
  assert.ok(RULES.width > RULES.viewWidth * 2);
  assert.ok(RULES.height > RULES.viewHeight * 2);
  const start = g.camera;
  g.enemies = [];
  g.drag(150, 0);
  assert.ok(g.camera.x > start.x);
  g.player.x = 23;
  g.player.y = 30;
  assert.equal(g.camera.x, 0);
  assert.equal(g.camera.y, -RULES.topHUD);
  g.player.x = RULES.width - 23;
  g.player.y = RULES.height - 30;
  assert.equal(g.camera.x, RULES.width - RULES.viewWidth);
  assert.equal(g.camera.y, RULES.height - RULES.bottomHUD);
});
test("off-screen monsters stay nearby and approach the player; boss is nearby too", () => {
  const g = new Game(31);
  g.player.hp = 1e6;
  assert.ok(g.enemies.some((e) => !g.visible(e.x, e.y, 0)));
  for (let i = 0; i < 100; i++) {
    const e = g.spawn();
    assert.ok(Math.hypot(e.x - g.player.x, e.y - g.player.y) <= 471);
  }
  const e = g.enemies.find(
    (e) => Math.hypot(e.x - g.player.x, e.y - g.player.y) > 200,
  );
  const before = Math.hypot(e.x - g.player.x, e.y - g.player.y);
  g.tick(0.04);
  assert.ok(Math.hypot(e.x - g.player.x, e.y - g.player.y) < before);
  const boss = g.spawn("boss");
  assert.ok(Math.hypot(boss.x - g.player.x, boss.y - g.player.y) <= 261);
});

test("corner spawns stay nearby without overlapping the player", () => {
  const g = new Game(32);
  g.enemies = [];
  g.player.x = 23;
  g.player.y = 30;
  for (let i = 0; i < 100; i++) {
    const e = g.spawn(i % 5 === 0 ? "boss" : "grunt");
    const d = Math.hypot(e.x - g.player.x, e.y - g.player.y);
    assert.ok(d >= e.radius + g.player.radius);
    assert.ok(d <= 471);
  }
});

test("distant idle enemies do not exhaust the nearby spawn slots", () => {
  const g = new Game(33);
  g.enemies = [];
  for (let i = 0; i < 20; i++) g.spawn("grunt", 50, 50);
  g.spawnClock = 0;
  g.tick(0.02);
  assert.equal(g.enemies.length, 20);
  assert.ok(
    g.enemies.some((e) => Math.hypot(e.x - g.player.x, e.y - g.player.y) < 471),
  );
});

test("map movement is another 10% faster and blades orbit clockwise in screen coordinates", () => {
  const g = makeGame(50);
  g.enemies = [];
  g.player.angle = 0;
  const x = g.player.x;
  g.input = { x: 1, y: 0 };
  for (let i = 0; i < 50; i++) g.tick(0.02);
  assert.ok(Math.abs(g.player.x - x - 162.624) < 0.001);
  g.player.angle = 0;
  g.input = { x: 0, y: 0 };
  const first = g.positions(g.player)[0];
  g.tick(0.02);
  const next = g.positions(g.player)[0];
  assert.ok(next.y > first.y && next.x < first.x);
});

test("first upgrade explains choices once per run; invalid choices do not dismiss it", () => {
  const g = makeGame(90);
  g.offer();
  assert.equal(g.showUpgradeHelp, true);
  assert.equal(g.choose("invalid"), false);
  assert.equal(g.showUpgradeHelp, true);
  g.choose(g.choices[0].id);
  g.offer();
  assert.equal(g.showUpgradeHelp, false);
  assert.equal(new Game(91).showUpgradeHelp, true);
});
test("all ordinary enemy types get stronger during endless survival", () => {
  const g = makeGame(92);
  for (const kind of ["grunt", "guard", "runner", "elite"]) {
    g.time = 0;
    const early = g.spawn(kind);
    g.time = 600;
    const late = g.spawn(kind);
    assert.ok(late.hp > early.hp);
    assert.ok(late.damage > early.damage);
  }
});

test("blade impact feedback is located at contact, gated by cooldown and expires", () => {
  const g = makeGame(101),
    e = g.spawn("elite", 350, 420);
  const a = g.player.blades[0],
    b = e.blades[0];
  a.hp = a.maxHp = b.hp = b.maxHp = 3;
  const ap = g.positions(g.player)[0],
    bp = g.positions(e)[0];
  g.clash(g.player, a, e, b);
  assert.equal(g.impacts.length, 1);
  assert.equal(g.impacts[0].x, (ap.x + bp.x) / 2);
  assert.equal(g.impacts[0].y, (ap.y + bp.y) / 2);
  assert.deepEqual(g.sounds, ["clash"]);
  assert.ok(a.flash > 0);
  a.stun = b.stun = 0;
  g.clash(g.player, a, e, b);
  assert.equal(g.impacts.length, 1);
  g.enemies = [];
  for (let i = 0; i < 30; i++) g.tick(0.02);
  assert.equal(g.impacts.length, 0);
  assert.equal(a.flash, 0);
});
test("broken blades scatter tier-colored fragments; last blade never shatters", () => {
  const g = makeGame(102),
    e = g.spawn("elite", 350, 420);
  g.player.blades = [g.player.blades[0]];
  const a = g.player.blades[0],
    b = e.blades[0];
  a.hp = 1;
  b.hp = 1;
  e.tier = 3;
  b.tier = 3;
  const bp = g.positions(e)[0];
  g.clash(g.player, a, e, b);
  const fragments = g.impacts.filter((x) => x.broken);
  assert.equal(fragments.length, 1);
  assert.equal(fragments[0].x, bp.x);
  assert.equal(fragments[0].color, "#c797ff");
  assert.deepEqual(g.sounds, ["break"]);
  assert.equal(g.player.blades[0], a);
  assert.ok(a.stun > 0.6);
});

test("blade loot quality is time-gated even with maximum luck", () => {
  const g = makeGame(801);
  g.ranks.luck = 3;
  for (const [time, cap] of [
    [0, 0],
    [59.9, 0],
    [60, 1],
    [149.9, 1],
    [150, 2],
    [300, 3],
    [479.9, 3],
    [480, 4],
  ]) {
    g.time = time;
    const seen = new Set();
    for (let i = 0; i < 2000; i++) {
      const tier = g.rollDropTier();
      assert.ok(tier <= cap);
      seen.add(tier);
    }
    assert.ok(seen.has(cap));
  }
});
test("individual blade loot adds one, retains quality, and replaces only a weaker blade at cap", () => {
  const g = makeGame(802),
    p = g.player;
  const drop = { id: 1000, x: p.x, y: p.y, tier: 4, life: 90 };
  g.bladeDrops = [drop];
  g.tick(0.02);
  assert.equal(p.blades.length, 4);
  assert.equal(g.capacity, 8);
  assert.equal(g.bladeDrops.length, 0);
  const gold = p.blades.at(-1);
  assert.equal(gold.tier, 4);
  assert.equal(gold.maxHp, 3);
  assert.ok(g.bladeDamage(gold) > g.bladeDamage(p.blades[0]));
  g.choices = [{ id: "tier" }];
  g.phase = "upgrade";
  g.choose("tier");
  assert.equal(gold.tier, 4);
  while (p.blades.length < g.capacity) g.collectBlade({ ...drop, tier: 0 });
  g.collectBlade({ ...drop, tier: 3 });
  assert.equal(p.blades.length, g.capacity);
  assert.ok(p.blades.some((b) => b.tier === 3));
  const xp = g.xp;
  g.collectBlade({ ...drop, tier: 0 });
  assert.equal(p.blades.length, g.capacity);
  assert.equal(g.xp, xp + 2);
});
test("nearby blade drops remain bounded, expire, and freeze with pause", () => {
  const g = makeGame(803);
  for (let i = 0; i < 100; i++) {
    const d = g.spawnBladeDrop();
    assert.ok(Math.hypot(d.x - g.player.x, d.y - g.player.y) <= 301);
  }
  assert.equal(g.bladeDrops.length, 20);
  g.bladeDrops.forEach((d) => (d.life = 0.01));
  g.bladeDropClock = 100;
  g.pause();
  g.tick(0.02);
  assert.equal(g.bladeDrops.length, 20);
  g.pause();
  g.tick(0.02);
  assert.equal(g.bladeDrops.length, 0);
});
test("unarmed enemies close the gap and deal contact damage without blades", () => {
  const g = makeGame(804),
    p = g.player;
  p.blades = [];
  const e = g.spawn("brawler", p.x + 50, p.y);
  assert.equal(e.blades.length, 0);
  for (let i = 0; i < 60; i++) g.tick(0.02);
  assert.ok(p.hp < p.maxHp);
  assert.ok(Math.hypot(e.x - p.x, e.y - p.y) >= e.radius + p.radius);
});

test("all ordinary monsters are unarmed; elites and bosses reward experience and homing blades", () => {
  const g = makeGame(901);
  for (const kind of ["grunt", "guard", "runner", "brawler"]) {
    const e = g.spawn(kind);
    assert.equal(e.blades.length, 0);
    assert.equal(e.bladeReward.length, 0);
  }
  g.enemies = [];
  g.time = 160;
  g.nextBossAt = 999;
  g.eliteClock = 999;
  g.player.hp = 1e6;
  g.player.maxHp = 1e6;
  const e = g.spawn("elite", g.player.x + 100, g.player.y);
  const count = e.bladeReward.length;
  assert.equal(count, e.eliteStyle === "blade" ? 5 : 3);
  e.blades = [];
  e.hp = 0;
  g.tick(0.02);
  assert.equal(g.absorbingBlades.length, count);
  assert.ok(g.drops.some((d) => d.xp === 12));
  assert.equal(g.phase, "playing");
  const before = g.player.blades.length;
  for (let i = 0; i < 100; i++) {
    if (g.phase === "upgrade") g.choose(g.choices[0].id);
    g.tick(0.02);
  }
  assert.equal(g.absorbingBlades.length, 0);
  assert.ok(g.player.blades.length > before);
  const boss = g.spawn("boss", g.player.x + 120, g.player.y);
  boss.hp = 0;
  g.tick(0.02);
  assert.equal(g.absorbingBlades.length, 8);
  assert.ok(g.drops.some((d) => d.xp === 30));
});
test("level growth expands capacity, large formations remain bounded and evenly spaced", () => {
  const g = makeGame(902);
  assert.equal(g.capacity, 8);
  g.nextUpgradeAt = 0;
  g.xp = g.xpNeed;
  g.tick(0.02);
  assert.equal(g.capacity, 10);
  g.choose(g.choices.find((c) => c.id !== "myriad").id);
  g.capacity = 40;
  g.player.blades = [];
  g.fill();
  g.enemies = [];
  g.spawnClock = 100;
  g.bladeDropClock = 100;
  for (let i = 0; i < 50; i++) g.tick(0.02);
  const positions = g.positions(g.player);
  assert.equal(positions.length, 40);
  const radii = [...new Set(positions.map((p) => Math.round(p.radius)))];
  assert.equal(radii.length, 2);
  assert.ok(g.player.orbit > 100 && g.player.orbit <= 135);
  for (const radius of radii) {
    const ring = positions.filter((p) => Math.round(p.radius) === radius);
    const angles = ring
      .map((p) => ((p.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2))
      .sort((a, b) => a - b);
    for (let i = 0; i < angles.length; i++) {
      const gap =
        (angles[(i + 1) % angles.length] - angles[i] + Math.PI * 2) %
        (Math.PI * 2);
      assert.ok(Math.abs(gap - (Math.PI * 2) / angles.length) < 0.001);
    }
  }
  for (let i = 0; i < 60; i++) {
    g.nextUpgradeAt = 0;
    g.xp = g.xpNeed;
    g.tick(0.02);
    if (g.phase === "upgrade")
      g.choose(g.choices.find((c) => c.id !== "myriad").id);
  }
  assert.equal(g.capacity, 40);
});

test("upgrade pacing preserves earned XP without back-to-back pauses", () => {
  const g = makeGame(1201);
  g.xp = 200;
  g.tick(0.02);
  assert.equal(g.phase, "playing");
  assert.equal(g.xp, 200);
  g.time = 18;
  g.tick(0.02);
  assert.equal(g.phase, "upgrade");
  const remainder = g.xp;
  g.choose(g.choices[0].id);
  g.tick(0.02);
  assert.equal(g.phase, "playing");
  assert.equal(g.xp, remainder);
  g.time = g.nextUpgradeAt;
  g.tick(0.02);
  assert.equal(g.phase, "upgrade");
});
test("elites arrive early and continue spawning with a live boss and full mob pool", () => {
  const g = makeGame(1202);
  g.time = 20;
  g.tick(0.02);
  assert.equal(g.enemies.filter((e) => e.kind === "elite").length, 1);
  g.time = RULES.bossAt;
  g.tick(0.02);
  assert.equal(g.enemies.filter((e) => e.kind === "boss").length, 1);
  while (g.enemies.length < 20) g.spawn("grunt");
  g.time = g.eliteClock;
  g.tick(0.02);
  assert.equal(g.enemies.filter((e) => e.kind === "elite").length, 2);
  assert.equal(g.enemies.filter((e) => e.kind === "boss").length, 1);
  g.spawnClock = 0;
  g.enemies = g.enemies.filter((e) => e.kind !== "grunt");
  g.tick(0.02);
  assert.ok(g.spawnClock < 2);
});

test("blade supplies arrive sooner and closer with a wider starting orbit", () => {
  const g = makeGame(1301);
  g.player.x = 630;
  g.player.y = 900;
  g.time = 2.99;
  g.bladeDropClock = 0.01;
  g.tick(0.02);
  assert.equal(g.bladeDrops.length, 1);
  assert.ok(g.bladeDropClock >= 4 && g.bladeDropClock <= 7);
  for (let i = 0; i < 50; i++) {
    const d = g.spawnBladeDrop();
    const distance = Math.hypot(d.x - g.player.x, d.y - g.player.y);
    assert.ok(distance >= 99.99 && distance <= 240.01);
    assert.equal(d.tier, 0);
  }
  assert.equal(g.bladeDrops.length, 20);
  assert.equal(g.player.orbit, 71);
  assert.ok(
    g.positions(g.player).every((p) => Math.abs(p.radius - 71) < 0.001),
  );
});

test("10 to 60 FPS preserve movement speed and elapsed time", () => {
  for (const fps of [10, 18, 20, 30, 60]) {
    const g = makeGame(1401);
    g.input = { x: 1, y: 0 };
    const x = g.player.x;
    for (let i = 0; i < fps; i++) g.tick(1 / fps);
    assert.ok(
      Math.abs(g.player.x - x - RULES.playerBaseSpeed) < 0.001,
      `fps ${fps}`,
    );
    assert.ok(Math.abs(g.time - 1) < 0.00001);
  }
});
test("low FPS substeps preserve body collision and stop when upgrade pauses play", () => {
  const g = makeGame(1402);
  g.input = { x: 1, y: 0 };
  const e = g.spawn("grunt", g.player.x + 60, g.player.y);
  e.speed = 0;
  for (let i = 0; i < 10; i++) g.tick(0.1);
  assert.ok(g.player.x <= e.x - e.radius - g.player.radius + 0.01);
  const h = makeGame(1403);
  h.nextUpgradeAt = 0;
  h.xp = h.xpNeed;
  h.tick(0.1);
  assert.equal(h.phase, "upgrade");
  assert.ok(h.time <= 0.02);
  h.tick(100);
  assert.ok(h.time <= 0.02);
  const stalled = makeGame(1404);
  stalled.input = { x: 1, y: 0 };
  const x = stalled.player.x;
  stalled.tick(100);
  assert.ok(stalled.player.x - x <= RULES.playerBaseSpeed * 0.2 + 0.001);
  for (const dt of [NaN, Infinity, -1]) stalled.tick(dt);
  assert.ok(Number.isFinite(stalled.player.x));
});
