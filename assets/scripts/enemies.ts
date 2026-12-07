// Enemy creation, per-kind behaviour and death consequences.
import { RULES, ENEMIES, BEHAVIOR, HITSTOP, ULT, hpScale, damageScale, speedScale } from "./config.ts";
import { bladeContact, explode } from "./combat.ts";
import type { Game } from "./core.ts";
import type { Blade, EnemyKind, Fighter } from "./types.ts";

type RingPoint = { b: Blade; angle: number; radius: number; x: number; y: number };

/** Deaths that grant nothing: self-detonated bombers, minions of a fallen summoner. */
const silent = new WeakSet<Fighter>();

export function createEnemy(g: Game, kind: EnemyKind, x: number, y: number): Fighter {
  const spec = ENEMIES[kind],
    t = g.time,
    p = g.player;
  const e = g.fighter(kind, x, y);
  e.radius = spec.radius;
  e.speed = spec.speed * (kind === "boss" ? 1 : speedScale(t));
  e.damage = spec.damage * damageScale(t);
  e.xp = spec.xp;
  e.orbit = 43;
  e.age = 0;
  e.hp = e.maxHp =
    kind === "boss"
      ? spec.hp * (1 + 0.45 * g.bossesDefeated) * (1 + t / 400)
      : spec.hp * hpScale(t);
  if (kind === "elite") {
    e.tier = Math.min(g.unlockedDropTier, 1 + Math.floor(t / 180), 3);
    e.orbit = 65;
    e.spin = 1.7;
    e.eliteStyle = t < 90 ? "blade" : (["blade", "dash", "ranged"] as const)[Math.floor(g.random() * 3)];
    const count = e.eliteStyle === "blade" ? 5 : 3;
    e.blades = Array.from({ length: count }, () => g.blade(2, e.tier));
    if (e.eliteStyle === "blade") e.hp = e.maxHp *= 0.85;
    e.attack = 2;
  } else if (kind === "boss") {
    e.tier = Math.min(g.unlockedDropTier, 2 + g.bossesDefeated);
    e.orbit = 90;
    e.spin = 1.5;
    e.blades = Array.from({ length: 8 }, () => g.blade(2, e.tier));
    e.bossPhase = 1;
    e.attack = 4;
  } else if (kind === "shield") {
    e.facing = Math.atan2(p.y - y, p.x - x);
  } else if (kind === "caster" || kind === "summoner") {
    e.attack = 1.5 + g.random() * 1.5;
  }
  e.bladeReward = e.blades.map((b) => b.tier);
  return e;
}

function shoot(g: Game, x: number, y: number, ax: number, ay: number, speed: number, damage: number, kind: "dart" | "orb") {
  g.projectiles.push({ x, y, vx: ax * speed, vy: ay * speed, damage, life: 4, radius: kind === "orb" ? BEHAVIOR.caster.radius : 6, kind });
}

/** Walk toward (dir 1) or away from (dir -1) the player, steering around stones. */
function walk(g: Game, e: Fighter, dx: number, dy: number, d: number, step: number, dir: 1 | -1) {
  let vx = (dx / d) * dir,
    vy = (dy / d) * dir;
  for (const r of g.obstacles) {
    const rx = r.x - e.x,
      ry = r.y - e.y,
      near = Math.hypot(rx, ry);
    if (near < r.radius + e.radius + 65 && rx * vx + ry * vy > 0) {
      const sign = rx * vy - ry * vx >= 0 ? 1 : -1;
      vx = (-ry / near) * sign;
      vy = (rx / near) * sign;
      break;
    }
  }
  e.x = Math.max(e.radius, Math.min(RULES.width - e.radius, e.x + vx * step));
  e.y = Math.max(e.radius, Math.min(RULES.height - e.radius, e.y + vy * step));
  g.clearStone(e);
}

export function updateEnemy(g: Game, e: Fighter, dt: number, ring: RingPoint[]) {
  const p = g.player;
  e.age = (e.age || 0) + dt;
  e.stagger = Math.max(0, (e.stagger || 0) - dt);
  e.hitFlash = Math.max(0, (e.hitFlash || 0) - dt);
  if (e.hp <= 0) return;
  const dx = p.x - e.x,
    dy = p.y - e.y,
    d = Math.hypot(dx, dy) || 1;
  const contact = e.radius + p.radius;
  const free = !e.stagger && d < 650;

  switch (e.kind) {
    case "bomber": {
      const b = BEHAVIOR.bomber;
      if (e.fuse === undefined && d < b.igniteAt) e.fuse = b.fuse;
      if (e.fuse !== undefined) {
        e.fuse -= dt;
        if (e.fuse <= 0) {
          e.fuse = 0;
          silent.add(e);
          e.hp = 0;
          explode(g, e.x, e.y, b.radius, b.playerDamage * damageScale(g.time), b.enemyDamage);
          return;
        }
      }
      if (free && d > contact + 0.05)
        walk(g, e, dx, dy, d, Math.min(e.speed * dt * (e.fuse !== undefined ? b.fuseSpeed : 1), d - contact - 0.05), 1);
      break;
    }
    case "shield": {
      const s = BEHAVIOR.shield,
        want = Math.atan2(dy, dx),
        facing = e.facing ?? want;
      const diff = Math.atan2(Math.sin(want - facing), Math.cos(want - facing));
      const turn = s.turnRate * dt * (e.stagger ? 0.3 : 1);
      e.facing = facing + Math.max(-turn, Math.min(turn, diff));
      if (free && d > contact + 0.05) walk(g, e, dx, dy, d, Math.min(e.speed * dt, d - contact - 0.05), 1);
      break;
    }
    case "caster": {
      const c = BEHAVIOR.caster;
      if (free && e.warn <= 0) {
        if (d > c.keepMax) walk(g, e, dx, dy, d, Math.min(e.speed * dt, d - c.keepMax), 1);
        else if (d < c.keepMin) walk(g, e, dx, dy, d, e.speed * dt, -1);
      }
      e.attack -= dt;
      if (e.warn > 0) {
        e.warn -= dt;
        if (e.warn <= 0) shoot(g, e.x, e.y - 6, e.aimX || 0, e.aimY || 0, c.speed, c.damage * damageScale(g.time), "orb");
      } else if (e.attack <= 0 && d < 430) {
        e.attack = c.cooldown;
        if (g.random() < c.sigilChance)
          g.hazards.push({ x: p.x, y: p.y, radius: c.sigilRadius, warn: c.sigilWarn, duration: c.sigilWarn, damage: c.sigilDamage * damageScale(g.time) });
        else {
          e.warn = c.warn;
          e.aimX = dx / d;
          e.aimY = dy / d;
        }
      }
      break;
    }
    case "summoner": {
      const s = BEHAVIOR.summoner;
      if (free && e.warn <= 0) {
        if (d > s.keep + 40) walk(g, e, dx, dy, d, Math.min(e.speed * dt, d - s.keep - 40), 1);
        else if (d < s.keep - 90) walk(g, e, dx, dy, d, e.speed * dt, -1);
      }
      e.attack -= dt;
      if (e.warn > 0) {
        e.warn -= dt;
        if (e.warn <= 0) summon(g, e);
      } else if (e.attack <= 0 && d < 520) {
        e.warn = s.warn;
        e.attack = s.cooldown;
      }
      break;
    }
    case "boss":
      updateBoss(g, e, dt, dx, dy, d, free);
      break;
    case "elite":
      updateElite(g, e, dt, dx, dy, d, free);
      break;
    default:
      if (free && d > contact + 0.05) walk(g, e, dx, dy, d, Math.min(e.speed * dt, d - contact - 0.05), 1);
  }
  if (e.damage > 0 && Math.hypot(p.x - e.x, p.y - e.y) <= contact + 0.1) g.hurt(e.damage, e.kind);
  bladeContact(g, e, ring);
}

function updateElite(g: Game, e: Fighter, dt: number, dx: number, dy: number, d: number, free: boolean) {
  const p = g.player,
    s = BEHAVIOR.elite;
  const stopAt = e.eliteStyle === "ranged" ? 180 : e.radius + p.radius + 5;
  if (free && e.warn <= 0 && !(e.dashTime! > 0) && d > stopAt) walk(g, e, dx, dy, d, Math.min(e.speed * dt, d - stopAt), 1);
  if (e.eliteStyle === "blade") return;
  e.attack -= dt;
  if (e.warn > 0) {
    e.warn -= dt;
    if (e.warn <= 0) {
      if (e.eliteStyle === "dash") e.dashTime = s.dashTime;
      else shoot(g, e.x, e.y, e.aimX || 0, e.aimY || 0, s.shotSpeed, e.damage, "dart");
    }
  } else if (e.attack <= 0 && d < 500) {
    e.warn = e.eliteStyle === "dash" ? s.dashWarn : s.shotWarn;
    e.attack = e.eliteStyle === "dash" ? s.dashCooldown : s.shotCooldown;
    e.aimX = dx / d;
    e.aimY = dy / d;
  }
  if ((e.dashTime || 0) > 0) {
    const step = Math.min(dt, e.dashTime!) * s.dashSpeed;
    e.dashTime = Math.max(0, e.dashTime! - dt);
    e.x = Math.max(30, Math.min(RULES.width - 30, e.x + (e.aimX || 0) * step));
    e.y = Math.max(30, Math.min(RULES.height - 30, e.y + (e.aimY || 0) * step));
    g.clearStone(e);
    if (Math.hypot(p.x - e.x, p.y - e.y) < p.radius + e.radius + 5) g.hurt(e.damage, e.kind + "-dash");
  }
}

function updateBoss(g: Game, e: Fighter, dt: number, dx: number, dy: number, d: number, free: boolean) {
  const p = g.player,
    s = BEHAVIOR.boss;
  if (e.bossPhase !== 2 && e.hp <= e.maxHp / 2) {
    e.bossPhase = 2;
    e.speed *= s.phase2Speed;
    e.attack = Math.min(e.attack, 1.2);
    g.emit({ type: "bossPhase" });
    g.effect(e.x, e.y - 60, "统领怒 · 二阶段", "#ff9f87");
  }
  if (!e.enraged && (e.age || 0) >= s.enrageAfter) {
    e.enraged = true;
    e.speed *= s.enrageSpeed;
    e.damage *= s.enrageDamage;
    g.effect(e.x, e.y - 60, "统领狂暴", "#ff6f61");
  }
  // Enraged: telegraphed lunges so a pure kiter cannot stay out of reach.
  if (e.enraged && e.warn <= 0) {
    if ((e.lungeWarn || 0) > 0) {
      e.lungeWarn! -= dt;
      if (e.lungeWarn! <= 0) e.dashTime = s.lungeTime;
    } else if (!((e.dashTime || 0) > 0)) {
      e.lungeClock = (e.lungeClock ?? s.lungeEvery) - dt;
      if (e.lungeClock <= 0 && d < 520) {
        e.lungeClock = s.lungeEvery;
        e.lungeWarn = s.lungeWarn;
        e.aimX = dx / d;
        e.aimY = dy / d;
      }
    }
  }
  if ((e.dashTime || 0) > 0) {
    const step = Math.min(dt, e.dashTime!) * s.lungeSpeed;
    e.dashTime = Math.max(0, e.dashTime! - dt);
    e.x = Math.max(30, Math.min(RULES.width - 30, e.x + (e.aimX || 0) * step));
    e.y = Math.max(30, Math.min(RULES.height - 30, e.y + (e.aimY || 0) * step));
    g.clearStone(e);
    if (Math.hypot(p.x - e.x, p.y - e.y) < p.radius + e.radius + 5) g.hurt(e.damage, e.kind + "-dash");
  }
  const busy = e.warn > 0 || (e.lungeWarn || 0) > 0 || (e.dashTime || 0) > 0;
  const stopAt = e.radius + p.radius + 5;
  if (free && !busy && d > stopAt) walk(g, e, dx, dy, d, Math.min(e.speed * dt, d - stopAt), 1);
  e.attack -= dt;
  if (e.warn > 0) {
    e.warn -= dt;
    if (e.warn > 0) return;
    const power = damageScale(g.time) * (e.enraged ? s.enrageDamage : 1);
    if (e.slamRadius) {
      if (d < e.slamRadius + p.radius * 0.5) g.hurt(s.slamDamage * power, "boss-slam");
      g.emit({ type: "explode", x: e.x, y: e.y, radius: e.slamRadius });
    } else
      for (let i = 0; i < s.volley; i++) {
        const a = Math.atan2(dy, dx) + (i * Math.PI * 2) / s.volley;
        shoot(g, e.x, e.y, Math.cos(a), Math.sin(a), s.volleySpeed, s.volleyDamage * power, "orb");
      }
  } else if (e.attack <= 0) {
    const volley = (e.bossPhase === 2 || e.enraged) && e.slamRadius !== 0 && d > 90;
    e.slamRadius = volley ? 0 : s.slamRadius;
    e.warn = volley ? 0.9 : s.slamWarn;
    e.attack = (e.bossPhase === 2 ? s.phase2Cooldown : s.slamCooldown) * (e.enraged ? s.enrageCooldown : 1);
  }
}

function summon(g: Game, e: Fighter) {
  const s = BEHAVIOR.summoner;
  const alive = g.enemies.filter((m) => m.owner === e.id && m.hp > 0).length;
  for (let i = 0; i < Math.min(s.count, s.maxMinions - alive) && g.enemies.length < RULES.hardCap; i++) {
    const a = (i * Math.PI * 2) / s.count + g.random();
    const m = g.spawn(
      "runner",
      Math.max(30, Math.min(RULES.width - 30, e.x + Math.cos(a) * 30)),
      Math.max(30, Math.min(RULES.height - 30, e.y + Math.sin(a) * 30)),
    );
    m.owner = e.id;
    m.hp = m.maxHp *= s.minionHp;
    m.xp = 1;
    m.stagger = 0.4;
  }
  g.effect(e.x, e.y - 40, "招魂", "#c9a8ff");
}

/** Remove dead enemies and apply their death effects (loot, splits, explosions). */
export function resolveDeaths(g: Game) {
  for (let pass = 0; pass < 5; pass++) {
    if (!g.enemies.some((e) => e.hp <= 0)) return;
    const dead = g.enemies.filter((e) => e.hp <= 0);
    g.enemies = g.enemies.filter((e) => e.hp > 0);
    for (const e of dead) onDeath(g, e);
  }
}

function onDeath(g: Game, e: Fighter) {
  const p = g.player;
  if (silent.has(e)) return;
  g.kills++;
  g.emit({ type: "kill", x: e.x, y: e.y, kind: e.kind });
  if (g.ultimate === "breaker") g.furyUntil = g.time + ULT.breaker.time;
  if (e.xp) g.drops.push({ x: e.x, y: e.y, xp: e.xp });
  switch (e.kind) {
    case "bomber": {
      // Popped early by a blade: a smaller blast that still hurts nearby monsters.
      const b = BEHAVIOR.bomber;
      explode(g, e.x, e.y, b.radius * 0.75, b.playerDamage * 0.5 * damageScale(g.time), b.enemyDamage);
      break;
    }
    case "splitter":
      for (let i = 0; i < BEHAVIOR.splitter.pieces && g.enemies.length < RULES.hardCap; i++) {
        const a = e.angle + (i * Math.PI * 2) / BEHAVIOR.splitter.pieces;
        const s = g.spawn(
          "splitling",
          Math.max(20, Math.min(RULES.width - 20, e.x + Math.cos(a) * 20)),
          Math.max(20, Math.min(RULES.height - 20, e.y + Math.sin(a) * 20)),
        );
        s.stagger = 0.35;
      }
      break;
    case "summoner":
      for (const m of g.enemies)
        if (m.owner === e.id && m.hp > 0) {
          m.hp = 0;
          silent.add(m);
          g.impacts.push({ x: m.x, y: m.y, life: 0.3, duration: 0.3, color: "#c9a8ff", broken: true, seed: m.id });
        }
      break;
  }
  if (e.kind === "elite" || e.kind === "boss") {
    g.requestHitStop(HITSTOP.elite);
    e.bladeReward.forEach((tier, i) => {
      const angle = e.angle + (i * Math.PI * 2) / e.bladeReward.length;
      g.absorbingBlades.push({
        id: g.nextId(),
        x: e.x + Math.cos(angle) * e.orbit,
        y: e.y + Math.sin(angle) * e.orbit,
        tier,
        life: 8,
        absorb: true,
      });
    });
    if (g.absorbingBlades.length > 160) g.absorbingBlades.splice(0, g.absorbingBlades.length - 160);
  }
  if (e.kind === "boss") {
    g.bossesDefeated++;
    g.nextBossAt = Math.max(g.nextBossAt, g.time + 25);
    g.effect(p.x, p.y - 70, "首领已败 · 继续生存", "#ffda78");
  }
}

