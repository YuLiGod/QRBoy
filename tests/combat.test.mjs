import { test } from "node:test";
import assert from "node:assert/strict";
import { Game, RULES, ENEMIES } from "../dist/assets/scripts/core.js";
import { BEHAVIOR, HITSTOP } from "../dist/assets/scripts/config.js";

function makeGame(seed) {
  const game = new Game(seed);
  game.player.x = 210;
  game.player.y = 420;
  game.enemies = [];
  game.spawnClock = 100;
  game.nextWaveAt = 1e9;
  game.obstacles = [];
  return game;
}
/** Hold the stick in one direction for `seconds` (60 FPS). */
function walk(g, x, y, seconds) {
  g.input = { x, y };
  for (let i = 0; i < Math.round(seconds * 60); i++) g.tick(1 / 60);
  g.input = { x: 0, y: 0 };
}
/** A harmless, immobile, unarmed target. */
function dummy(g, kind, x, y, hp = 1e6) {
  const e = g.spawn(kind, x, y);
  e.blades = [];
  e.hp = e.maxHp = hp;
  e.speed = 0;
  e.damage = 0;
  return e;
}

test("three weak blades trade for one blade with three toughness", () => {
  const g = makeGame(1),
    p = g.player,
    e = g.spawn("grunt", 100, 100);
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
  g.drops = [{ x: g.player.x, y: g.player.y, xp: 3 }];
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
  assert.ok(g.events.some((e) => e.type === "bossSpawn"));
  g.enemies.find((e) => e.kind === "boss").hp = 0;
  g.tick(0.02);
  assert.equal(g.phase, "playing");
  assert.equal(g.bossesDefeated, 1);
  assert.ok(g.hitStop > 0, "a boss kill freezes briefly");
  g.hitStop = 0;
  assert.ok(g.nextBossAt - RULES.bossAt <= RULES.bossEvery + 0.1);
  g.time = g.nextBossAt - 0.01;
  g.tick(0.02);
  const bosses = g.enemies.filter((e) => e.kind === "boss");
  assert.equal(bosses.length, 1);
  assert.ok(bosses[0].maxHp > ENEMIES.boss.hp);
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
test("removed cards (global quality, pierce, guard, luck, crit) are rejected", () => {
  const g = makeGame(7);
  for (const id of ["tier", "pierce", "guard", "luck", "crit"]) {
    g.choices = [{ id }];
    g.phase = "upgrade";
    assert.equal(g.choose(id), false, id);
  }
  assert.equal(g.toughness, undefined);
  assert.equal(g.fill, undefined);
  assert.equal(g.drag, undefined);
});
test("long deterministic battle remains bounded and free from NaN", () => {
  const g = new Game(9);
  g.player.hp = g.player.maxHp = 1e8;
  for (let i = 0; i < 15000; i++) {
    if (g.phase === "upgrade") g.choose(g.choices[0].id);
    g.input = { x: Math.cos(i / 100), y: Math.sin(i / 100) };
    g.events.length = 0;
    g.tick(0.02);
    assert.ok(Number.isFinite(g.player.x) && Number.isFinite(g.player.y));
    assert.ok(g.player.blades.length >= 1 && g.player.blades.length <= g.maxCapacity);
    assert.ok(g.enemies.length <= RULES.hardCap + 1, `${g.enemies.length} enemies`);
    for (const e of g.enemies) assert.ok(Number.isFinite(e.x) && Number.isFinite(e.hp));
    assert.ok(g.projectiles.length <= 48 && g.effects.length <= 60 && g.impacts.length <= 32);
  }
  assert.ok(g.bossSpawned || g.bossesDefeated > 0);
});

test("analog stick: proportional speed, no drift, immediate reversal, arena bounds", () => {
  const g = makeGame(12);
  const x = g.player.x;
  walk(g, 1, 0, 0.5);
  assert.ok(Math.abs(g.player.x - x - RULES.playerBaseSpeed * 0.5) < 0.01);
  const stopped = g.player.x;
  for (let i = 0; i < 30; i++) g.tick(0.02);
  assert.equal(g.player.x, stopped);
  walk(g, -0.5, 0, 0.5);
  assert.ok(Math.abs(stopped - g.player.x - RULES.playerBaseSpeed * 0.25) < 0.01);
  // Values above 1 are normalised.
  const before = g.player.x;
  walk(g, 5, 0, 0.1);
  assert.ok(Math.abs(g.player.x - before - RULES.playerBaseSpeed * 0.1) < 0.01);
  walk(g, 1, 1, 20);
  assert.ok(Math.abs(g.player.x - (RULES.width - 23)) < 0.002);
  assert.ok(Math.abs(g.player.y - (RULES.height - 30)) < 0.002);
  const edge = g.player.x;
  g.pause();
  walk(g, -1, -1, 1);
  assert.equal(g.player.x, edge);
});
test("solid monster body blocks movement, permits sliding, and uses boss radius", () => {
  const g = makeGame(20);
  g.player.x = 90;
  g.player.blades = [];
  const enemy = dummy(g, "grunt", 210, 420);
  walk(g, 1, 0, 2);
  assert.ok(g.player.x <= 180.001);
  assert.ok(g.player.x >= 179.9);
  const y = g.player.y;
  walk(g, 0.55, -0.83, 0.4);
  assert.ok(g.player.y < y);
  assert.ok(Math.hypot(g.player.x - enemy.x, g.player.y - enemy.y) >= 30 - 0.001);
  g.enemies = [];
  g.player.x = 90;
  g.player.y = 420;
  const boss = dummy(g, "boss", 210, 420);
  boss.attack = 1e9;
  walk(g, 1, 0, 2);
  assert.ok(g.player.x <= 210 - 42 + 0.001);
});
test("walls and multiple bodies remain solid through random movement", () => {
  const g = makeGame(21);
  g.player.x = 80;
  g.player.y = 200;
  g.player.blades = [];
  for (const [x, y] of [
    [145, 200],
    [175, 230],
    [220, 180],
    [350, 500],
  ])
    dummy(g, "grunt", x, y);
  for (let i = 0; i < 400; i++) {
    walk(g, g.random() - 0.5, g.random() - 0.5, 0.1);
    assert.ok(g.player.x >= 23 - 0.001 && g.player.x <= RULES.width - 23 + 0.001);
    assert.ok(g.player.y >= 30 - 0.001 && g.player.y <= RULES.height - 30 + 0.001);
    for (const e of g.enemies)
      assert.ok(Math.hypot(g.player.x - e.x, g.player.y - e.y) >= g.player.radius + e.radius - 0.001);
  }
});
test("enemies cannot spawn inside the player and dead enemies do not block", () => {
  const g = makeGame(22);
  const e = g.spawn("grunt", g.player.x, g.player.y);
  assert.ok(Math.hypot(e.x - g.player.x, e.y - g.player.y) > e.radius + g.player.radius);
  g.enemies = [];
  g.player.x = 90;
  const dead = g.spawn("grunt", 160, 420);
  dead.hp = 0;
  walk(g, 1, 0, 1);
  assert.ok(g.player.x > 200);
});

test("world exceeds the viewport and camera follows without exposing out-of-world space", () => {
  const g = new Game(30);
  assert.ok(RULES.width > RULES.viewWidth * 2);
  assert.ok(RULES.height > RULES.viewHeight * 2);
  const start = g.camera;
  g.enemies = [];
  walk(g, 1, 0, 1);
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
  const e = g.enemies.find((e) => Math.hypot(e.x - g.player.x, e.y - g.player.y) > 200);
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
test("distant idle enemies are recycled near the player", () => {
  const g = new Game(33);
  g.enemies = [];
  for (let i = 0; i < 20; i++) g.spawn("grunt", 50, 50);
  g.spawnClock = 0;
  g.tick(0.02);
  assert.equal(g.enemies.length, 20);
  assert.ok(g.enemies.some((e) => Math.hypot(e.x - g.player.x, e.y - g.player.y) < 471));
});

test("map movement speed and blades orbit clockwise in screen coordinates", () => {
  const g = makeGame(50);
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
test("every enemy kind gets tougher during endless survival", () => {
  const g = makeGame(92);
  for (const kind of ["grunt", "runner", "shield", "bomber", "splitter", "caster", "summoner", "elite"]) {
    g.time = 0;
    const early = g.spawn(kind);
    g.time = 600;
    const late = g.spawn(kind);
    assert.ok(late.hp > early.hp, kind);
    if (kind !== "bomber") assert.ok(late.damage > early.damage, kind);
    if (kind !== "elite") assert.ok(late.speed > early.speed, kind);
  }
});
test("legacy kinds spawn the merged melee enemy; every kind has a distinct spec", () => {
  const g = makeGame(93);
  assert.equal(g.spawn("guard").kind, "grunt");
  assert.equal(g.spawn("brawler").kind, "grunt");
  const melee = [ENEMIES.grunt, ENEMIES.runner];
  assert.ok(melee[1].speed > melee[0].speed * 1.5 && melee[1].hp < melee[0].hp);
  assert.ok(Object.keys(ENEMIES).length >= 8);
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
test("broken blades scatter tier-colored fragments, emit bladeBreak and hit stop", () => {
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
  assert.ok(g.events.some((x) => x.type === "bladeBreak" && x.owner === "enemy" && x.tier === 3));
  assert.equal(g.hitStop, HITSTOP.bladeBreak);
});

test("blade loot quality is time-gated", () => {
  const g = makeGame(801);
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
  assert.ok(g.events.some((e) => e.type === "pickup" && e.tier === 4));
  const gold = p.blades.at(-1);
  assert.equal(gold.tier, 4);
  assert.equal(gold.maxHp, 3);
  assert.ok(g.bladeDamage(gold) > g.bladeDamage(p.blades[0]));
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
  assert.ok(g.events.some((x) => x.type === "playerHurt" && x.source === "grunt"));
  assert.ok(Math.hypot(e.x - p.x, e.y - p.y) >= e.radius + p.radius - 0.5);
});

test("ordinary monsters are unarmed; elites and bosses reward experience and homing blades", () => {
  const g = makeGame(901);
  for (const kind of ["grunt", "runner", "shield", "bomber", "splitter", "caster", "summoner"]) {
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
  assert.ok(g.drops.some((d) => d.xp === ENEMIES.elite.xp));
  assert.ok(g.events.some((x) => x.type === "kill" && x.kind === "elite"));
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
  assert.ok(g.drops.some((d) => d.xp === ENEMIES.boss.xp));
});
test("level growth expands capacity, large formations remain bounded and evenly spaced", () => {
  const g = makeGame(902);
  assert.equal(g.capacity, 8);
  g.xp = g.xpNeed;
  g.tick(0.02);
  assert.equal(g.capacity, 10);
  assert.ok(g.events.some((e) => e.type === "levelUp" && e.level === 2));
  g.choose(g.choices.find((c) => !["myriad", "blade"].includes(c.id)).id);
  g.ranks = {};
  g.capacity = 40;
  g.player.blades = [];
  while (g.player.blades.length < 40) g.collectBlade({ tier: 0 });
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
      const gap = (angles[(i + 1) % angles.length] - angles[i] + Math.PI * 2) % (Math.PI * 2);
      assert.ok(Math.abs(gap - (Math.PI * 2) / angles.length) < 0.001);
    }
  }
  for (let i = 0; i < 60; i++) {
    g.nextUpgradeAt = 0;
    g.xp = g.xpNeed;
    g.tick(0.02);
    if (g.phase === "upgrade") g.choose(g.choices.find((c) => !["myriad", "blade"].includes(c.id)).id);
  }
  assert.equal(g.capacity, 40);
});

test("upgrades follow earned XP with only a short anti-chain gap", () => {
  const g = makeGame(1201);
  g.xp = 200;
  g.tick(0.02);
  assert.equal(g.phase, "upgrade");
  const remainder = g.xp;
  assert.equal(remainder, 200 - 12);
  g.choose(g.choices[0].id);
  g.tick(0.02);
  assert.equal(g.phase, "playing");
  assert.equal(g.xp, remainder);
  assert.ok(g.nextUpgradeAt - g.time <= 2);
  for (let i = 0; i < 150 && g.phase === "playing"; i++) g.tick(0.02);
  assert.equal(g.phase, "upgrade");
  assert.ok(g.time < 2);
});
test("elites arrive early and keep spawning with a live boss and a full mob pool", () => {
  const g = makeGame(1202);
  g.time = g.eliteClock;
  g.tick(0.02);
  assert.equal(g.enemies.filter((e) => e.kind === "elite").length, 1);
  g.time = RULES.bossAt;
  g.tick(0.02);
  assert.equal(g.enemies.filter((e) => e.kind === "boss").length, 1);
  while (g.enemies.length < RULES.hardCap) g.spawn("grunt");
  g.time = Math.max(150, g.eliteClock);
  g.tick(0.02);
  assert.equal(g.enemies.filter((e) => e.kind === "elite").length, 2);
  assert.equal(g.enemies.filter((e) => e.kind === "boss").length, 1);
  assert.ok(g.enemies.length <= RULES.hardCap + 1);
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
  assert.ok(g.positions(g.player).every((p) => Math.abs(p.radius - 71) < 0.001));
});

test("10 to 60 FPS preserve movement speed and elapsed time", () => {
  for (const fps of [10, 18, 20, 30, 60]) {
    const g = makeGame(1401);
    g.input = { x: 1, y: 0 };
    const x = g.player.x;
    for (let i = 0; i < fps; i++) g.tick(1 / fps);
    assert.ok(Math.abs(g.player.x - x - RULES.playerBaseSpeed) < 0.001, `fps ${fps}`);
    assert.ok(Math.abs(g.time - 1) < 0.00001);
  }
});
test("low FPS substeps preserve body collision and stop when upgrade pauses play", () => {
  const g = makeGame(1402);
  g.input = { x: 1, y: 0 };
  const e = g.spawn("grunt", g.player.x + 60, g.player.y);
  e.speed = 0;
  e.hp = e.maxHp = 1e6;
  for (let i = 0; i < 10; i++) g.tick(0.1);
  assert.ok(g.player.x <= e.x - e.radius - g.player.radius + 0.01);
  const h = makeGame(1403);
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

// ------------------------------------------------------------ blade reach fix
test("enemies standing inside the blade ring are swept, knocked back and staggered", () => {
  const g = makeGame(1501),
    p = g.player;
  const e = dummy(g, "grunt", p.x + 32, p.y - 9);
  e.speed = 44;
  const start = Math.hypot(e.x - p.x, e.y - p.y);
  let hit = false;
  for (let i = 0; i < 60 && !hit; i++) {
    g.tick(1 / 60);
    hit = e.hp < e.maxHp;
  }
  assert.ok(hit, "a blade passing over a hugging enemy must cut it");
  assert.ok(Math.hypot(e.x - p.x, e.y - p.y) > start + 5, "knocked outward");
  assert.ok(e.stagger > 0);
  assert.ok(e.hitFlash > 0 && e.hitFlash <= 0.1);
  const ev = g.events.find((x) => x.type === "hit");
  assert.ok(ev && ev.target === "grunt" && ev.amount > 0);
  // A staggered enemy does not walk.
  const x = e.x;
  g.player.blades = [];
  g.tick(0.02);
  assert.equal(e.x, x);
});
test("a hugging melee enemy dies to three blades instead of hitting forever", () => {
  const g = makeGame(1502),
    p = g.player;
  const e = g.spawn("grunt", p.x + 31, p.y);
  for (let i = 0; i < 300 && e.hp > 0; i++) g.tick(1 / 60);
  assert.ok(e.hp <= 0 || !g.enemies.includes(e));
  assert.ok(p.hp >= p.maxHp - 3 * ENEMIES.grunt.damage);
});
test("hit stop: crits freeze briefly, tick only consumes it, freezes are capped and spaced", () => {
  const g = makeGame(1503),
    p = g.player;
  g.milestoneCrit = 1; // force crits
  const e = dummy(g, "grunt", p.x + 71, p.y - 9);
  for (let i = 0; i < 120 && g.hitStop === 0; i++) g.tick(1 / 60);
  assert.equal(g.hitStop, HITSTOP.crit);
  assert.ok(g.events.some((x) => x.type === "hit" && x.crit));
  const t = g.time,
    x = e.x;
  g.tick(0.02);
  assert.equal(g.time, t, "the simulation is frozen during hit stop");
  assert.equal(e.x, x);
  g.tick(0.02);
  assert.equal(g.hitStop, 0);
  // Requests are capped and cannot chain back to back.
  g.requestHitStop(1);
  assert.equal(g.hitStop, 0);
  g.time += 1;
  g.requestHitStop(1);
  assert.ok(g.hitStop <= HITSTOP.max);
  // Over a long fight the freeze stays a small share of real time.
  const h = makeGame(1504);
  h.milestoneCrit = 1;
  for (let i = 0; i < 6; i++) dummy(h, "grunt", h.player.x + Math.cos(i) * 60, h.player.y + Math.sin(i) * 60);
  let frozen = 0;
  for (let i = 0; i < 600; i++) {
    const before = h.time;
    h.tick(1 / 60);
    if (h.time === before) frozen++;
  }
  assert.ok(frozen < 600 * 0.25, `frozen ${frozen} frames`);
});
test("boss hits stop for less time than ordinary crits", () => {
  assert.ok(HITSTOP.boss < HITSTOP.crit && HITSTOP.crit < HITSTOP.bladeBreak && HITSTOP.bladeBreak <= HITSTOP.max);
});
test("enemies push each other apart instead of stacking", () => {
  const g = makeGame(1505);
  g.player.blades = [];
  g.player.x = 600;
  const a = dummy(g, "grunt", 200, 420),
    b = dummy(g, "grunt", 202, 421),
    boss = dummy(g, "boss", 205, 425);
  boss.attack = 1e9;
  for (let i = 0; i < 30; i++) g.tick(1 / 60);
  for (const [u, v] of [
    [a, b],
    [a, boss],
    [b, boss],
  ])
    assert.ok(Math.hypot(u.x - v.x, u.y - v.y) >= u.radius + v.radius - 1);
  assert.ok(Math.hypot(boss.x - 205, boss.y - 425) < Math.hypot(a.x - 200, a.y - 420));
});

// ------------------------------------------------------------ new enemy behaviours
test("shield blocks blades from the front but not from behind", () => {
  const g = makeGame(1601),
    p = g.player;
  g.milestoneCrit = -1;
  const front = dummy(g, "shield", p.x + 71, p.y - 9, 1000);
  front.facing = Math.PI; // facing the player
  g.tick(1 / 60);
  for (let i = 0; i < 120 && front.hp === front.maxHp; i++) g.tick(1 / 60);
  const blocked = front.maxHp - front.hp;
  assert.ok(blocked > 0 && blocked <= g.bladeDamage(p.blades[0]) * BEHAVIOR.shield.blockedDamage + 1e-6);
  assert.ok(g.events.some((x) => x.type === "block"));
  const h = makeGame(1601);
  h.milestoneCrit = -1;
  const back = dummy(h, "shield", h.player.x + 71, h.player.y - 9, 1000);
  back.facing = 0; // turned away
  for (let i = 0; i < 120 && back.hp === back.maxHp; i++) {
    back.facing = 0;
    h.tick(1 / 60);
  }
  assert.ok(back.maxHp - back.hp >= h.bladeDamage(h.player.blades[0]) - 1e-6);
});
test("shield turns toward the player at a limited rate", () => {
  const g = makeGame(1602),
    p = g.player;
  p.blades = [];
  const s = dummy(g, "shield", p.x + 200, p.y);
  s.facing = 0; // facing away from the player
  g.tick(0.1);
  const turned = Math.abs(Math.atan2(Math.sin(s.facing), Math.cos(s.facing)));
  assert.ok(turned > 0 && turned <= BEHAVIOR.shield.turnRate * 0.1 + 1e-6);
});
test("bomber lights a fuse near the player, then explodes on everything around", () => {
  const g = makeGame(1603),
    p = g.player;
  p.blades = [];
  const b = g.spawn("bomber", p.x + 50, p.y);
  const victim = dummy(g, "grunt", p.x + 50, p.y + 40, 500);
  g.tick(0.02);
  assert.ok(b.fuse > 0, "fuse lit");
  for (let i = 0; i < 100 && g.enemies.includes(b); i++) g.tick(0.02);
  assert.ok(!g.enemies.includes(b));
  assert.ok(g.events.some((x) => x.type === "explode"));
  assert.ok(p.hp < p.maxHp);
  assert.equal(g.hurtSource, "explode");
  assert.ok(victim.hp < 500);
  assert.equal(g.kills, 0, "a self-detonation is not a kill");
});
test("a bomber popped early by blades explodes where it stands", () => {
  const g = makeGame(1604),
    p = g.player;
  const b = g.spawn("bomber", p.x + 300, p.y);
  const near = dummy(g, "grunt", p.x + 300, p.y + 30, 500);
  b.hp = 0;
  g.tick(0.02);
  assert.equal(g.kills, 1);
  assert.ok(g.events.some((x) => x.type === "explode" && Math.abs(x.x - (p.x + 300)) < 30));
  assert.ok(near.hp < 500);
  assert.equal(p.hp, p.maxHp);
});
test("splitter splits into splitlings on death", () => {
  const g = makeGame(1605),
    p = g.player;
  const s = g.spawn("splitter", p.x + 250, p.y);
  s.hp = 0;
  g.tick(0.02);
  const pieces = g.enemies.filter((e) => e.kind === "splitling");
  assert.equal(pieces.length, BEHAVIOR.splitter.pieces);
  assert.ok(pieces.every((e) => e.maxHp < s.maxHp && Math.hypot(e.x - s.x, e.y - s.y) < 40));
});
test("caster keeps its distance and fires an orb the blade ring can cut down", () => {
  const g = makeGame(1606),
    p = g.player;
  const c = g.spawn("caster", p.x + 120, p.y);
  c.attack = 100;
  for (let i = 0; i < 150; i++) g.tick(1 / 60);
  assert.ok(Math.hypot(c.x - p.x, c.y - p.y) >= BEHAVIOR.caster.keepMin - 5, "backs off");
  // Orb aimed straight through a dense ring is destroyed.
  while (p.blades.length < 8) g.collectBlade({ tier: 0 });
  g.projectiles.push({ x: p.x + 150, y: p.y - 9, vx: -135, vy: 0, damage: 9, life: 4, radius: 8, kind: "orb" });
  for (let i = 0; i < 90; i++) g.tick(1 / 60);
  assert.equal(g.projectiles.length, 0);
  assert.ok(g.events.some((x) => x.type === "block"));
  assert.equal(p.hp, p.maxHp);
  // Without blades it hits.
  p.blades = [];
  g.projectiles.push({ x: p.x + 60, y: p.y, vx: -135, vy: 0, damage: 9, life: 4, radius: 8, kind: "orb" });
  for (let i = 0; i < 60; i++) g.tick(1 / 60);
  assert.ok(p.hp < p.maxHp);
});
test("caster sigils strike where the player stood; stepping out avoids them", () => {
  const g = makeGame(1607),
    p = g.player;
  p.blades = [];
  g.hazards.push({ x: p.x, y: p.y, radius: 44, warn: 0.5, duration: 0.5, damage: 10 });
  for (let i = 0; i < 40; i++) g.tick(1 / 60);
  assert.equal(p.hp, p.maxHp - 10);
  p.invincible = 0;
  g.hazards.push({ x: p.x, y: p.y, radius: 44, warn: 1.2, duration: 1.2, damage: 10 });
  walk(g, 1, 0, 1.3);
  assert.equal(p.hp, p.maxHp - 10);
  assert.equal(g.hazards.length, 0);
});
test("summoner raises minions that dissolve when it falls", () => {
  const g = makeGame(1608),
    p = g.player;
  p.blades = [];
  const s = g.spawn("summoner", p.x + 260, p.y);
  s.attack = 0;
  for (let i = 0; i < 90; i++) g.tick(1 / 60);
  const minions = g.enemies.filter((e) => e.owner === s.id);
  assert.equal(minions.length, BEHAVIOR.summoner.count);
  const kills = g.kills;
  s.hp = 0;
  g.tick(0.02);
  assert.equal(g.enemies.filter((e) => e.owner === s.id).length, 0);
  assert.equal(g.kills, kills + 1);
});
test("boss enters phase two at half health and enrages if left alive", () => {
  const g = makeGame(1609),
    p = g.player;
  p.blades = [];
  p.hp = p.maxHp = 1e6;
  const boss = g.spawn("boss", p.x + 300, p.y);
  const speed = boss.speed;
  boss.hp = boss.maxHp * 0.49;
  g.tick(0.02);
  assert.equal(boss.bossPhase, 2);
  assert.ok(boss.speed > speed);
  assert.ok(g.events.some((x) => x.type === "bossPhase"));
  assert.equal(boss.enraged, undefined);
  boss.age = BEHAVIOR.boss.enrageAfter;
  g.tick(0.02);
  assert.equal(boss.enraged, true);
  // Enraged bosses telegraph lunges.
  let lunged = false;
  for (let i = 0; i < 400 && !lunged; i++) {
    g.tick(0.02);
    lunged = boss.lungeWarn > 0;
  }
  assert.ok(lunged);
});
test("boss slam is telegraphed and only hurts inside its radius", () => {
  const g = makeGame(1610),
    p = g.player;
  p.blades = [];
  const boss = dummy(g, "boss", p.x + 100, p.y);
  boss.attack = 0;
  g.tick(0.02);
  assert.ok(boss.warn > 0 && boss.slamRadius > 0);
  for (let i = 0; i < 80; i++) g.tick(0.02);
  assert.ok(p.hp < p.maxHp);
  const h = makeGame(1610);
  h.player.blades = [];
  const far = dummy(h, "boss", h.player.x + 300, h.player.y);
  far.attack = 0;
  for (let i = 0; i < 80; i++) h.tick(0.02);
  assert.equal(h.player.hp, h.player.maxHp);
});

// ------------------------------------------------------------ waves and events
test("the wave director announces waves by time", () => {
  const g = new Game(1701);
  g.tick(0.02);
  assert.equal(g.waveName, "初入竹林");
  g.time = 60;
  const before = g.enemies.length;
  g.tick(0.02);
  assert.equal(g.waveName, "四面埋伏");
  assert.ok(g.events.some((x) => x.type === "wave" && x.name === "四面埋伏"));
  assert.ok(g.enemies.length >= before + 8, "an encircling ring appears");
  const names = new Set();
  for (const t of [130, 200, 270, 330, 390]) {
    g.time = t;
    g.tick(0.02);
    names.add(g.waveName);
  }
  assert.ok(names.size >= 5);
});
test("events stay bounded when nobody drains them", () => {
  const g = makeGame(1702);
  for (let i = 0; i < 1000; i++) g.emit({ type: "levelUp", level: i });
  assert.ok(g.events.length <= 160);
});
