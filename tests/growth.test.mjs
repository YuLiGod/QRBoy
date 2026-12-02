import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Game,
  OPTIONS,
  ULTIMATES,
  BLADE_TOUGHNESS,
} from "../dist/assets/scripts/core.js";
import { HudDesign } from "../dist/assets/scripts/hud-design.js";
function game() {
  const g = new Game(1601);
  g.enemies = [];
  g.spawnClock = g.eliteClock = g.nextBossAt = 999;
  g.bladeDropClock = 999;
  return g;
}
function pick(g, id) {
  g.phase = "upgrade";
  g.choices = [{ id }];
  return g.choose(id);
}
test("all ten upgrades cap at three; damage is additive; maxed pools still offer choices", () => {
  const g = game();
  for (const c of OPTIONS) {
    for (let i = 0; i < 3; i++) assert.equal(pick(g, c.id), true);
    assert.equal(pick(g, c.id), false);
  }
  assert.equal(g.player.damage, 12 * 1.36);
  assert.equal(g.critChance, 0.29);
  assert.equal(g.leechRate, 0.06);
  assert.ok(g.player.blades.every((b) => b.maxHp <= 3));
  g.level = 10;
  g.offer();
  assert.equal(g.choices.length, 3);
  assert.ok(g.choices.every((c) => !OPTIONS.some((o) => o.id === c.id)));
});
test("first three cards are simple; rerolls consume only two uses and no XP or levels", () => {
  const g = game();
  g.offer();
  assert.ok(
    g.choices.every((c) =>
      ["blade", "damage", "health", "speed", "spin"].includes(c.id),
    ),
  );
  const xp = g.xp;
  assert.equal(g.reroll(), true);
  assert.equal(g.reroll(), true);
  assert.equal(g.reroll(), false);
  assert.equal(g.level, 1);
  assert.equal(g.xp, xp);
});
test("lifesteal ignores overkill and invulnerable hits and shares one rolling heal cap", () => {
  const g = game();
  g.ranks.leech = 3;
  g.player.hp = 50;
  const e = g.spawn("grunt");
  e.hp = 5;
  g.hitEnemy(e, 1000);
  assert.ok(Math.abs(g.player.hp - 50.3) < 1e-8);
  g.hitEnemy(e, 1000);
  assert.ok(Math.abs(g.player.hp - 50.3) < 1e-8);
  for (let i = 0; i < 40; i++) {
    const e = g.spawn("grunt");
    e.hp = 1000;
    g.hitEnemy(e, 1000);
  }
  assert.ok(Math.abs(g.player.hp - 53) < 1e-8);
  g.time = 1.01;
  const next = g.spawn("grunt");
  next.hp = 1000;
  g.hitEnemy(next, 1000);
  assert.ok(Math.abs(g.player.hp - 56) < 1e-8);
  g.player.hp = g.player.maxHp;
  g.time = 3;
  g.hitEnemy(g.spawn("grunt"), 1000);
  g.player.hp = 50;
  g.hitEnemy(g.spawn("grunt"), 1000);
  assert.ok(g.player.hp <= 53);
});
test("clashes do not heal and guard neither repairs nor raises blade durability", () => {
  const g = game();
  g.ranks.leech = 3;
  g.player.hp = 50;
  const e = g.spawn("elite");
  g.clash(g.player, g.player.blades[0], e, e.blades[0]);
  assert.equal(g.player.hp, 50);
  for (let tier = 0; tier < 5; tier++) {
    g.capacity = 40;
    g.collectBlade({ id: 9, x: 0, y: 0, tier, life: 90 });
    assert.equal(g.player.blades.at(-1).maxHp, BLADE_TOUGHNESS[tier]);
  }
});
test("one ultimate only, with conditional unlocks and tradeoffs", () => {
  for (const c of ULTIMATES) {
    const g = game();
    g.level = 6;
    g.ranks = { blade: 2, spin: 2, pierce: 2, crit: 2, leech: 2, health: 2 };
    assert.ok(g.eligibleUltimates().some((u) => u.id === c.id));
    const capacity = g.capacity;
    assert.equal(pick(g, c.id), true);
    assert.equal(g.eligibleUltimates().length, 0);
    assert.equal(pick(g, ULTIMATES.find((u) => u.id !== c.id).id), false);
    if (c.id === "myriad") {
      assert.equal(g.capacity, capacity + 8);
      assert.ok(
        Math.abs(g.bladeDamage(g.player.blades[0]) - 12 * 0.85) < 0.0001,
      );
    } else {
      g.player.invincible = 0;
      g.damage(g.player, 10);
      assert.equal(g.player.hp, 89);
    }
  }
  const g = game();
  g.ranks = { leech: 3, health: 1 };
  g.level = 6;
  pick(g, "blood");
  g.player.hp = 40;
  assert.equal(g.leechCap, 4);
  assert.equal(g.bladeDamage(g.player.blades[0]), 15);
  g.player.hp = 60;
  assert.equal(g.leechCap, 3);
  assert.equal(g.bladeDamage(g.player.blades[0]), 12);
});
test("HUD shows elite numeric HP, player state and capped upgrade seals", () => {
  const g = game();
  g.time = 70;
  const e = g.spawn("elite", g.player.x + 80, g.player.y);
  e.hp = 37;
  g.ranks.leech = 2;
  const hud = new HudDesign().draw(g, 0.02);
  assert.ok(hud.texts.some((t) => t.text === `37 / ${Math.ceil(e.maxHp)}`));
  assert.ok(hud.texts.some((t) => t.text.includes("吸血 4%")));
  assert.ok(hud.texts.some((t) => t.text.includes("气血")));
  assert.ok(OPTIONS.every((c) => hud.texts.some((t) => t.text === c.name)));
  for (const s of hud.shapes)
    if (s.kind === "box") {
      assert.ok(s.w >= 0);
      assert.ok(s.h >= 0);
    }
});
test("ranged and charging elites telegraph, then attack; projectiles stop during upgrade", () => {
  for (const style of ["ranged", "dash"]) {
    const g = game(),
      e = g.spawn("elite", g.player.x + 160, g.player.y);
    e.eliteStyle = style;
    e.attack = 0;
    e.speed = 0;
    e.blades = [];
    g.tick(0.02);
    assert.ok(e.warn > 0);
    const x = e.x;
    for (let i = 0; i < 65; i++) g.tick(0.02);
    if (style === "ranged") assert.ok(g.projectiles.length > 0);
    else assert.ok(e.x < x);
    g.offer();
    const time = g.time,
      shots = JSON.stringify(g.projectiles);
    g.tick(0.1);
    assert.equal(g.time, time);
    assert.equal(JSON.stringify(g.projectiles), shots);
  }
});

test("pierce breaks enemy blades, breaker buff expires, and guard caps without restoration", () => {
  const g = game();
  g.ranks.pierce = 3;
  g.ranks.guard = 3;
  g.ultimate = "breaker";
  g.random = () => 0;
  const e = g.spawn("elite");
  e.blades[0].hp = 2;
  const blade = g.player.blades[0],
    hp = blade.hp;
  g.clash(g.player, blade, e, e.blades[0]);
  assert.equal(blade.hp, hp);
  assert.equal(g.furyUntil, g.time + 3);
  assert.equal(g.bladeDamage(blade), 15);
  g.time = 3.01;
  assert.equal(g.bladeDamage(blade), 12);
});

test("opening pressure is reduced and advanced elites are delayed", () => {
  const g = new Game(1701);
  assert.equal(g.enemies.length, 5);
  assert.equal(g.eliteClock, 20);
  assert.equal(g.nextBossAt, 75);
  const ordinary = g.spawn("grunt");
  assert.equal(ordinary.damage, 7);
  for (let i = 0; i < 20; i++) {
    const e = g.spawn("elite");
    assert.equal(e.eliteStyle, "blade");
    assert.equal(e.damage, 10);
    assert.ok(e.maxHp <= 100);
  }
  assert.equal(g.spawn("boss").maxHp, 540);
});
test("foot health bars have thick fill and an exact readable player HP label", () => {
  const g = game();
  g.player.hp = 50;
  const hud = new HudDesign().draw(g, 0.02);
  assert.ok(hud.texts.some((t) => t.text === "50 / 100" && t.size >= 10));
  assert.ok(
    hud.shapes.some(
      (s) =>
        s.kind === "box" && s.fill === "#36a998" && s.h === 12 && s.w === 31,
    ),
  );
});

test("road blades home in from pickup radius and keep chasing after player moves away", () => {
  const g = game();
  const d = { id: 999, x: g.player.x + 110, y: g.player.y, tier: 3, life: 90 };
  g.bladeDrops = [d];
  const before = g.player.blades.length;
  g.tick(0.02);
  assert.equal(d.absorb, true);
  assert.ok(d.x < g.player.x + 110);
  g.player.x -= 160;
  g.phase = "paused";
  const x = d.x;
  g.tick(0.1);
  assert.equal(d.x, x);
  g.phase = "playing";
  for (let i = 0; i < 60; i++) g.tick(0.02);
  assert.equal(g.bladeDrops.length, 0);
  assert.equal(g.player.blades.length, before + 1);
  assert.equal(g.player.blades.at(-1).tier, 3);
  const far = {
    id: 1000,
    x: g.player.x + 250,
    y: g.player.y,
    tier: 4,
    life: 90,
  };
  g.bladeDrops = [far];
  g.tick(0.02);
  assert.equal(far.absorb, undefined);
  assert.equal(far.x, g.player.x + 250);
});

test("milestone levels use silver, purple and gold offers without spending a second choice", () => {
  const g = game();
  for (const [level, tier] of [
    [2, "silver"],
    [4, "silver"],
    [5, "purple"],
    [10, "gold"],
    [15, "purple"],
    [20, "gold"],
  ]) {
    g.level = level;
    g.offer();
    assert.equal(g.cardTier, tier);
    assert.equal(g.choices.length, 3);
    assert.equal(
      g.choices.some((c) => c.id.startsWith("great-")),
      tier !== "silver",
    );
    const before = g.upgradesChosen;
    assert.equal(g.choose(g.choices[0].id), true);
    assert.equal(g.upgradesChosen, before + 1);
    assert.equal(g.phase, "playing");
    assert.equal(g.choices.length, 0);
  }
});
test("gold damage is stronger than purple; bonuses affect combat and remain capped", () => {
  const purple = game(),
    gold = game();
  purple.level = 5;
  gold.level = 10;
  for (const g of [purple, gold]) {
    g.offer();
    g.choose("great-damage");
  }
  assert.ok(
    gold.bladeDamage(gold.player.blades[0]) >
      purple.bladeDamage(purple.player.blades[0]),
  );
  assert.ok(purple.bladeDamage(purple.player.blades[0]) > 12);
  for (let i = 0; i < 20; i++) {
    gold.offer();
    gold.choose("great-damage");
  }
  assert.equal(gold.milestonePower, 0.9);
  for (let i = 0; i < 20; i++) {
    gold.offer();
    gold.choose("great-crit");
  }
  assert.equal(gold.milestoneCrit, 0.2);
  for (let i = 0; i < 20; i++) {
    gold.offer();
    gold.choose("great-health");
  }
  assert.equal(gold.player.maxHp, 240);
});
test("ordinary offers exclude ultimates; fixed milestone choices do not waste rerolls", () => {
  const g = game();
  g.ranks = { damage: 3, spin: 3 };
  g.upgradesChosen = 8;
  g.level = 9;
  for (let i = 0; i < 20; i++) {
    g.offer();
    assert.ok(g.choices.every((c) => !ULTIMATES.some((u) => u.id === c.id)));
  }
  g.level = 10;
  g.offer();
  assert.ok(g.choices.some((c) => ULTIMATES.some((u) => u.id === c.id)));
  const count = g.rerolls;
  assert.equal(g.reroll(), false);
  assert.equal(g.rerolls, count);
});
