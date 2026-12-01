// Rendering-independent world simulation. The 420 x 760 viewport follows the player.
export const RULES = {
  width: 1260,
  height: 1800,
  viewWidth: 420,
  viewHeight: 760,
  topHUD: 83,
  bottomHUD: 723,
  bossAt: 60,
  maxBlades: 40,
  bladeRadius: 71,
  bladeHitRadius: 12,
  clashCooldown: 0.28,
  lastBladeStun: 0.65,
  playerInvincible: 0.65,
  playerBaseSpeed: 162.624,
};
export const TIERS = ["#dce6ed", "#7bdf9c", "#69bdff", "#c797ff", "#ffd36c"];
export type Phase = "playing" | "upgrade" | "paused" | "lost";
export interface Blade {
  id: number;
  hp: number;
  maxHp: number;
  stun: number;
  flash: number;
  tier: number;
  offset?: number;
  ringRadius?: number;
}
export interface Fighter {
  id: number;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  angle: number;
  orbit: number;
  spin: number;
  damage: number;
  tier: number;
  blades: Blade[];
  bladeReward: number[];
  invincible: number;
  kind: "player" | "grunt" | "runner" | "guard" | "elite" | "boss" | "brawler";
  attack: number;
  warn: number;
}
export interface Drop {
  x: number;
  y: number;
  xp: number;
  shards: number;
}
export interface Effect {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}
export interface Impact {
  x: number;
  y: number;
  life: number;
  duration: number;
  color: string;
  broken: boolean;
  seed: number;
}
export interface BladeDrop {
  id: number;
  x: number;
  y: number;
  tier: number;
  life: number;
  absorb?: boolean;
}
export interface Choice {
  id: string;
  name: string;
  desc: string;
  icon: string;
}
const OPTIONS: Choice[] = [
  { id: "blade", name: "添刃", desc: "刀阵上限 +2，获得 2 把飞刀", icon: "✦" },
  { id: "damage", name: "淬刃", desc: "飞刀伤害 +25%", icon: "刃" },
  { id: "tough", name: "锻骨", desc: "刀片坚韧 +1，修复刀阵", icon: "盾" },
  { id: "health", name: "根骨", desc: "生命上限 +25，恢复 40", icon: "心" },
  {
    id: "luck",
    name: "气运",
    desc: "暴击率 +10%，稀有掉落更易出现",
    icon: "运",
  },
  { id: "speed", name: "身法", desc: "移速 +12%，恢复 15 生命", icon: "风" },
  {
    id: "tier",
    name: "刀阵进阶",
    desc: "品质提升，伤害与坚韧增强",
    icon: "升",
  },
  { id: "spin", name: "疾旋", desc: "刀阵旋转速度 +18%", icon: "旋" },
  {
    id: "equipment",
    name: "装备 · 鸿运符",
    desc: "佩戴护符：暴击率 +15%",
    icon: "符",
  },
];
export class Game {
  phase: Phase = "playing";
  previous: Phase = "playing";
  time = 0;
  player: Fighter;
  enemies: Fighter[] = [];
  drops: Drop[] = [];
  bladeDrops: BladeDrop[] = [];
  absorbingBlades: BladeDrop[] = [];
  bladeDropClock = 3;
  effects: Effect[] = [];
  impacts: Impact[] = [];
  sounds: ("clash" | "break")[] = [];
  capacity = 8;
  toughness = 2;
  xp = 0;
  xpNeed = 24;
  level = 1;
  shards = 0;
  kills = 0;
  luck = 0.05;
  choices: Choice[] = [];
  nextBossAt = RULES.bossAt;
  bossesDefeated = 0;
  upgradesChosen = 0;
  get bossSpawned() {
    return this.enemies.some((e) => e.kind === "boss");
  }
  get showUpgradeHelp() {
    return this.upgradesChosen === 0;
  }
  get elapsed() {
    return `${Math.floor(this.time / 60)}:${String(Math.floor(this.time % 60)).padStart(2, "0")}`;
  }
  equipment = false;
  input = { x: 0, y: 0 };
  spawnClock = 0;
  eliteClock = 14;
  nextUpgradeAt = 18;
  private sequence = 0;
  private seed: number;
  private pairs = new Map<string, number>();
  private pendingEquipment = false;
  constructor(seed = Date.now()) {
    this.seed = seed >>> 0;
    this.player = this.fighter("player", RULES.width / 2, RULES.height / 2);
    this.player.hp = this.player.maxHp = 100;
    this.player.damage = 12;
    this.player.speed = RULES.playerBaseSpeed;
    this.player.orbit = RULES.bladeRadius;
    this.player.spin = 2.9;
    this.player.blades = [];
    for (let i = 0; i < 3; i++)
      this.player.blades.push(this.blade(this.toughness));
    this.spawn("brawler", this.player.x + 120, this.player.y);
    for (let i = 0; i < 6; i++) this.spawn(i % 3 === 0 ? "guard" : "grunt");
    this.spawnClock = 1.8;
  }
  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  private blade(hp: number, tier = 0): Blade {
    return { id: ++this.sequence, hp, maxHp: hp, stun: 0, flash: 0, tier };
  }
  private fighter(kind: Fighter["kind"], x: number, y: number): Fighter {
    return {
      id: ++this.sequence,
      x,
      y,
      kind,
      radius: kind === "boss" ? 27 : 15,
      hp: 25,
      maxHp: 25,
      speed: 42,
      angle: this.random() * Math.PI * 2,
      orbit: 45,
      spin: 1.7,
      damage: 9,
      tier: 0,
      blades: [this.blade(1)],
      bladeReward: [],
      invincible: 0,
      attack: 5,
      warn: 0,
    };
  }
  fill() {
    while (this.player.blades.length < this.capacity)
      this.player.blades.push(this.blade(this.toughness, this.player.tier));
  }
  spawn(kind: Fighter["kind"] = "grunt", x?: number, y?: number) {
    const angle = this.random() * Math.PI * 2;
    const distance = kind === "boss" ? 260 : 260 + this.random() * 210;
    const e = this.fighter(
      kind,
      x ??
        Math.max(
          50,
          Math.min(
            RULES.width - 50,
            this.player.x + Math.cos(angle) * distance,
          ),
        ),
      y ??
        Math.max(
          50,
          Math.min(
            RULES.height - 50,
            this.player.y + Math.sin(angle) * distance,
          ),
        ),
    );

    const scale = 1 + Math.floor(this.time / 45) * 0.15;
    const baseHp =
      kind === "boss"
        ? 600
        : kind === "elite"
          ? 120
          : kind === "guard"
            ? 65
            : kind === "runner"
              ? 22
              : 28;
    e.hp = e.maxHp =
      baseHp * (kind === "boss" ? 1 + this.bossesDefeated * 0.4 : scale);
    e.speed =
      kind === "runner"
        ? 75
        : kind === "boss"
          ? 32
          : kind === "guard"
            ? 25
            : 40;
    e.damage = kind === "boss" ? 18 : kind === "elite" ? 13 : 9;
    e.damage *= 1 + Math.floor(this.time / 60) * 0.08;
    const count = kind === "boss" ? 8 : kind === "elite" ? 5 : 0;
    e.tier =
      kind === "boss"
        ? Math.min(this.unlockedDropTier, 2 + this.bossesDefeated)
        : kind === "elite"
          ? Math.min(this.unlockedDropTier, 1 + Math.floor(this.time / 180), 3)
          : 0;
    e.orbit = kind === "boss" ? 90 : kind === "elite" ? 65 : 43;
    e.spin = kind === "boss" ? 1.5 : 1.7;
    e.blades = Array.from({ length: count }, () =>
      this.blade(kind === "boss" ? 3 : kind === "elite" ? 2 : 1, e.tier),
    );
    e.bladeReward = e.blades.map((b) => b.tier);
    // Never materialize an enemy inside the player's solid body.
    if (
      Math.hypot(e.x - this.player.x, e.y - this.player.y) <
      e.radius + this.player.radius + 1
    )
      e.x = Math.max(
        50,
        Math.min(
          RULES.width - 50,
          this.player.x +
            (this.player.x < RULES.width / 2 ? 1 : -1) *
              (e.radius + this.player.radius + 40),
        ),
      );
    this.enemies.push(e);
    return e;
  }
  get camera() {
    return {
      x: Math.max(
        0,
        Math.min(
          RULES.width - RULES.viewWidth,
          this.player.x - RULES.viewWidth / 2,
        ),
      ),
      y: Math.max(
        -RULES.topHUD,
        Math.min(
          RULES.height - RULES.bottomHUD,
          this.player.y - (RULES.topHUD + RULES.bottomHUD) / 2,
        ),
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
  formation(f: Fighter, index: number) {
    const n = f.blades.length;
    if (f.kind !== "player")
      return { offset: (index * Math.PI * 2) / n, radius: f.orbit };
    if (n <= 18)
      return {
        offset: (index * Math.PI * 2) / n,
        radius: RULES.bladeRadius + Math.max(0, n - 3) * 3,
      };
    const inner = Math.ceil(n / 2),
      outer = n - inner;
    const innerRadius = Math.min(94, 80 + (inner - 10) * 1.4);
    return index < inner
      ? { offset: (index * Math.PI * 2) / inner, radius: innerRadius }
      : {
          offset: ((index - inner + 0.5) * Math.PI * 2) / outer,
          radius: innerRadius + 38,
        };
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
    f.blades.forEach((b, i) => {
      const target = this.formation(f, i);
      if (b.offset === undefined) b.offset = target.offset;
      else {
        const delta = Math.atan2(
          Math.sin(target.offset - b.offset),
          Math.cos(target.offset - b.offset),
        );
        b.offset += delta * Math.min(1, dt * 10);
      }
      b.ringRadius =
        b.ringRadius === undefined
          ? target.radius
          : b.ringRadius +
            (target.radius - b.ringRadius) * Math.min(1, dt * 10);
    });
    if (f.kind === "player")
      f.orbit = Math.max(
        RULES.bladeRadius,
        ...f.blades.map((b) => b.ringRadius ?? RULES.bladeRadius),
      );
  }
  effect(x: number, y: number, text: string, color = "#ffdc8a") {
    this.effects.push({ x, y, text, color, life: 0.7, maxLife: 0.7 });
  }
  clash(a: Fighter, ab: Blade, b: Fighter, bb: Blade) {
    if (
      ab.stun > 0 ||
      bb.stun > 0 ||
      !a.blades.includes(ab) ||
      !b.blades.includes(bb)
    )
      return;
    const key = ab.id + ":" + bb.id;
    if ((this.pairs.get(key) ?? -100) > this.time) return;
    this.pairs.set(key, this.time + RULES.clashCooldown);
    // Capture blade positions before removing any: the ring redistributes afterward.
    const ap = this.positions(a).find((p) => p.b === ab)!;
    const bp = this.positions(b).find((p) => p.b === bb)!;
    let broken = false;
    this.impacts.push({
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
      blade.hp--;
      blade.stun = 0.12;
      if (blade.hp <= 0) {
        if (f.kind === "player" && f.blades.length === 1) {
          blade.hp = 1;
          blade.stun = RULES.lastBladeStun;
        } else {
          f.blades = f.blades.filter((z) => z !== blade);
          broken = true;
          const pos = blade === ab ? ap : bp;
          this.impacts.push({
            x: pos.x,
            y: pos.y,
            life: 0.42,
            duration: 0.42,
            color: TIERS[blade.tier ?? f.tier],
            broken: true,
            seed: blade.id,
          });
        }
      }
    }
    this.impacts = this.impacts.slice(-32);
    this.sounds.push(broken ? "break" : "clash");
    this.sounds = this.sounds.slice(-16);
  }
  damage(target: Fighter, amount: number, critical = false) {
    if (target.invincible > 0 || target.hp <= 0) return;
    target.hp = Math.max(0, target.hp - amount);
    target.invincible =
      target.kind === "player" ? RULES.playerInvincible : 0.12;
    this.effect(
      target.x,
      target.y - 20,
      (critical ? "暴击 " : "") + Math.round(amount),
      critical ? "#ffe06e" : target.kind === "player" ? "#ff8a82" : "#ffffff",
    );
  }
  get unlockedDropTier() {
    return this.time < 60
      ? 0
      : this.time < 150
        ? 1
        : this.time < 300
          ? 2
          : this.time < 480
            ? 3
            : 4;
  }
  rollDropTier() {
    const weights = [50, 30, 14, 5, 1 + this.luck * 5];
    const unlocked = this.unlockedDropTier;
    for (let i = 1; i <= unlocked; i++) weights[i] *= 1 + this.luck;
    let roll =
      this.random() * weights.slice(0, unlocked + 1).reduce((a, b) => a + b, 0);
    for (let i = 0; i <= unlocked; i++) {
      roll -= weights[i];
      if (roll < 0) return i;
    }
    return unlocked;
  }
  spawnBladeDrop() {
    const angle = this.random() * Math.PI * 2,
      distance = 100 + this.random() * 140;
    const drop = {
      id: ++this.sequence,
      x: Math.max(
        45,
        Math.min(RULES.width - 45, this.player.x + Math.cos(angle) * distance),
      ),
      y: Math.max(
        45,
        Math.min(RULES.height - 45, this.player.y + Math.sin(angle) * distance),
      ),
      tier: this.rollDropTier(),
      life: 90,
    };
    this.bladeDrops.push(drop);
    this.bladeDrops = this.bladeDrops.slice(-20);
    return drop;
  }
  bladeDamage(b: Blade) {
    return this.player.damage * Math.pow(1.15, b.tier - this.player.tier);
  }
  collectBlade(drop: BladeDrop) {
    const p = this.player,
      tier = drop.tier;
    const blade = this.blade(Math.max(1, this.toughness + tier - p.tier), tier);
    let text = "飞刀 +1";
    if (p.blades.length < this.capacity) {
      p.blades.push(blade);
    } else {
      const weakest = p.blades.reduce((a, b) => (a.tier < b.tier ? a : b));
      if (tier > weakest.tier) {
        p.blades[p.blades.indexOf(weakest)] = blade;
        text = "高品质替换";
      } else {
        this.xp += 2;
        text = "刀阵已满 · 修为 +2";
      }
    }
    this.effect(p.x, p.y - 40, text, TIERS[tier]);
  }
  pause() {
    if (this.phase === "playing") {
      this.previous = this.phase;
      this.phase = "paused";
    } else if (this.phase === "paused") this.phase = "playing";
  }
  private levelUp() {
    if (
      this.xp < this.xpNeed ||
      this.phase !== "playing" ||
      this.time < this.nextUpgradeAt
    )
      return;
    this.xp -= this.xpNeed;
    this.xpNeed = Math.round(this.xpNeed * 1.22 + 6);
    this.level++;
    this.capacity = Math.min(RULES.maxBlades, this.capacity + 2);
    this.offer();
  }
  offer(equipment = false) {
    this.pendingEquipment = equipment;
    const pool = OPTIONS.filter(
      (c) =>
        (c.id !== "blade" || this.capacity < RULES.maxBlades) &&
        (c.id !== "tier" || this.player.tier < 4) &&
        (c.id !== "equipment" || (!this.equipment && this.level >= 3)) &&
        (c.id !== "luck" || this.luck < 0.6) &&
        (c.id !== "speed" || this.player.speed < 240) &&
        (c.id !== "spin" || this.player.spin < 6),
    );
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    this.choices = pool.slice(0, 3);
    if (equipment && !this.equipment)
      this.choices[0] = OPTIONS.find((c) => c.id === "equipment")!;
    this.phase = "upgrade";
  }
  choose(id: string) {
    if (this.phase !== "upgrade" || !this.choices.some((c) => c.id === id))
      return false;
    const p = this.player;
    if (id === "blade") {
      this.capacity = Math.min(RULES.maxBlades, this.capacity + 2);
      for (let i = 0; i < 2 && p.blades.length < this.capacity; i++)
        p.blades.push(this.blade(this.toughness, p.tier));
    }
    if (id === "damage") p.damage *= 1.25;
    if (id === "tough") {
      this.toughness++;
      for (const b of p.blades)
        b.hp = b.maxHp = Math.max(1, this.toughness + b.tier - p.tier);
    }
    if (id === "health") {
      p.maxHp += 25;
      p.hp = Math.min(p.maxHp, p.hp + 40);
    }
    if (id === "luck") this.luck = Math.min(0.75, this.luck + 0.1);
    if (id === "speed") {
      p.speed = Math.min(240, p.speed * 1.12);
      p.hp = Math.min(p.maxHp, p.hp + 15);
    }
    if (id === "tier") {
      p.tier = Math.min(4, p.tier + 1);
      this.toughness++;
      p.damage *= 1.15;
      for (const b of p.blades) {
        b.tier = Math.max(b.tier, p.tier);
        b.hp = b.maxHp = this.toughness + b.tier - p.tier;
      }
    }
    if (id === "spin") p.spin = Math.min(6, p.spin * 1.18);
    if (id === "equipment") {
      this.equipment = true;
      this.luck = Math.min(0.75, this.luck + 0.15);
    }
    this.upgradesChosen++;
    this.pendingEquipment = false;
    this.choices = [];
    this.nextUpgradeAt = this.time + 20;
    this.phase = "playing";
    this.effect(p.x, p.y - 40, "强化完成");
    return true;
  }
  // Relative drag has no velocity or target to chase after the finger stops.
  // Sweep in short segments so a fast swipe cannot skip enemy collision checks.
  drag(dx: number, dy: number) {
    if (
      this.phase !== "playing" ||
      !Number.isFinite(dx) ||
      !Number.isFinite(dy)
    )
      return;
    const scale = this.player.speed / 150;
    const x = Math.max(-RULES.width, Math.min(RULES.width, dx * scale));
    const y = Math.max(-RULES.height, Math.min(RULES.height, dy * scale));
    const steps = Math.ceil(Math.hypot(x, y) / 8);
    for (let i = 0; i < steps && this.phase === "playing"; i++) {
      this.movePlayer(x / steps, y / steps);
      this.step(0);
    }
  }
  // Sweep a circle against live enemy bodies and arena edges. Keep tangential
  // motion at contact, but never push an enemy or store a rebound velocity.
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
      if (dx < 0) consider((23 - p.x) / dx, 1, 0);
      if (dx > 0) consider((RULES.width - 23 - p.x) / dx, -1, 0);
      if (dy < 0) consider((30 - p.y) / dy, 0, 1);
      if (dy > 0) consider((RULES.height - 30 - p.y) / dy, 0, -1);
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const rx = p.x - e.x,
          ry = p.y - e.y;
        const radius = p.radius + e.radius;
        const b = rx * dx + ry * dy;
        if (b >= 0) continue;
        const c = rx * rx + ry * ry - radius * radius;
        const discriminant = b * b - length * length * c;
        if (discriminant < 0) continue;
        const t = (-b - Math.sqrt(discriminant)) / (length * length);
        const hx = rx + dx * t,
          hy = ry + dy * t;
        const normalLength = Math.hypot(hx, hy) || 1;
        consider(t, hx / normalLength, hy / normalLength);
      }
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
  tick(dt: number) {
    if (this.phase !== "playing" || !Number.isFinite(dt) || dt <= 0) return;
    // Preserve elapsed time at low FPS without taking large collision steps.
    // Long stalls/background resumes are bounded to avoid a catch-up teleport.
    const elapsed = Math.min(dt, 0.2);
    const steps = Math.ceil(elapsed / 0.02);
    for (let i = 0; i < steps && this.phase === "playing"; i++)
      this.step(elapsed / steps);
  }
  private step(dt: number) {
    this.time += dt;
    const p = this.player;
    for (const [key, expiry] of this.pairs)
      if (expiry < this.time - 1) this.pairs.delete(key);
    this.impacts = this.impacts.filter((e) => (e.life -= dt) > 0);
    this.effects = this.effects.filter((e) => (e.life -= dt) > 0);
    for (const e of this.effects) e.y -= dt * 30;
    const length = Math.hypot(this.input.x, this.input.y);
    if (length > 0) {
      this.movePlayer(
        (this.input.x / Math.max(1, length)) * p.speed * dt,
        (this.input.y / Math.max(1, length)) * p.speed * dt,
      );
    }
    p.x = Math.max(23, Math.min(RULES.width - 23, p.x));
    p.y = Math.max(30, Math.min(RULES.height - 30, p.y));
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
    for (const drop of this.bladeDrops) {
      drop.life -= dt;
      if (Math.hypot(drop.x - p.x, drop.y - p.y) < 27 && p.hp > 0) {
        this.collectBlade(drop);
        drop.life = 0;
      }
    }
    this.bladeDrops = this.bladeDrops.filter((d) => d.life > 0);
    this.spawnClock -= dt;
    if (this.spawnClock <= 0 && this.enemies.length >= 20) {
      const far = this.enemies.find(
        (e) => e.kind !== "boss" && Math.hypot(e.x - p.x, e.y - p.y) > 650,
      );
      if (far) this.enemies = this.enemies.filter((e) => e !== far);
    }
    if (this.spawnClock <= 0 && this.enemies.length < 20) {
      this.spawnClock = Math.max(0.7, 1.8 - this.time / 120);
      const roll = this.random();
      this.spawn(
        roll < 0.35
          ? "brawler"
          : roll < 0.55
            ? "runner"
            : roll < 0.7
              ? "guard"
              : "grunt",
      );
    }
    if (this.time >= this.eliteClock) {
      if (this.enemies.filter((e) => e.kind === "elite").length < 3) {
        if (this.enemies.length >= 20) {
          const ordinary = this.enemies.find(
            (e) => e.kind !== "elite" && e.kind !== "boss",
          );
          if (ordinary)
            this.enemies = this.enemies.filter((e) => e !== ordinary);
        }
        this.spawn("elite");
      }
      this.eliteClock = this.time + Math.max(12, 22 - this.time / 60);
    }
    if (!this.bossSpawned && this.time >= this.nextBossAt) {
      this.spawn("boss");
      this.effect(p.x, p.y - 90, "刀阵统领 · 来袭", "#ffb6a0");
    }
    for (const f of [p, ...this.enemies]) {
      this.arrange(f, dt);
      f.angle += f.spin * dt;
      f.invincible = Math.max(0, f.invincible - dt);
      for (const b of f.blades) {
        b.stun = Math.max(0, b.stun - dt);
        b.flash = Math.max(0, b.flash - dt);
      }
    }
    for (const e of this.enemies) {
      const dx = p.x - e.x,
        dy = p.y - e.y,
        d = Math.hypot(dx, dy) || 1;
      const stopAt = e.radius + p.radius + (e.blades.length ? 5 : 0.05);
      if (e.warn <= 0 && d < 650 && d > stopAt) {
        const step = Math.min(e.speed * dt, d - stopAt);
        e.x += (dx / d) * step;
        e.y += (dy / d) * step;
      }
      if (e.kind === "boss") {
        e.attack -= dt;
        if (e.attack <= 0 && e.warn <= 0) {
          e.warn = 1.25;
          e.attack = 6;
        } else if (e.warn > 0) {
          e.warn -= dt;
          if (e.warn <= 0 && d < 145) this.damage(p, 25);
        }
      }
      if (Math.hypot(p.x - e.x, p.y - e.y) <= e.radius + p.radius + 0.1)
        this.damage(p, e.damage);
      const pp = this.positions(p),
        ep = this.positions(e);
      for (const a of pp)
        for (const b of ep)
          if (Math.hypot(a.x - b.x, a.y - b.y) < RULES.bladeHitRadius * 2) {
            this.clash(p, a.b, e, b.b);
          }
      for (const a of pp)
        if (
          p.blades.includes(a.b) &&
          a.b.stun <= 0 &&
          Math.hypot(a.x - e.x, a.y - e.y) < e.radius + 12
        ) {
          const crit = this.random() < this.luck;
          this.damage(e, this.bladeDamage(a.b) * (crit ? 2 : 1), crit);
        }
      for (const b of ep)
        if (
          e.blades.includes(b.b) &&
          b.b.stun <= 0 &&
          Math.hypot(b.x - p.x, b.y - p.y) < p.radius + 12
        )
          this.damage(p, e.damage);
    }
    const dead = this.enemies.filter((e) => e.hp <= 0);
    for (const e of dead) {
      this.kills++;
      this.drops.push({
        x: e.x,
        y: e.y,
        xp: e.kind === "boss" ? 30 : e.kind === "elite" ? 12 : 3,
        shards: 0,
      });
      if (e.kind === "elite" || e.kind === "boss") {
        e.bladeReward.forEach((tier, i) => {
          const angle = e.angle + (i * Math.PI * 2) / e.bladeReward.length;
          this.absorbingBlades.push({
            id: ++this.sequence,
            x: e.x + Math.cos(angle) * e.orbit,
            y: e.y + Math.sin(angle) * e.orbit,
            tier,
            life: 8,
            absorb: true,
          });
        });
        this.absorbingBlades = this.absorbingBlades.slice(-160);
      }
      if (e.kind === "boss") {
        this.bossesDefeated++;
        this.nextBossAt = this.time + RULES.bossAt;
        this.effect(p.x, p.y - 70, "首领已败 · 继续生存", "#ffda78");
      }
    }
    this.enemies = this.enemies.filter((e) => e.hp > 0);
    for (const d of this.drops) {
      const distance = Math.hypot(d.x - p.x, d.y - p.y);
      if (distance < p.orbit + 60) {
        const step = Math.min(1, dt * 8);
        d.x += (p.x - d.x) * step;
        d.y += (p.y - d.y) * step;
      }
      if (distance < 22) {
        this.xp += d.xp;
        d.xp = 0;
        d.shards = 0;
      }
    }
    this.drops = this.drops.filter((d) => d.xp > 0 || d.shards > 0).slice(-256);
    if (p.hp <= 0) {
      this.phase = "lost";
      return;
    }
    if (this.pendingEquipment) {
      this.offer(true);
      return;
    }
    if (this.absorbingBlades.length === 0) this.levelUp();
  }
}
