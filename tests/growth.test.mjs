import { test } from "node:test";
import assert from "node:assert/strict";
import { Game, OPTIONS, ULTIMATES, BLADE_TOUGHNESS, MAX_RANK, RULES } from "../dist/assets/scripts/core.js";
import { UPGRADE, ULT, MILESTONE, xpForLevel } from "../dist/assets/scripts/config.js";
import {
  TALENTS,
  defaultMeta,
  metaBonus,
  buyTalent,
  settleRun,
  talentCost,
  normalizeMeta,
} from "../dist/assets/scripts/meta.js";
import { HudDesign } from "../dist/assets/scripts/hud-design.js";

function game(seed = 1601, meta) {
  const g = new Game(seed, meta);
  g.enemies = [];
  g.spawnClock = g.eliteClock = g.nextBossAt = 999;
  g.bladeDropClock = 999;
  g.nextWaveAt = 1e9;
  return g;
}
function pick(g, id) {
  g.phase = "upgrade";
  g.choices = [{ id }];
  return g.choose(id);
}

test("eight upgrades cap at MAX_RANK; bonuses are additive; maxed pools still offer choices", () => {
  assert.equal(OPTIONS.length, 8);
  const g = game();
  for (const c of OPTIONS) {
    for (let i = 0; i < MAX_RANK; i++) assert.equal(pick(g, c.id), true, c.id);
    assert.equal(pick(g, c.id), false);
  }
  assert.ok(Math.abs(g.player.damage - 12 * (1 + MAX_RANK * UPGRADE.damage.perRank)) < 1e-9);
  assert.ok(Math.abs(g.player.spin - RULES.playerBaseSpin * (1 + MAX_RANK * UPGRADE.spin.perRank)) < 1e-9);
  assert.ok(Math.abs(g.player.speed - RULES.playerBaseSpeed * (1 + MAX_RANK * UPGRADE.speed.move)) < 1e-9);
  assert.ok(Math.abs(g.leechRate - MAX_RANK * UPGRADE.leech.rate) < 1e-9);
  assert.equal(g.player.maxHp, 100 + MAX_RANK * UPGRADE.health.maxHp);
  assert.equal(g.maxCapacity, RULES.maxBlades + MAX_RANK * UPGRADE.blade.maxBonus);
  assert.ok(g.player.blades.every((b) => b.maxHp <= 3));
  g.level = 11;
  g.offer();
  assert.equal(g.choices.length, 3);
  assert.ok(g.choices.every((c) => !OPTIONS.some((o) => o.id === c.id)));
});
test("cards show the real current and next numbers plus a rank line", () => {
  const g = game();
  g.level = 2;
  for (let i = 0; i < 30; i++) {
    g.offer();
    for (const c of g.choices.filter((c) => OPTIONS.some((o) => o.id === c.id))) {
      assert.ok(c.desc.includes("→") || c.id === "knife", c.id + ": " + c.desc);
      assert.ok(c.rankText, c.id);
    }
  }
  // Health card text reflects the live max HP.
  g.player.maxHp = 137;
  g.ranks = {};
  g.level = 2;
  let found;
  for (let i = 0; i < 40 && !found; i++) {
    g.offer();
    found = g.choices.find((c) => c.id === "health");
  }
  assert.ok(found.desc.includes("137 → 157"));
  assert.equal(found.rankText, "新功法");
});
test("rerolls consume only two uses and no XP or levels", () => {
  const g = game();
  g.offer();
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
  const rate = 3 * UPGRADE.leech.rate,
    cap = 100 * 3 * UPGRADE.leech.capPerSecond;
  g.player.hp = 50;
  const e = g.spawn("grunt");
  e.hp = 5;
  g.hitEnemy(e, 1000);
  assert.ok(Math.abs(g.player.hp - (50 + 5 * rate)) < 1e-8);
  g.hitEnemy(e, 1000);
  assert.ok(Math.abs(g.player.hp - (50 + 5 * rate)) < 1e-8);
  for (let i = 0; i < 40; i++) {
    const e = g.spawn("grunt");
    e.hp = 1000;
    g.hitEnemy(e, 1000);
  }
  assert.ok(Math.abs(g.player.hp - (50 + cap)) < 1e-8);
  g.time = 1.01;
  const next = g.spawn("grunt");
  next.hp = 1000;
  g.hitEnemy(next, 1000);
  assert.ok(Math.abs(g.player.hp - (50 + 2 * cap)) < 1e-8);
  g.player.hp = g.player.maxHp;
  g.time = 3;
  g.hitEnemy(g.spawn("grunt"), 1000);
  g.player.hp = 50;
  g.hitEnemy(g.spawn("grunt"), 1000);
  assert.ok(g.player.hp <= 50 + cap + 1e-8);
});
test("clashes do not heal; blade toughness follows quality", () => {
  const g = game();
  g.ranks.leech = 3;
  g.player.hp = 50;
  const e = g.spawn("elite");
  g.clash(g.player, g.player.blades[0], e, e.blades[0]);
  assert.equal(g.player.hp, 50);
  for (let tier = 0; tier < 5; tier++) {
    g.capacity = 40;
    g.collectBlade({ tier });
    assert.equal(g.player.blades.at(-1).maxHp, BLADE_TOUGHNESS[tier]);
  }
});
test("one ultimate only, unlocked by the matching upgrade paths, with tradeoffs", () => {
  for (const c of ULTIMATES) {
    const g = game();
    g.level = 6;
    g.ranks = { blade: 2, spin: 2, reach: 2, knife: 2, leech: 2, health: 2 };
    assert.ok(g.eligibleUltimates().some((u) => u.id === c.id), c.id);
    const capacity = g.capacity,
      blades = g.player.blades.length;
    assert.equal(pick(g, c.id), true);
    assert.equal(g.eligibleUltimates().length, 0);
    assert.equal(pick(g, ULTIMATES.find((u) => u.id !== c.id).id), false);
    if (c.id === "myriad") {
      assert.equal(g.capacity, capacity + ULT.myriad.capacity);
      assert.equal(g.player.blades.length, blades + ULT.myriad.blades);
      assert.ok(Math.abs(g.bladeDamage(g.player.blades[0]) - 12 * ULT.myriad.damage) < 0.0001);
    } else {
      g.player.invincible = 0;
      g.damage(g.player, 10);
      assert.equal(g.player.hp, 100 - 10 * ULT.taken);
    }
  }
  const none = game();
  none.level = 6;
  none.ranks = { damage: 1, blade: 1, reach: 1 };
  assert.equal(none.eligibleUltimates().length, 0);
  const g = game();
  g.ranks = { leech: 3, health: 1 };
  g.level = 6;
  pick(g, "blood");
  g.player.hp = 40;
  assert.ok(Math.abs(g.leechCap - 100 * ULT.blood.leechCap) < 1e-9);
  assert.equal(g.bladeDamage(g.player.blades[0]), 12 * ULT.blood.damage);
  g.player.hp = 60;
  assert.ok(Math.abs(g.leechCap - 100 * 3 * UPGRADE.leech.capPerSecond) < 1e-9);
  assert.equal(g.bladeDamage(g.player.blades[0]), 12);
});
test("HUD shows elite numeric HP, player state and upgrade seals", () => {
  const g = game();
  g.time = 70;
  const e = g.spawn("elite", g.player.x + 80, g.player.y);
  e.hp = 37;
  g.ranks.leech = 2;
  const hud = new HudDesign().draw(g, 0.02);
  assert.ok(hud.texts.some((t) => t.text === `37 / ${Math.ceil(e.maxHp)}`));
  assert.ok(hud.texts.some((t) => t.text.includes(`吸血 ${Math.round(2 * UPGRADE.leech.rate * 100)}%`)));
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
    if (style === "ranged") assert.ok(g.projectiles.length > 0 || g.events.some((x) => x.type === "block") || g.player.hp < 100);
    else assert.ok(e.x < x);
    g.offer();
    const time = g.time,
      shots = JSON.stringify(g.projectiles);
    g.tick(0.1);
    assert.equal(g.time, time);
    assert.equal(JSON.stringify(g.projectiles), shots);
  }
});
test("breaker fury follows kills and enemy blade breaks, then expires", () => {
  const g = game();
  g.ultimate = "breaker";
  const e = g.spawn("elite");
  e.blades[0].hp = 1;
  const blade = g.player.blades[0];
  g.clash(g.player, blade, e, e.blades[0]);
  assert.equal(g.furyUntil, g.time + ULT.breaker.time);
  assert.equal(g.bladeDamage(blade), 12 * ULT.breaker.damage);
  g.time = 3.01;
  assert.equal(g.bladeDamage(blade), 12);
  const victim = g.spawn("grunt", g.player.x + 300, g.player.y);
  victim.hp = 0;
  g.hitStop = 0;
  g.tick(0.02);
  assert.ok(g.furyUntil > g.time);
});
test("opening pressure is light and advanced elites are delayed", () => {
  const g = new Game(1701);
  assert.equal(g.enemies.length, 5);
  assert.equal(g.eliteClock, 40);
  assert.equal(g.nextBossAt, RULES.bossAt);
  assert.ok(RULES.bossAt >= 90 && RULES.bossAt <= 120 && RULES.bossEvery >= 90 && RULES.bossEvery <= 120);
  const ordinary = g.spawn("grunt");
  assert.equal(ordinary.damage, 7);
  for (let i = 0; i < 20; i++) {
    const e = g.spawn("elite");
    assert.equal(e.eliteStyle, "blade");
    assert.equal(e.damage, 10);
    assert.ok(e.maxHp <= 100);
  }
  assert.equal(g.spawn("boss").maxHp, 600);
});
test("foot health bars have thick fill and an exact readable player HP label", () => {
  const g = game();
  g.player.hp = 50;
  const hud = new HudDesign().draw(g, 0.02);
  assert.ok(hud.texts.some((t) => t.text === "50 / 100" && t.size >= 10));
  assert.ok(hud.shapes.some((s) => s.kind === "box" && s.fill === "#36a998" && s.h === 12 && s.w === 31));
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
  const far = { id: 1000, x: g.player.x + 250, y: g.player.y, tier: 4, life: 90 };
  g.bladeDrops = [far];
  g.tick(0.02);
  assert.equal(far.absorb, undefined);
  assert.equal(far.x, g.player.x + 250);
});
test("experience orbs home in from a wide radius that 身法 widens", () => {
  const g = game();
  const orb = { x: g.player.x + RULES.xpPickupRadius - 5, y: g.player.y, xp: 4 };
  g.drops = [orb];
  for (let i = 0; i < 30; i++) g.tick(0.02);
  assert.equal(g.xp, 4);
  const far = { x: g.player.x + RULES.xpPickupRadius + 30, y: g.player.y, xp: 4 };
  g.drops = [far];
  g.tick(0.02);
  assert.equal(far.absorb, undefined);
  pick(g, "speed");
  g.tick(0.02);
  assert.equal(far.absorb, true);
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
  assert.ok(gold.bladeDamage(gold.player.blades[0]) > purple.bladeDamage(purple.player.blades[0]));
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
  assert.equal(gold.player.maxHp, 100 + MILESTONE.healthCap);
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

// ------------------------------------------------------------ visible upgrades
test("广域 widens the ring and the knock-back; 疾旋 speeds the ring and hit rate", () => {
  const g = game();
  const radius = g.formation(g.player, 0).radius;
  pick(g, "reach");
  assert.equal(g.formation(g.player, 0).radius, radius + UPGRADE.reach.radius);
  assert.ok(g.knockback > 1);
  const spin = g.player.spin;
  pick(g, "spin");
  assert.ok(g.player.spin > spin && g.spinScale > 1);
});
test("飞刃 fires knives at the nearest enemies that hit and pierce", () => {
  const g = game();
  pick(g, "knife");
  const near = g.spawn("grunt", g.player.x + 200, g.player.y);
  near.hp = near.maxHp = 1000;
  near.speed = 0;
  for (let i = 0; i < 60; i++) g.tick(1 / 60);
  assert.ok(near.hp < 1000, "knife landed");
  // Knives are exposed for rendering and fly toward the target.
  g.knifeClock = 0;
  g.tick(1 / 60);
  assert.ok(g.knives.length >= 1);
  assert.ok(g.knives[0].vx > 0);
});
test("身法 dodges some hits outright", () => {
  const g = game();
  for (let i = 0; i < MAX_RANK; i++) pick(g, "speed");
  let dodged = 0;
  for (let i = 0; i < 400; i++) {
    g.player.invincible = 0;
    g.player.hp = 100;
    if (g.damage(g.player, 1) === 0) dodged++;
  }
  const expected = MAX_RANK * UPGRADE.speed.dodge * 400;
  assert.ok(dodged > expected * 0.6 && dodged < expected * 1.4, `${dodged}`);
});
test("first level needs about a dozen experience and later levels grow gently", () => {
  assert.ok(xpForLevel(1) >= 10 && xpForLevel(1) <= 12);
  for (let l = 1; l < 40; l++) assert.ok(xpForLevel(l + 1) > xpForLevel(l));
  assert.ok(xpForLevel(20) < 300);
});
test("level-ups add a little max HP and emit a levelUp event", () => {
  const g = game();
  g.xp = g.xpNeed;
  g.tick(0.02);
  assert.equal(g.level, 2);
  assert.equal(g.player.maxHp, 100 + RULES.levelHp);
  assert.ok(g.events.some((e) => e.type === "levelUp" && e.level === 2));
});

// ------------------------------------------------------------ meta progression
test("meta: talents have caps and rising prices; buying spends coins", () => {
  assert.ok(TALENTS.length >= 5 && TALENTS.length <= 6);
  const m = defaultMeta();
  assert.equal(buyTalent(m, "vitality"), false);
  m.coins = 10000;
  for (const t of TALENTS) {
    let last = 0;
    for (let lv = 0; lv < t.max; lv++) {
      const cost = talentCost(m, t.id);
      assert.ok(cost >= last, t.id);
      last = cost;
      assert.equal(buyTalent(m, t.id), true);
    }
    assert.equal(talentCost(m, t.id), null);
    assert.equal(buyTalent(m, t.id), false);
  }
  assert.ok(m.coins < 10000);
  assert.equal(buyTalent(m, "nope"), false);
});
test("meta: bonuses change the next run", () => {
  const m = defaultMeta();
  m.coins = 10000;
  for (const t of TALENTS) while (buyTalent(m, t.id));
  const bonus = metaBonus(m);
  assert.ok(bonus.maxHp > 0 && bonus.blades > 0 && bonus.damage > 0 && bonus.speed > 0 && bonus.xp > 0);
  assert.equal(bonus.revives, 1);
  const plain = new Game(5),
    boosted = new Game(5, bonus);
  assert.equal(boosted.player.maxHp, plain.player.maxHp + bonus.maxHp);
  assert.equal(boosted.player.blades.length, plain.player.blades.length + bonus.blades);
  assert.ok(boosted.player.speed > plain.player.speed);
  assert.ok(boosted.bladeDamage({ tier: 0 }) > plain.bladeDamage({ tier: 0 }));
  boosted.gainXp(100);
  assert.ok(boosted.xp > 100);
  boosted.xp = 0;
  // Revive once at half health, then lose for real.
  boosted.enemies = [];
  boosted.damage(boosted.player, 1e6);
  boosted.tick(0.02);
  assert.equal(boosted.phase, "playing");
  assert.equal(boosted.player.hp, boosted.player.maxHp / 2);
  assert.ok(boosted.events.some((e) => e.type === "revive"));
  boosted.player.invincible = 0;
  boosted.damage(boosted.player, 1e6);
  boosted.tick(0.02);
  assert.equal(boosted.phase, "lost");
});
test("meta: settling a run banks coins and tracks the best record", () => {
  const m = defaultMeta();
  const g = new Game(6);
  g.time = 300;
  g.kills = 240;
  g.level = 9;
  g.bossesDefeated = 2;
  assert.equal(g.coinsEarned > 0, true);
  const first = settleRun(m, g);
  assert.equal(first.coins, g.coinsEarned);
  assert.equal(m.coins, first.coins);
  assert.equal(first.newBest, true);
  assert.deepEqual(m.best, { time: 300, kills: 240, level: 9 });
  g.time = 100;
  const second = settleRun(m, g);
  assert.equal(second.newBest, false);
  assert.equal(m.best.time, 300);
  assert.equal(m.coins, first.coins + second.coins);
  // Longer runs pay more.
  const short = new Game(7),
    long = new Game(7);
  short.time = 60;
  long.time = 600;
  assert.ok(long.coinsEarned > short.coinsEarned);
});
test("meta: corrupted saves are repaired", () => {
  const m = normalizeMeta({ coins: -5, best: { time: "x" }, talents: { vitality: 99, bogus: 3 } });
  assert.equal(m.coins, 0);
  assert.equal(m.best.time, 0);
  assert.equal(m.talents.vitality, TALENTS.find((t) => t.id === "vitality").max);
  assert.equal(m.talents.bogus, undefined);
  assert.deepEqual(normalizeMeta(null), defaultMeta());
  assert.deepEqual(JSON.parse(JSON.stringify(defaultMeta())), defaultMeta());
});
