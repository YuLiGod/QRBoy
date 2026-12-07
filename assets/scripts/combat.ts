// Blade combat: clashes, blade hits (tip + sweep), knock-back, hit stop,
// lifesteal, enemy separation, projectiles and flying knives.
import { RULES, TIERS, ENEMIES, BEHAVIOR, HITSTOP, UPGRADE, ULT } from "./config.ts";
import type { Game } from "./core.ts";
import type { Blade, EnemyKind, Fighter } from "./types.ts";

type RingPoint = { b: Blade; angle: number; radius: number; x: number; y: number };

export function clash(g: Game, a: Fighter, ab: Blade, b: Fighter, bb: Blade) {
  if (ab.stun > 0 || bb.stun > 0 || !a.blades.includes(ab) || !b.blades.includes(bb)) return;
  const key = ab.id + ":" + bb.id;
  if ((g.clashPairs.get(key) ?? -100) > g.time) return;
  g.clashPairs.set(key, g.time + RULES.clashCooldown);
  // Capture blade positions before removing any: the ring redistributes afterward.
  const ap = g.positions(a).find((p) => p.b === ab)!;
  const bp = g.positions(b).find((p) => p.b === bb)!;
  let broken = false;
  g.impacts.push({
    x: (ap.x + bp.x) / 2,
    y: (ap.y + bp.y) / 2,
    life: 0.22,
    duration: 0.22,
    color: "#fff0ae",
    broken: false,
    seed: ab.id + bb.id,
  });
  for (const [f, blade] of [
    [a, ab],
    [b, bb],
  ] as [Fighter, Blade][]) {
    blade.flash = 0.1;
    blade.hp -= 1;
    blade.stun = 0.12;
    if (blade.hp > 0) continue;
    if (f.kind === "player" && f.blades.length === 1) {
      blade.hp = 1;
      blade.stun = RULES.lastBladeStun;
      continue;
    }
    f.blades = f.blades.filter((z) => z !== blade);
    broken = true;
    const pos = blade === ab ? ap : bp;
    const tier = blade.tier ?? f.tier;
    g.impacts.push({
      x: pos.x,
      y: pos.y,
      life: 0.42,
      duration: 0.42,
      color: TIERS[tier],
      broken: true,
      seed: blade.id,
    });
    g.emit({ type: "bladeBreak", x: pos.x, y: pos.y, tier, owner: f.kind === "player" ? "player" : "enemy" });
    if (f.kind !== "player") {
      g.requestHitStop(HITSTOP.bladeBreak);
      if (g.ultimate === "breaker") g.furyUntil = g.time + ULT.breaker.time;
    }
  }
  if (g.impacts.length > 32) g.impacts.splice(0, g.impacts.length - 32);
  g.sounds.push(broken ? "break" : "clash");
  if (g.sounds.length > 16) g.sounds.splice(0, g.sounds.length - 16);
}

export function applyDamage(g: Game, target: Fighter, amount: number, critical: boolean, gated: boolean) {
  if (target.hp <= 0 || (gated && target.invincible > 0)) return 0;
  if (target.kind === "player") {
    if (g.ultimate === "breaker" || g.ultimate === "blood") amount *= ULT.taken;
    if (g.dodgeChance && g.random() < g.dodgeChance) {
      // 身法 dodge: no damage, a short grace so contact does not re-roll every frame.
      target.invincible = 0.3;
      g.effect(target.x, target.y - 30, "闪", "#bfe8ff");
      return 0;
    }
  }
  const actual = Math.min(target.hp, amount);
  target.hp = Math.max(0, target.hp - amount);
  if (target.kind === "player") {
    target.invincible = RULES.playerInvincible;
    g.emit({ type: "playerHurt", amount: actual, source: g.hurtSource });
  } else {
    if (gated) target.invincible = RULES.enemyHitGap / g.spinScale;
    target.hitFlash = 0.1;
    g.emit({ type: "hit", x: target.x, y: target.y, amount: actual, crit: critical, target: target.kind });
  }
  g.effect(
    target.x,
    target.y - 20,
    (critical ? "暴击 " : "") + Math.round(amount),
    critical ? "#ffe06e" : target.kind === "player" ? "#ff8a82" : "#ffffff",
  );
  return actual;
}

/** Heal from actual damage dealt, limited by a rolling one-second cap. */
export function lifesteal(g: Game, actual: number) {
  if (!actual || g.player.hp <= 0 || !g.leechRate) return;
  g.healEvents = g.healEvents.filter((e) => e.time > g.time - 1);
  const used = g.healEvents.reduce((sum, e) => sum + e.amount, 0);
  const healed = g.heal(Math.max(0, Math.min(actual * g.leechRate, g.leechCap - used)));
  if (healed > 0) g.healEvents.push({ time: g.time, amount: healed });
}

/** Is the shield facing the direction (dx, dy) from its centre? */
export function shieldBlocks(e: Fighter, dx: number, dy: number) {
  if (e.kind !== "shield" || e.facing === undefined || (e.stagger || 0) > 0.3) return false;
  const a = Math.atan2(dy, dx);
  return Math.abs(Math.atan2(Math.sin(a - e.facing), Math.cos(a - e.facing))) < BEHAVIOR.shield.arc;
}

/**
 * Land one player attack on an enemy coming from (sx, sy): shield block,
 * damage, crit, knock-back, stagger, flash, events and hit stop.
 */
export function strike(g: Game, e: Fighter, base: number, sx: number, sy: number, gated = true) {
  const p = g.player;
  if (e.hp <= 0 || (gated && e.invincible > 0)) return 0;
  const crit = g.random() < g.critChance;
  const spec = ENEMIES[e.kind as EnemyKind];
  const blocked = shieldBlocks(e, sx - e.x, sy - e.y);
  const amount = base * (crit ? 2 : 1) * (blocked ? BEHAVIOR.shield.blockedDamage : 1);
  const actual = g.hitEnemy(e, amount, crit && !blocked, gated);
  if (!actual) return 0;
  const kd = Math.hypot(e.x - p.x, e.y - p.y) || 1;
  // Poise: no new knock-back while still staggered, so a dense ring slows a
  // crowd instead of walling it off. A lit bomber keeps coming regardless.
  const lit = e.kind === "bomber" && e.fuse !== undefined;
  const push = lit || (e.stagger || 0) > 0 ? 0 : (blocked ? BEHAVIOR.shield.blockPush : spec.push) * g.knockback;
  e.x = Math.max(20, Math.min(RULES.width - 20, e.x + ((e.x - p.x) / kd) * push));
  e.y = Math.max(20, Math.min(RULES.height - 20, e.y + ((e.y - p.y) / kd) * push));
  g.clearStone(e);
  if (push > 0) e.stagger = spec.stagger;
  if (blocked) {
    g.emit({ type: "block", x: e.x, y: e.y });
    g.sounds.push("clash");
    if (g.sounds.length > 16) g.sounds.splice(0, g.sounds.length - 16);
  } else {
    if (crit) g.requestHitStop(e.kind === "boss" ? HITSTOP.boss : HITSTOP.crit);
  }
  return actual;
}

/** Blade swung from the body: enemies inside the ring are cut when a blade passes. */
function sweeps(g: Game, a: RingPoint, e: Fighter) {
  const p = g.player,
    dx = e.x - p.x,
    dy = e.y - (p.y - 9),
    d = Math.hypot(dx, dy);
  if (d >= a.radius) return false;
  const diff = Math.abs(Math.atan2(Math.sin(a.angle - Math.atan2(dy, dx)), Math.cos(a.angle - Math.atan2(dy, dx))));
  return diff * Math.max(d, 1) < e.radius + RULES.bladeHitRadius;
}

/** Player blade ring against one enemy: clashes with its blades, then cuts. */
export function bladeContact(g: Game, e: Fighter, ring: RingPoint[]) {
  const p = g.player;
  const reach = p.orbit + (e.blades.length ? e.orbit : e.radius) + 2 * RULES.bladeHitRadius + 6;
  if (Math.abs(e.x - p.x) > reach || Math.abs(e.y - p.y - 9) > reach) return;
  if (e.blades.length) {
    const ep = g.positions(e);
    for (const a of ring)
      for (const b of ep)
        if (Math.hypot(a.x - b.x, a.y - b.y) < RULES.bladeHitRadius * 2) clash(g, p, a.b, e, b.b);
    for (const b of ep)
      if (b.b.hp > 0 && b.b.stun <= 0 && e.blades.includes(b.b) && Math.hypot(b.x - p.x, b.y - p.y) < p.radius + 12)
        g.hurt(e.damage * RULES.enemyBladeDamage, e.kind + "-blade");
  }
  if (e.invincible > 0) return;
  for (const a of ring) {
    if (a.b.hp <= 0 || a.b.stun > 0) continue;
    const tip = Math.hypot(a.x - e.x, a.y - e.y) < e.radius + RULES.bladeHitRadius;
    if (!tip && !sweeps(g, a, e)) continue;
    // Blades are wielded from the body: a shield must face away from the player to be cut.
    strike(g, e, g.bladeDamage(a.b), p.x, p.y);
    return;
  }
}

/** Bodies push each other apart so crowds spread around the ring. */
export function separateEnemies(g: Game) {
  const list = g.enemies;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      const dx = b.x - a.x,
        dy = b.y - a.y,
        min = a.radius + b.radius;
      if (Math.abs(dx) >= min || Math.abs(dy) >= min) continue;
      const d = Math.hypot(dx, dy) || 0.01;
      if (d >= min) continue;
      // Heavier (larger) bodies move less; the boss barely moves.
      const wa = a.kind === "boss" ? 0.1 : b.radius,
        wb = b.kind === "boss" ? 0.1 : a.radius,
        push = (min - d) / (wa + wb);
      a.x -= (dx / d) * push * wa;
      a.y -= (dy / d) * push * wa;
      b.x += (dx / d) * push * wb;
      b.y += (dy / d) * push * wb;
    }
  }
}

/** Enemy shots: player blades destroy them; otherwise they hurt the player. */
export function updateProjectiles(g: Game, dt: number, ring: RingPoint[]) {
  const p = g.player;
  for (const shot of g.projectiles) {
    shot.life -= dt;
    shot.x += shot.vx * dt;
    shot.y += shot.vy * dt;
    if (Math.abs(shot.x - p.x) < p.orbit + 60 && Math.abs(shot.y - p.y) < p.orbit + 60)
      for (const a of ring)
        if (a.b.hp > 0 && a.b.stun <= 0 && Math.hypot(a.x - shot.x, a.y - shot.y) < shot.radius + RULES.bladeHitRadius) {
          shot.life = 0;
          a.b.flash = 0.1;
          g.impacts.push({ x: shot.x, y: shot.y, life: 0.22, duration: 0.22, color: "#ffcf9a", broken: false, seed: a.b.id });
          if (g.impacts.length > 32) g.impacts.splice(0, g.impacts.length - 32);
          g.emit({ type: "block", x: shot.x, y: shot.y });
          break;
        }
    if (shot.life > 0 && Math.hypot(shot.x - p.x, shot.y - p.y) < p.radius + shot.radius) {
      g.hurt(shot.damage, shot.kind);
      shot.life = 0;
    }
  }
  g.projectiles = g.projectiles.filter((s) => s.life > 0 && s.x > -50 && s.y > -50 && s.x < RULES.width + 50 && s.y < RULES.height + 50);
  if (g.projectiles.length > 48) g.projectiles.splice(0, g.projectiles.length - 48);
}

/** 飞刃: one volley aimed at the nearest distinct enemies. */
export function fireKnives(g: Game) {
  const p = g.player,
    rank = g.rank("knife"),
    spec = UPGRADE.knife;
  const targets = g.enemies
    .filter((e) => e.hp > 0 && Math.hypot(e.x - p.x, e.y - p.y) < spec.range)
    .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
  if (!targets.length) return;
  const count = spec.count[rank - 1];
  for (let i = 0; i < count; i++) {
    const t = targets[i % targets.length];
    const dx = t.x - p.x,
      dy = t.y - p.y;
    // Repeat targets get a small fan so the volley stays readable.
    const spread = i >= targets.length ? (i % 2 ? 1 : -1) * 0.18 * Math.ceil(i / targets.length) : 0;
    const a = Math.atan2(dy, dx) + spread;
    g.knives.push({
      id: g.nextId(),
      x: p.x,
      y: p.y - 9,
      vx: Math.cos(a) * spec.speed,
      vy: Math.sin(a) * spec.speed,
      life: spec.range / spec.speed + 0.1,
      damage: g.bladeDamage({ tier: 0 }) * spec.damage,
      pierce: spec.pierce[rank - 1],
      hits: [],
    });
  }
  if (g.knives.length > 40) g.knives.splice(0, g.knives.length - 40);
}

export function updateKnives(g: Game, dt: number) {
  for (const k of g.knives) {
    k.life -= dt;
    k.x += k.vx * dt;
    k.y += k.vy * dt;
    for (const e of g.enemies) {
      if (k.pierce <= 0) break;
      if (e.hp <= 0 || k.hits.includes(e.id)) continue;
      if (Math.abs(e.x - k.x) > e.radius + 8 || Math.abs(e.y - k.y) > e.radius + 8) continue;
      if (Math.hypot(e.x - k.x, e.y - k.y) >= e.radius + 8) continue;
      k.hits.push(e.id);
      k.pierce--;
      // A knife comes from its flight direction.
      strike(g, e, k.damage, e.x - k.vx, e.y - k.vy, false);
    }
    if (k.pierce <= 0) k.life = 0;
  }
  g.knives = g.knives.filter((k) => k.life > 0);
}

/** Explosion: hurts the player and every enemy in range (bombers chain). */
export function explode(g: Game, x: number, y: number, radius: number, playerDamage: number, enemyDamage: number) {
  const p = g.player;
  if (Math.hypot(p.x - x, p.y - y) < radius + p.radius) g.hurt(playerDamage, "explode");
  for (const e of g.enemies) {
    if (e.hp <= 0) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d >= radius + e.radius) continue;
    g.damage(e, enemyDamage, false, false);
    const k = d || 1;
    e.x += ((e.x - x) / k) * 18;
    e.y += ((e.y - y) / k) * 18;
    e.stagger = Math.max(e.stagger || 0, 0.3);
  }
  g.impacts.push({ x, y, life: 0.42, duration: 0.42, color: "#ff9a5c", broken: true, seed: Math.floor(x * 7 + y) });
  if (g.impacts.length > 32) g.impacts.splice(0, g.impacts.length - 32);
  g.emit({ type: "explode", x, y, radius });
  g.sounds.push("break");
  if (g.sounds.length > 16) g.sounds.splice(0, g.sounds.length - 16);
}

export function updateHazards(g: Game, dt: number) {
  const p = g.player;
  for (const h of g.hazards) {
    h.warn -= dt;
    if (h.warn > 0) continue;
    if (Math.hypot(p.x - h.x, p.y - h.y) < h.radius + p.radius * 0.5) g.hurt(h.damage, "sigil");
    g.emit({ type: "explode", x: h.x, y: h.y, radius: h.radius });
  }
  g.hazards = g.hazards.filter((h) => h.warn > 0);
  if (g.hazards.length > 24) g.hazards.splice(0, g.hazards.length - 24);
}
