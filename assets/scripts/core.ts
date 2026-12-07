// Rendering-independent world simulation shared by Cocos and the browser preview.
// The 420 x 760 viewport follows the player. Numbers live in config.ts; enemy
// behaviour in enemies.ts; wave pacing in director.ts; blade combat in
// combat.ts; cards in growth.ts. Game keeps state and orchestrates one step.
import {
  RULES,
  OPTIONS,
  ULTIMATES,
  BLADE_DAMAGE,
  BLADE_TOUGHNESS,
  TIER_UNLOCK,
  TIERS,
  UPGRADE,
  ULT,
  HITSTOP,
  xpForLevel,
  runCoins,
} from "./config.ts";
import { DECOR_ROCKS } from "./world.ts";
import type {
  Blade,
  BladeDrop,
  Choice,
  Drop,
  Effect,
  EnemyKind,
  Fighter,
  GameEvent,
  Hazard,
  Impact,
  Kind,
  Knife,
  MetaBonus,
  Phase,
  Projectile,
} from "./types.ts";
import { createEnemy, updateEnemy, resolveDeaths } from "./enemies.ts";
import { runDirector } from "./director.ts";
import {
  clash,
  applyDamage,
  lifesteal,
  separateEnemies,
  updateKnives,
  updateProjectiles,
  fireKnives,
  updateHazards,
} from "./combat.ts";
import { offerCards, chooseCard, ultimatesFor } from "./growth.ts";

export {
  RULES,
  TIERS,
  OPTIONS,
  ULTIMATES,
  BLADE_DAMAGE,
  BLADE_TOUGHNESS,
  ENEMIES,
  MAX_RANK,
  SUPPLIES,
} from "./config.ts";
export type {
  Blade,
  BladeDrop,
  Choice,
  Drop,
  Effect,
  EnemyKind,
  Fighter,
  GameEvent,
  Hazard,
  Impact,
  Kind,
  Knife,
  MetaBonus,
  Phase,
  Projectile,
} from "./types.ts";

const NO_BONUS: MetaBonus = { maxHp: 0, blades: 0, damage: 0, speed: 0, xp: 0, revives: 0 };

export class Game {
  phase: Phase = "playing";
  time = 0;
  player: Fighter;
  enemies: Fighter[] = [];
  drops: Drop[] = [];
  bladeDrops: BladeDrop[] = [];
  absorbingBlades: BladeDrop[] = [];
  projectiles: Projectile[] = [];
  /** Telegraphed ground strikes (caster sigils). */
  hazards: Hazard[] = [];
  knives: Knife[] = [];
  /** Solid rocks. `decor` ones belong to the bamboo artwork and are not drawn as stones. */
  obstacles: { x: number; y: number; radius: number; decor?: boolean }[] = [];
  effects: Effect[] = [];
  impacts: Impact[] = [];
  sounds: ("clash" | "break")[] = [];
  /** Gameplay events for the renderer; take them with `events.splice(0)` each frame. */
  events: GameEvent[] = [];
  /** >0 freezes the simulation (hit stop); tick() only consumes it. */
  hitStop = 0;
  /** Analog stick, magnitude 0..1 (values above 1 are normalised). */
  input = { x: 0, y: 0 };
  waveName = "";

  capacity: number = RULES.startCapacity;
  ranks: Record<string, number> = {};
  ultimate = "";
  rerolls = 2;
  furyUntil = 0;
  healingPulse = 0;
  xp = 0;
  xpNeed = xpForLevel(1);
  level = 1;
  kills = 0;
  choices: Choice[] = [];
  bossesDefeated = 0;
  upgradesChosen = 0;
  milestonePower = 0;
  milestoneHealth = 0;
  milestoneCrit = 0;
  revives = 0;
  readonly meta: MetaBonus;

  // Pacing clocks (tests and the director adjust these directly).
  spawnClock = 3;
  eliteClock = 40;
  nextBossAt = RULES.bossAt;
  nextUpgradeAt = 0;
  bladeDropClock = 3;
  /** Index of the next scripted wave and when it starts. */
  waveIndex = 0;
  nextWaveAt = 0;
  knifeClock = 0;

  // Internal bookkeeping shared with the combat modules.
  clashPairs = new Map<string, number>();
  healEvents: { time: number; amount: number }[] = [];
  hitStopReadyAt = 0;
  private xpCarry = 0;
  private healText = 0;
  private healTextAt = 0;
  private sequence = 0;
  private seed: number;

  constructor(seed = Date.now(), meta?: MetaBonus) {
    this.seed = seed >>> 0;
    this.meta = { ...NO_BONUS, ...meta };
    this.revives = this.meta.revives;
    const p = (this.player = this.fighter("player", RULES.width / 2, RULES.height / 2));
    p.hp = p.maxHp = RULES.playerBaseHp + this.meta.maxHp;
    p.radius = 15;
    p.speed = this.baseSpeed;
    p.orbit = RULES.bladeRadius;
    p.spin = RULES.playerBaseSpin;
    p.blades = [];
    this.refreshStats();
    const start = RULES.startBlades + this.meta.blades;
    this.capacity = Math.max(this.capacity, start);
    for (let i = 0; i < start; i++) p.blades.push(this.blade(BLADE_TOUGHNESS[0]));
    this.obstacles = DECOR_ROCKS.map((r) => ({ ...r }));
    const decorRocks = this.obstacles.length;
    for (let i = 0; i < 240 && this.obstacles.length - decorRocks < 30; i++) {
      const r = {
        x: 100 + this.random() * (RULES.width - 200),
        y: 100 + this.random() * (RULES.height - 200),
        radius: 16 + this.random() * 10,
      };
      if (Math.hypot(r.x - p.x, r.y - p.y) < 220) continue;
      if (this.obstacles.every((o) => Math.hypot(o.x - r.x, o.y - r.y) > o.radius + r.radius + 130))
        this.obstacles.push(r);
    }
    this.spawn("grunt", p.x + 120, p.y);
    for (let i = 0; i < 4; i++) this.spawn(i % 3 === 0 ? "runner" : "grunt");
  }

  // ---------------------------------------------------------------- helpers
  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  nextId() {
    return ++this.sequence;
  }
  rank(id: string) {
    return this.ranks[id] || 0;
  }
  emit(event: GameEvent) {
    this.events.push(event);
    if (this.events.length > 160) this.events.splice(0, this.events.length - 160);
  }
  effect(x: number, y: number, text: string, color = "#ffdc8a") {
    this.effects.push({ x, y, text, color, life: 0.7, maxLife: 0.7 });
    if (this.effects.length > 60) this.effects.splice(0, this.effects.length - 60);
  }
  blade(hp: number, tier = 0): Blade {
    return { id: this.nextId(), hp, maxHp: hp, stun: 0, flash: 0, tier };
  }
  fighter(kind: Kind, x: number, y: number): Fighter {
    return {
      id: this.nextId(),
      x,
      y,
      kind,
      radius: 15,
      hp: 25,
      maxHp: 25,
      speed: 42,
      angle: this.random() * Math.PI * 2,
      orbit: 45,
      spin: 1.7,
      damage: 9,
      tier: 0,
      blades: [],
      bladeReward: [],
      invincible: 0,
      attack: 5,
      warn: 0,
    };
  }
  /** Push a body out of every stone it overlaps. */
  clearStone(f: { x: number; y: number; radius: number }) {
    for (const r of this.obstacles) {
      const dx = f.x - r.x,
        dy = f.y - r.y,
        d = Math.hypot(dx, dy),
        limit = f.radius + r.radius + 1;
      if (d < limit) {
        f.x = r.x + (d ? dx / d : 1) * limit;
        f.y = r.y + (d ? dy / d : 0) * limit;
      }
    }
  }

  // ---------------------------------------------------------------- derived stats
  get baseSpeed() {
    return RULES.playerBaseSpeed * (1 + this.meta.speed + this.rank("speed") * UPGRADE.speed.move);
  }
  /** Re-derive player stats from ranks (called after every card). */
  refreshStats() {
    const p = this.player;
    p.damage = RULES.playerBaseDamage * (1 + this.meta.damage + this.rank("damage") * UPGRADE.damage.perRank);
    p.spin = RULES.playerBaseSpin * this.spinScale;
    p.speed = this.baseSpeed;
  }
  get spinScale() {
    return 1 + this.rank("spin") * UPGRADE.spin.perRank;
  }
  get critChance() {
    return RULES.baseCrit + this.milestoneCrit;
  }
  get leechRate() {
    return this.rank("leech") * UPGRADE.leech.rate;
  }
  get leechCap() {
    return (
      this.player.maxHp *
      (this.ultimate === "blood" && this.player.hp < this.player.maxHp / 2
        ? ULT.blood.leechCap
        : this.rank("leech") * UPGRADE.leech.capPerSecond)
    );
  }
  get regen() {
    return this.rank("health") * UPGRADE.health.regen;
  }
  get knockback() {
    return 1 + this.rank("reach") * UPGRADE.reach.push;
  }
  get xpPickupRadius() {
    return RULES.xpPickupRadius + this.rank("speed") * UPGRADE.speed.pickup;
  }
  get bladePickupRadius() {
    return Math.max(RULES.bladePickupRadius, this.player.orbit + 28) + this.rank("speed") * UPGRADE.speed.pickup;
  }
  get dodgeChance() {
    return this.rank("speed") * UPGRADE.speed.dodge;
  }
  get maxCapacity() {
    return (
      RULES.maxBlades +
      this.rank("blade") * UPGRADE.blade.maxBonus +
      (this.ultimate === "myriad" ? ULT.myriad.capacity : 0)
    );
  }
  get upgrades() {
    return OPTIONS;
  }
  get buildName() {
    return ULTIMATES.find((c) => c.id === this.ultimate)?.name || "初入江湖";
  }
  get bossSpawned() {
    return this.enemies.some((e) => e.kind === "boss");
  }
  get showUpgradeHelp() {
    return this.upgradesChosen === 0;
  }
  get elapsed() {
    return `${Math.floor(this.time / 60)}:${String(Math.floor(this.time % 60)).padStart(2, "0")}`;
  }
  /** Coins this run is worth so far (settled by meta.settleRun). */
  get coinsEarned() {
    return runCoins(this.time, this.kills, this.bossesDefeated, this.level);
  }

  // ---------------------------------------------------------------- spawning
  /** Spawn an enemy near the player (or at x, y). "guard"/"brawler" spawn a grunt. */
  spawn(kind: Kind = "grunt", x?: number, y?: number) {
    const k: EnemyKind = kind === "guard" || kind === "brawler" || kind === "player" ? "grunt" : kind;
    const p = this.player;
    const angle = this.random() * Math.PI * 2;
    const distance = k === "boss" ? 260 : 260 + this.random() * 210;
    const e = createEnemy(
      this,
      k,
      x ?? Math.max(50, Math.min(RULES.width - 50, p.x + Math.cos(angle) * distance)),
      y ?? Math.max(50, Math.min(RULES.height - 50, p.y + Math.sin(angle) * distance)),
    );
    // Never materialise an enemy inside the player's solid body.
    if (Math.hypot(e.x - p.x, e.y - p.y) < e.radius + p.radius + 1)
      e.x = Math.max(
        50,
        Math.min(RULES.width - 50, p.x + (p.x < RULES.width / 2 ? 1 : -1) * (e.radius + p.radius + 40)),
      );
    this.clearStone(e);
    this.enemies.push(e);
    return e;
  }

  // ---------------------------------------------------------------- view
  get camera() {
    return {
      x: Math.max(0, Math.min(RULES.width - RULES.viewWidth, this.player.x - RULES.viewWidth / 2)),
      y: Math.max(
        -RULES.topHUD,
        Math.min(RULES.height - RULES.bottomHUD, this.player.y - (RULES.topHUD + RULES.bottomHUD) / 2),
      ),
    };
  }
  visible(x: number, y: number, margin = 120) {
    const camera = this.camera;
    return (
      x >= camera.x - margin &&
      x <= camera.x + RULES.viewWidth + margin &&
      y >= camera.y + RULES.topHUD - margin &&
      y <= camera.y + RULES.bottomHUD + margin
    );
  }

  // ---------------------------------------------------------------- blade ring
  formation(f: Fighter, index: number) {
    const n = f.blades.length;
    if (f.kind !== "player") return { offset: (index * Math.PI * 2) / n, radius: f.orbit };
    const extra = (this.ultimate === "myriad" ? ULT.myriad.radius : 0) + this.rank("reach") * UPGRADE.reach.radius;
    if (n <= 18)
      return {
        offset: (index * Math.PI * 2) / n,
        radius: RULES.bladeRadius + Math.max(0, n - 3) * 3 + extra,
      };
    const inner = Math.ceil(n / 2),
      outer = n - inner;
    const innerRadius = Math.min(94, 80 + (inner - 10) * 1.4) + extra;
    return index < inner
      ? { offset: (index * Math.PI * 2) / inner, radius: innerRadius }
      : { offset: ((index - inner + 0.5) * Math.PI * 2) / outer, radius: innerRadius + 38 };
  }
  positions(f: Fighter) {
    return f.blades.map((b, i) => {
      const target = this.formation(f, i),
        angle = f.angle + (b.offset ?? target.offset),
        radius = b.ringRadius ?? target.radius;
      return {
        b,
        angle,
        radius,
        x: f.x + Math.cos(angle) * radius,
        y: f.y - 9 + Math.sin(angle) * radius,
      };
    });
  }
  private arrange(f: Fighter, dt: number) {
    const k = Math.min(1, dt * 10);
    let orbit = RULES.bladeRadius;
    f.blades.forEach((b, i) => {
      const target = this.formation(f, i);
      if (b.offset === undefined) b.offset = target.offset;
      else b.offset += Math.atan2(Math.sin(target.offset - b.offset), Math.cos(target.offset - b.offset)) * k;
      b.ringRadius = b.ringRadius === undefined ? target.radius : b.ringRadius + (target.radius - b.ringRadius) * k;
      orbit = Math.max(orbit, b.ringRadius);
    });
    if (f.kind === "player") f.orbit = orbit;
  }

  // ---------------------------------------------------------------- combat API
  clash(a: Fighter, ab: Blade, b: Fighter, bb: Blade) {
    clash(this, a, ab, b, bb);
  }
  /** Raw damage: returns the HP actually removed. `gated` honours/sets the hit gap. */
  damage(target: Fighter, amount: number, critical = false, gated = true) {
    return applyDamage(this, target, amount, critical, gated);
  }
  /** What hurt the player last ("grunt", "boss-slam", "orb", "explode"…): death cause for analytics. */
  hurtSource = "";
  /** Damage the player, remembering the source. */
  hurt(amount: number, source: string) {
    const before = this.hurtSource;
    this.hurtSource = source;
    const actual = this.damage(this.player, amount);
    if (!actual) this.hurtSource = before;
    return actual;
  }
  /** Damage an enemy and apply lifesteal. */
  hitEnemy(target: Fighter, amount: number, critical = false, gated = true) {
    const actual = this.damage(target, amount, critical, gated);
    lifesteal(this, actual);
    return actual;
  }
  heal(amount: number) {
    const p = this.player;
    const add = Math.max(0, Math.min(amount, p.maxHp - p.hp));
    if (add <= 0 || p.hp <= 0) return 0;
    p.hp += add;
    this.healText += add;
    this.healingPulse = 0.35;
    return add;
  }
  /** Freeze for a moment on a heavy hit; capped and spaced so it never piles up. */
  requestHitStop(seconds: number) {
    if (this.time < this.hitStopReadyAt || seconds <= 0) return;
    this.hitStop = Math.min(HITSTOP.max, Math.max(this.hitStop, seconds));
    this.hitStopReadyAt = this.time + HITSTOP.gap;
  }
  bladeDamage(b: { tier: number }) {
    const blood = this.ultimate === "blood" && this.player.hp < this.player.maxHp / 2;
    return (
      (this.player.damage + RULES.playerBaseDamage * this.milestonePower) *
      BLADE_DAMAGE[b.tier] *
      (this.ultimate === "myriad" ? ULT.myriad.damage : 1) *
      (blood ? ULT.blood.damage : this.furyUntil > this.time ? ULT.breaker.damage : 1)
    );
  }

  // ---------------------------------------------------------------- loot
  get unlockedDropTier() {
    let tier = 0;
    while (tier + 1 < TIER_UNLOCK.length && this.time >= TIER_UNLOCK[tier + 1]) tier++;
    return tier;
  }
  rollDropTier() {
    const weights = [50, 30, 14, 5, 1].slice(0, this.unlockedDropTier + 1);
    let roll = this.random() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < weights.length; i++) {
      roll -= weights[i];
      if (roll < 0) return i;
    }
    return weights.length - 1;
  }
  spawnBladeDrop() {
    const p = this.player,
      angle = this.random() * Math.PI * 2,
      distance = 100 + this.random() * 140;
    const drop = {
      id: this.nextId(),
      x: Math.max(45, Math.min(RULES.width - 45, p.x + Math.cos(angle) * distance)),
      y: Math.max(45, Math.min(RULES.height - 45, p.y + Math.sin(angle) * distance)),
      tier: this.rollDropTier(),
      life: 90,
    };
    this.bladeDrops.push(drop);
    if (this.bladeDrops.length > 20) this.bladeDrops.splice(0, this.bladeDrops.length - 20);
    return drop;
  }
  /** Add one blade of `drop.tier` to the ring (or replace a weaker one / convert to XP when full). */
  collectBlade(drop: { tier: number }) {
    const p = this.player,
      tier = drop.tier;
    const blade = this.blade(BLADE_TOUGHNESS[tier], tier);
    let text = "飞刀 +1";
    if (p.blades.length < this.capacity) p.blades.push(blade);
    else {
      const weakest = p.blades.reduce((a, b) => (a.tier < b.tier ? a : b));
      if (tier > weakest.tier) {
        p.blades[p.blades.indexOf(weakest)] = blade;
        text = "高品质替换";
      } else {
        this.gainXp(2);
        text = "刀阵已满 · 修为 +2";
      }
    }
    this.emit({ type: "pickup", tier });
    this.effect(p.x, p.y - 40, text, TIERS[tier]);
  }
  gainXp(amount: number) {
    this.xpCarry += amount * (1 + this.meta.xp);
    const whole = Math.floor(this.xpCarry + 1e-9);
    this.xp += whole;
    this.xpCarry -= whole;
  }

  // ---------------------------------------------------------------- cards
  pause() {
    if (this.phase === "playing") this.phase = "paused";
    else if (this.phase === "paused") this.phase = "playing";
  }
  get cardTier() {
    return this.level % 10 === 0 ? "gold" : this.level % 5 === 0 ? "purple" : "silver";
  }
  get cardColor() {
    return this.cardTier === "gold" ? "#f2cf79" : this.cardTier === "purple" ? "#d2afff" : "#d0dce2";
  }
  get cardTitle() {
    return this.cardTier === "gold"
      ? "金曜机缘 · 十境突破"
      : this.cardTier === "purple"
        ? "紫霄秘法 · 五境突破"
        : "银阶修习 · 境界提升";
  }
  eligibleUltimates() {
    return ultimatesFor(this);
  }
  offer() {
    offerCards(this);
  }
  reroll() {
    if (this.phase !== "upgrade" || this.rerolls <= 0 || this.cardTier !== "silver") return false;
    this.rerolls--;
    this.offer();
    return true;
  }
  choose(id: string) {
    if (this.phase !== "upgrade" || !this.choices.some((c) => c.id === id)) return false;
    if (!chooseCard(this, id)) return false;
    this.upgradesChosen++;
    this.choices = [];
    this.phase = "playing";
    this.nextUpgradeAt = this.time + RULES.upgradeGap;
    return true;
  }
  private levelUp() {
    if (this.xp < this.xpNeed || this.phase !== "playing" || this.time < this.nextUpgradeAt) return;
    this.xp -= this.xpNeed;
    this.level++;
    this.xpNeed = xpForLevel(this.level);
    this.capacity = Math.min(this.maxCapacity, this.capacity + 2);
    this.player.maxHp += RULES.levelHp;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + RULES.levelHp);
    this.emit({ type: "levelUp", level: this.level });
    this.offer();
  }

  // ---------------------------------------------------------------- movement
  // Sweep a circle against live enemy bodies, stones and arena edges. Keep
  // tangential motion at contact, but never push an enemy or store a rebound.
  private movePlayer(dx: number, dy: number) {
    const p = this.player;
    for (let pass = 0; pass < 4; pass++) {
      const length = Math.hypot(dx, dy);
      if (length < 0.00001) break;
      let hit = 1,
        nx = 0,
        ny = 0;
      const consider = (t: number, x: number, y: number) => {
        if (t >= -0.000001 && t < hit) {
          hit = Math.max(0, t);
          nx = x;
          ny = y;
        }
      };
      const body = (bx: number, by: number, br: number) => {
        const rx = p.x - bx,
          ry = p.y - by;
        const radius = p.radius + br;
        const b = rx * dx + ry * dy;
        if (b >= 0) return;
        const c = rx * rx + ry * ry - radius * radius;
        const discriminant = b * b - length * length * c;
        if (discriminant < 0) return;
        const t = (-b - Math.sqrt(discriminant)) / (length * length);
        const hx = rx + dx * t,
          hy = ry + dy * t;
        const normalLength = Math.hypot(hx, hy) || 1;
        consider(t, hx / normalLength, hy / normalLength);
      };
      if (dx < 0) consider((23 - p.x) / dx, 1, 0);
      if (dx > 0) consider((RULES.width - 23 - p.x) / dx, -1, 0);
      if (dy < 0) consider((30 - p.y) / dy, 0, 1);
      if (dy > 0) consider((RULES.height - 30 - p.y) / dy, 0, -1);
      for (const e of this.enemies) if (e.hp > 0) body(e.x, e.y, e.radius);
      for (const r of this.obstacles) body(r.x, r.y, r.radius);
      const travel = nx || ny ? Math.max(0, hit - 0.001 / length) : 1;
      p.x += dx * travel;
      p.y += dy * travel;
      if (!nx && !ny) break;
      dx *= 1 - travel;
      dy *= 1 - travel;
      const inward = Math.min(0, dx * nx + dy * ny);
      dx -= inward * nx;
      dy -= inward * ny;
    }
  }

  // ---------------------------------------------------------------- simulation
  tick(dt: number) {
    if (this.phase !== "playing" || !Number.isFinite(dt) || dt <= 0) return;
    // Preserve elapsed time at low FPS without taking large collision steps.
    // Long stalls/background resumes are bounded to avoid a catch-up teleport.
    let left = Math.min(dt, 0.2);
    const steps = Math.ceil(left / 0.02),
      size = left / steps;
    for (let i = 0; i < steps && this.phase === "playing"; i++) {
      if (this.hitStop > 0) {
        // Hit stop: spend the remaining frame time on the freeze only.
        this.hitStop = Math.max(0, this.hitStop - left);
        return;
      }
      this.step(size);
      left -= size;
    }
  }
  private step(dt: number) {
    this.time += dt;
    const p = this.player;
    this.healingPulse = Math.max(0, this.healingPulse - dt);
    if (this.healText > 0 && this.time >= this.healTextAt) {
      this.effect(p.x, p.y - 55, "+" + this.healText.toFixed(1), "#e9b5b4");
      this.healText = 0;
      this.healTextAt = this.time + 0.5;
    }
    for (const [key, expiry] of this.clashPairs) if (expiry < this.time - 1) this.clashPairs.delete(key);
    this.impacts = this.impacts.filter((e) => (e.life -= dt) > 0);
    this.effects = this.effects.filter((e) => (e.life -= dt) > 0);
    for (const e of this.effects) e.y -= dt * 30;

    const length = Math.hypot(this.input.x, this.input.y);
    if (length > 0.0001) {
      const k = (p.speed * dt) / Math.max(1, length);
      this.movePlayer(this.input.x * k, this.input.y * k);
    }
    p.x = Math.max(23, Math.min(RULES.width - 23, p.x));
    p.y = Math.max(30, Math.min(RULES.height - 30, p.y));
    if (this.regen > 0 && p.hp > 0) this.heal(this.regen * dt);

    this.updateBladeDrops(dt);
    runDirector(this, dt);

    for (const f of [p, ...this.enemies]) {
      this.arrange(f, dt);
      f.angle += f.spin * dt;
      f.invincible = Math.max(0, f.invincible - dt);
      for (const b of f.blades) {
        b.stun = Math.max(0, b.stun - dt);
        b.flash = Math.max(0, b.flash - dt);
      }
    }
    const ring = this.positions(p);
    for (const e of this.enemies) updateEnemy(this, e, dt, ring);
    separateEnemies(this);
    updateProjectiles(this, dt, ring);
    updateHazards(this, dt);
    if (this.rank("knife") > 0) {
      this.knifeClock -= dt;
      if (this.knifeClock <= 0) {
        this.knifeClock = UPGRADE.knife.interval[this.rank("knife") - 1];
        fireKnives(this);
      }
    }
    updateKnives(this, dt);
    resolveDeaths(this);
    this.updateDrops(dt);

    if (p.hp <= 0) {
      if (this.revives > 0) this.revive();
      else {
        this.phase = "lost";
        return;
      }
    }
    if (this.absorbingBlades.length === 0) this.levelUp();
  }
  private revive() {
    const p = this.player;
    this.revives--;
    p.hp = p.maxHp * 0.5;
    p.invincible = 2.5;
    for (const e of this.enemies) {
      const d = Math.hypot(e.x - p.x, e.y - p.y) || 1;
      if (d < 220 && e.kind !== "boss") {
        e.x += ((e.x - p.x) / d) * (220 - d);
        e.y += ((e.y - p.y) / d) * (220 - d);
        e.stagger = 1;
        this.clearStone(e);
      }
    }
    this.projectiles = [];
    this.hazards = [];
    this.emit({ type: "revive" });
    this.effect(p.x, p.y - 70, "还魂 · 再战", "#ffe08a");
  }
  private updateBladeDrops(dt: number) {
    const p = this.player;
    this.bladeDropClock -= dt;
    if (this.bladeDropClock <= 0) {
      this.spawnBladeDrop();
      this.bladeDropClock = 4 + this.random() * 3;
    }
    for (const drop of this.absorbingBlades) {
      const dx = p.x - drop.x,
        dy = p.y - drop.y,
        d = Math.hypot(dx, dy);
      const step = Math.min(d, dt * (260 + d * 2));
      if (d > 0) {
        drop.x += (dx / d) * step;
        drop.y += (dy / d) * step;
      }
      drop.life -= dt;
      if (Math.hypot(p.x - drop.x, p.y - drop.y) < 27 && p.hp > 0) {
        this.collectBlade(drop);
        drop.life = 0;
      }
    }
    this.absorbingBlades = this.absorbingBlades.filter((d) => d.life > 0);
    const radius = this.bladePickupRadius;
    for (const drop of this.bladeDrops) {
      drop.life -= dt;
      if (drop.life <= 0) continue;
      const dx = p.x - drop.x,
        dy = p.y - drop.y,
        distance = Math.hypot(dx, dy);
      if (!drop.absorb && distance <= radius) {
        drop.absorb = true;
        drop.life = Math.max(drop.life, 3);
      }
      if (drop.absorb && distance > 0) {
        const step = Math.min(distance, dt * (360 + distance * 3));
        drop.x += (dx / distance) * step;
        drop.y += (dy / distance) * step;
      }
      if (Math.hypot(drop.x - p.x, drop.y - p.y) < 27 && p.hp > 0) {
        this.collectBlade(drop);
        drop.life = 0;
      }
    }
    this.bladeDrops = this.bladeDrops.filter((d) => d.life > 0);
  }
  private updateDrops(dt: number) {
    const p = this.player,
      radius = this.xpPickupRadius;
    for (const d of this.drops) {
      const dx = p.x - d.x,
        dy = p.y - d.y,
        distance = Math.hypot(dx, dy);
      if (!d.absorb && distance < radius) d.absorb = true;
      if (d.absorb && distance > 0) {
        const step = Math.min(distance, dt * (300 + distance * 3));
        d.x += (dx / distance) * step;
        d.y += (dy / distance) * step;
      }
      if (Math.hypot(d.x - p.x, d.y - p.y) < 22) {
        this.gainXp(d.xp);
        d.xp = 0;
      }
    }
    this.drops = this.drops.filter((d) => d.xp > 0);
    if (this.drops.length > 256) this.drops.splice(0, this.drops.length - 256);
  }
}
