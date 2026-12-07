// Rendering-independent world simulation. The 420 x 760 viewport follows the player.
export const RULES = {
  width: 1260,
  height: 1800,
  viewWidth: 420,
  viewHeight: 760,
  topHUD: 83,
  bottomHUD: 723,
  bossAt: 75,
  maxBlades: 40,
  bladeRadius: 71,
  bladeHitRadius: 12,
  bladePickupRadius: 120,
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
  eliteStyle?: "blade" | "dash" | "ranged";
  aimX?: number;
  aimY?: number;
  dashTime?: number;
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
export const OPTIONS: Choice[] = [
  { id: "damage", name: "淬刃", desc: "飞刀伤害 +12%", icon: "刃" },
  { id: "spin", name: "疾旋", desc: "刀阵转速 +10%", icon: "旋" },
  { id: "blade", name: "添刃", desc: "容量 +2，获得两把飞刀", icon: "阵" },
  { id: "pierce", name: "破锋", desc: "15% 概率额外损耗敌刀", icon: "锋" },
  { id: "guard", name: "护刃", desc: "10% 概率免除碰刀损耗", icon: "御" },
  { id: "crit", name: "会心", desc: "暴击率 +8%", icon: "决" },
  { id: "leech", name: "饮血", desc: "伤害吸血 +2%\n每秒上限 +1%", icon: "血" },
  { id: "health", name: "根骨", desc: "生命上限 +20，恢复 20", icon: "元" },
  { id: "speed", name: "身法", desc: "移动速度 +6%", icon: "风" },
  { id: "luck", name: "气运", desc: "稀有飞刀掉落权重 +25%", icon: "运" },
];
export const ULTIMATES: Choice[] = [
  {
    id: "myriad",
    name: "万刃归宗",
    desc: "容量 +8\n刀阵范围扩大\n单刀伤害 -15%",
    icon: "万",
  },
  {
    id: "breaker",
    name: "摧锋",
    desc: "碎敌刀后\n增伤 25% · 3秒\n受伤 +10%",
    icon: "破",
  },
  {
    id: "blood",
    name: "血战",
    desc: "半血伤害 +25%\n吸血上限 4%/秒\n受伤 +10%",
    icon: "煞",
  },
];
export const BLADE_DAMAGE = [1, 1.1, 1.25, 1.4, 1.6];
export const BLADE_TOUGHNESS = [2, 2, 2, 3, 3];
export class Game {
  phase: Phase = "playing";
  previous: Phase = "playing";
  time = 0;
  player: Fighter;
  enemies: Fighter[] = [];
  drops: Drop[] = [];
  bladeDrops: BladeDrop[] = [];
  absorbingBlades: BladeDrop[] = [];
  projectiles: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    damage: number;
    life: number;
  }[] = [];
  bladeDropClock = 3;
  effects: Effect[] = [];
  impacts: Impact[] = [];
  sounds: ("clash" | "break")[] = [];
  capacity = 8;
  toughness = 2; // Base white-blade durability; no upgrade raises this.
  ranks: Record<string, number> = {};
  ultimate = "";
  rerolls = 2;
  furyUntil = 0;
  healingPulse = 0;
  private healEvents: { time: number; amount: number }[] = [];
  private healText = 0;
  private healTextAt = 0;
  rank(id: string) {
    return this.ranks[id] || 0;
  }
  get critChance() {
    return 0.05 + this.rank("crit") * 0.08 + this.milestoneCrit;
  }
  get leechRate() {
    return this.rank("leech") * 0.02;
  }
  get leechCap() {
    return (
      this.player.maxHp *
      (this.ultimate === "blood" && this.player.hp < this.player.maxHp / 2
        ? 0.04
        : this.rank("leech") * 0.01)
    );
  }
  get upgrades() {
    return OPTIONS;
  }
  get buildName() {
    return ULTIMATES.find((c) => c.id === this.ultimate)?.name || "初入江湖";
  }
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
  eliteClock = 20;
  nextUpgradeAt = 18;
  private sequence = 0;
  private seed: number;
  private pairs = new Map<string, number>();

  obstacles: { x: number; y: number; radius: number }[] = [];
  private clearStone(f: { x: number; y: number; radius: number }) {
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
    for (let i = 0; i < 240 && this.obstacles.length < 30; i++) {
      const r = {
        x: 100 + this.random() * (RULES.width - 200),
        y: 100 + this.random() * (RULES.height - 200),
        radius: 24 + this.random() * 15,
      };
      if (Math.hypot(r.x - this.player.x, r.y - this.player.y) < 220) continue;
      if (
        this.obstacles.every(
          (o) => Math.hypot(o.x - r.x, o.y - r.y) > o.radius + r.radius + 130,
        )
      )
        this.obstacles.push(r);
    }
    this.spawn("brawler", this.player.x + 120, this.player.y);
    for (let i = 0; i < 4; i++) this.spawn(i % 3 === 0 ? "guard" : "grunt");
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
      this.player.blades.push(
        this.blade(BLADE_TOUGHNESS[this.player.tier], this.player.tier),
      );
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
        ? 540
        : kind === "elite"
          ? 100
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
    e.damage = kind === "boss" ? 15 : kind === "elite" ? 10 : 7;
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
    if (kind === "elite") {
      e.eliteStyle = (["blade", "dash", "ranged"] as const)[
        Math.floor(this.random() * 3)
      ];
      if (this.time < 90) e.eliteStyle = "blade";
      if (e.eliteStyle !== "blade") e.blades = e.blades.slice(0, 3);
      if (e.eliteStyle === "blade") e.hp = e.maxHp *= 0.85;
      e.attack = 2;
    }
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
    this.clearStone(e);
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
        radius:
          RULES.bladeRadius +
          Math.max(0, n - 3) * 3 +
          (this.ultimate === "myriad" ? 8 : 0),
      };
    const inner = Math.ceil(n / 2),
      outer = n - inner;
    const innerRadius =
      Math.min(94, 80 + (inner - 10) * 1.4) +
      (this.ultimate === "myriad" ? 8 : 0);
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
      const protectedBlade =
        f.kind === "player" && this.random() < this.rank("guard") * 0.1;
      if (!protectedBlade)
        blade.hp -=
          f.kind !== "player" && this.random() < this.rank("pierce") * 0.15
            ? 2
            : 1;
      blade.stun = 0.12;
      if (blade.hp <= 0) {
        if (f.kind === "player" && f.blades.length === 1) {
          blade.hp = 1;
          blade.stun = RULES.lastBladeStun;
        } else {
          f.blades = f.blades.filter((z) => z !== blade);
          broken = true;
          if (f.kind !== "player" && this.ultimate === "breaker")
            this.furyUntil = this.time + 3;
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
    if (target.invincible > 0 || target.hp <= 0) return 0;
    if (
      target.kind === "player" &&
      ["breaker", "blood"].includes(this.ultimate)
    )
      amount *= 1.1;
    const actual = Math.min(target.hp, amount);
    target.hp = Math.max(0, target.hp - amount);
    target.invincible =
      target.kind === "player"
        ? RULES.playerInvincible
        : 0.12 / (1 + this.rank("spin") * 0.1);
    this.effect(
      target.x,
      target.y - 20,
      (critical ? "暴击 " : "") + Math.round(amount),
      critical ? "#ffe06e" : target.kind === "player" ? "#ff8a82" : "#ffffff",
    );
    return actual;
  }
  hitEnemy(target: Fighter, amount: number, critical = false) {
    const actual = this.damage(target, amount, critical);
    if (!actual || this.player.hp <= 0 || !this.leechRate) return;
    this.healEvents = this.healEvents.filter((e) => e.time > this.time - 1);
    const used = this.healEvents.reduce((sum, e) => sum + e.amount, 0);
    const heal = Math.max(
      0,
      Math.min(
        actual * this.leechRate,
        this.leechCap - used,
        this.player.maxHp - this.player.hp,
      ),
    );
    if (heal > 0) {
      this.player.hp += heal;
      this.healEvents.push({ time: this.time, amount: heal });
      this.healText += heal;
      this.healingPulse = 0.35;
    }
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
    const weights = [50, 30, 14, 5, 1];
    const unlocked = this.unlockedDropTier;
    for (let i = 1; i <= unlocked; i++)
      weights[i] *= 1 + this.rank("luck") * 0.25;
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
    const blood =
      this.ultimate === "blood" && this.player.hp < this.player.maxHp / 2;
    return (
      (this.player.damage + 12 * this.milestonePower) *
      BLADE_DAMAGE[b.tier] *
      (this.ultimate === "myriad" ? 0.85 : 1) *
      (blood || this.furyUntil > this.time ? 1.25 : 1)
    );
  }
  collectBlade(drop: BladeDrop) {
    const p = this.player,
      tier = drop.tier;
    const blade = this.blade(BLADE_TOUGHNESS[tier], tier);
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
    this.capacity = Math.min(
      RULES.maxBlades + (this.ultimate === "myriad" ? 8 : 0),
      this.capacity + 2,
    );
    this.offer();
  }
  eligibleUltimates() {
    if (this.ultimate || this.level < 6) return [];
    const score = (ids: string[]) =>
      ids.reduce((sum, id) => sum + this.rank(id), 0);
    return ULTIMATES.filter((c) =>
      c.id === "myriad"
        ? score(["blade", "spin", "damage"]) >= 4
        : c.id === "breaker"
          ? score(["pierce", "crit", "guard"]) >= 4
          : this.rank("leech") > 0 && score(["leech", "health", "damage"]) >= 4,
    );
  }
  milestonePower = 0;
  milestoneHealth = 0;
  milestoneCrit = 0;
  get cardTier() {
    return this.level % 10 === 0
      ? "gold"
      : this.level % 5 === 0
        ? "purple"
        : "silver";
  }
  get cardColor() {
    return this.cardTier === "gold"
      ? "#f2cf79"
      : this.cardTier === "purple"
        ? "#d2afff"
        : "#d0dce2";
  }
  get cardTitle() {
    return this.cardTier === "gold"
      ? "金曜机缘 · 十境突破"
      : this.cardTier === "purple"
        ? "紫霄秘法 · 五境突破"
        : "银阶修习 · 境界提升";
  }
  offer() {
    if (this.cardTier !== "silver") {
      const gold = this.cardTier === "gold";
      this.choices = [
        {
          id: "great-damage",
          name: gold ? "天罡刀意" : "凝锋诀",
          desc: `伤害加成 +${Math.round(Math.min(0.9 - this.milestonePower, gold ? 0.3 : 0.18) * 100)}%\n另获 ${gold ? 5 : 3} 把飞刀\n机缘增伤上限 90%`,
          icon: "锋",
        },
        {
          id: "great-health",
          name: gold ? "金身养元" : "归元诀",
          desc: `生命上限 +${Math.min(140 - this.milestoneHealth, gold ? 60 : 35)}\n恢复 ${gold ? 60 : 35} 生命\n机缘加血上限 140`,
          icon: "元",
        },
        {
          id: "great-crit",
          name: gold ? "洞玄杀意" : "破妄诀",
          desc: `暴击率 +${Math.round(Math.min(0.2 - this.milestoneCrit, gold ? 0.12 : 0.08) * 100)}%\n另获 ${gold ? 5 : 3} 把飞刀\n机缘暴击上限 20%`,
          icon: "决",
        },
      ];
      const ultimates =
        this.cardTier === "gold" ? this.eligibleUltimates() : [];
      if (ultimates.length)
        this.choices[0] =
          ultimates[Math.floor(this.random() * ultimates.length)];
      this.phase = "upgrade";
      return;
    }
    const basic = ["blade", "damage", "health", "speed", "spin"];
    const pool = OPTIONS.filter(
      (c) =>
        this.rank(c.id) < 3 &&
        (c.id !== "blade" ||
          this.capacity <
            RULES.maxBlades + (this.ultimate === "myriad" ? 8 : 0)) &&
        (this.upgradesChosen >= 3 || basic.includes(c.id)),
    );
    const picked: Choice[] = [];
    while (pool.length && picked.length < 3) {
      const weights = pool.map((c) => 1 + (this.rank(c.id) > 0 ? 0.6 : 0));
      let roll = this.random() * weights.reduce((a, b) => a + b, 0),
        index = 0;
      while (index < weights.length - 1 && (roll -= weights[index]) >= 0)
        index++;
      picked.push(pool.splice(index, 1)[0]);
    }

    const supplies: Choice[] = [
      {
        id: "supply-heal",
        name: "调息",
        desc: "恢复 25% 最大生命",
        icon: "息",
      },
      {
        id: "supply-blade",
        name: "补阵",
        desc: "获得三把当前可掉落飞刀",
        icon: "补",
      },
      {
        id: "supply-repair",
        name: "养刃",
        desc: "修复最残损的两把飞刀",
        icon: "养",
      },
    ];
    for (const c of supplies) if (picked.length < 3) picked.push(c);
    this.choices = picked;
    this.phase = "upgrade";
  }
  reroll() {
    if (
      this.phase !== "upgrade" ||
      this.rerolls <= 0 ||
      this.cardTier !== "silver"
    )
      return false;
    this.rerolls--;
    this.offer();
    return true;
  }
  choose(id: string) {
    if (this.phase !== "upgrade" || !this.choices.some((c) => c.id === id))
      return false;
    if (id.startsWith("great-") && this.cardTier !== "silver") {
      const gold = this.cardTier === "gold",
        p = this.player;
      if (id === "great-damage")
        this.milestonePower = Math.min(
          0.9,
          this.milestonePower + (gold ? 0.3 : 0.18),
        );
      if (id === "great-crit")
        this.milestoneCrit = Math.min(
          0.2,
          this.milestoneCrit + (gold ? 0.12 : 0.08),
        );
      if (id === "great-health") {
        const add = Math.min(140 - this.milestoneHealth, gold ? 60 : 35);
        this.milestoneHealth += add;
        p.maxHp += add;
        p.hp = Math.min(p.maxHp, p.hp + (gold ? 60 : 35));
      }
      if (id !== "great-health")
        for (let i = 0; i < (gold ? 5 : 3); i++)
          this.collectBlade({
            id: ++this.sequence,
            x: p.x,
            y: p.y,
            tier: this.rollDropTier(),
            life: 0,
          });
      this.upgradesChosen++;
      this.choices = [];
      this.phase = "playing";
      this.nextUpgradeAt = this.time + 20;
      return true;
    }
    const p = this.player,
      ordinary = OPTIONS.some((c) => c.id === id),
      ultimate = ULTIMATES.some((c) => c.id === id);
    if (ordinary && this.rank(id) >= 3) return false;
    if (ultimate && !this.eligibleUltimates().some((c) => c.id === id))
      return false;
    if (
      !ordinary &&
      !ultimate &&
      !["supply-heal", "supply-blade", "supply-repair"].includes(id)
    )
      return false;
    if (ordinary) this.ranks[id] = this.rank(id) + 1;
    if (ultimate) {
      this.ultimate = id;
      if (id === "myriad") this.capacity = Math.min(48, this.capacity + 8);
    }
    if (id === "damage") p.damage = 12 * (1 + this.rank(id) * 0.12);
    if (id === "spin") p.spin = 2.9 * (1 + this.rank(id) * 0.1);
    if (id === "speed")
      p.speed = RULES.playerBaseSpeed * (1 + this.rank(id) * 0.06);
    if (id === "health") {
      p.maxHp += 20;
      p.hp = Math.min(p.maxHp, p.hp + 20);
    }
    if (id === "blade")
      this.capacity = Math.min(
        RULES.maxBlades + (this.ultimate === "myriad" ? 8 : 0),
        this.capacity + 2,
      );
    if (id === "blade" || id === "supply-blade")
      for (let i = 0; i < (id === "blade" ? 2 : 3); i++)
        this.collectBlade({
          id: ++this.sequence,
          x: p.x,
          y: p.y,
          tier: this.rollDropTier(),
          life: 0,
        });
    if (id === "supply-heal") p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.25);
    if (id === "supply-repair")
      [...p.blades]
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)
        .slice(0, 2)
        .forEach((b) => (b.hp = b.maxHp));
    this.upgradesChosen++;
    this.choices = [];
    this.nextUpgradeAt = this.time + 20;
    this.phase = "playing";
    this.effect(p.x, p.y - 40, ultimate ? "绝技领悟" : "强化完成");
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
      for (const e of [
        ...this.enemies,
        ...this.obstacles.map((r) => ({ ...r, hp: 1 })),
      ]) {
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
    this.healingPulse = Math.max(0, this.healingPulse - dt);
    if (this.healText > 0 && this.time >= this.healTextAt) {
      this.effect(
        this.player.x,
        this.player.y - 55,
        "+" + this.healText.toFixed(1),
        "#e9b5b4",
      );
      this.healText = 0;
      this.healTextAt = this.time + 0.5;
    }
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
      if (drop.life <= 0) continue;
      const dx = p.x - drop.x,
        dy = p.y - drop.y,
        distance = Math.hypot(dx, dy);
      if (
        !drop.absorb &&
        distance <= Math.max(RULES.bladePickupRadius, p.orbit + 28)
      ) {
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
    this.spawnClock -= dt;
    if (this.spawnClock <= 0 && this.enemies.length >= 20) {
      const far = this.enemies.find(
        (e) => e.kind !== "boss" && Math.hypot(e.x - p.x, e.y - p.y) > 650,
      );
      if (far) this.enemies = this.enemies.filter((e) => e !== far);
    }
    if (this.spawnClock <= 0 && this.enemies.length < 20) {
      this.spawnClock = Math.max(0.9, 2.2 - this.time / 180);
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
      if (
        this.enemies.filter((e) => e.kind === "elite").length <
        (this.time < 180 ? 2 : 3)
      ) {
        if (this.enemies.length >= 20) {
          const ordinary = this.enemies.find(
            (e) => e.kind !== "elite" && e.kind !== "boss",
          );
          if (ordinary)
            this.enemies = this.enemies.filter((e) => e !== ordinary);
        }
        this.spawn("elite");
      }
      this.eliteClock = this.time + Math.max(18, 28 - this.time / 90);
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
      const stopAt =
        e.eliteStyle === "ranged"
          ? 180
          : e.radius + p.radius + (e.blades.length ? 5 : 0.05);
      if (e.warn <= 0 && d < 650 && d > stopAt) {
        const step = Math.min(e.speed * dt, d - stopAt);
        let vx = dx / d,
          vy = dy / d;
        // Steer around isolated stones rather than getting stuck pushing into them.
        for (const r of this.obstacles) {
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
        e.x += vx * step;
        e.y += vy * step;
        this.clearStone(e);
      }
      if (e.kind === "elite" && e.eliteStyle !== "blade") {
        e.attack -= dt;
        if (e.warn > 0) {
          e.warn -= dt;
          if (e.warn <= 0) {
            if (e.eliteStyle === "dash") e.dashTime = 0.3;
            else {
              this.projectiles.push({
                x: e.x,
                y: e.y,
                vx: (e.aimX || 0) * 110,
                vy: (e.aimY || 0) * 110,
                damage: e.damage,
                life: 4,
              });
              this.projectiles = this.projectiles.slice(-32);
            }
          }
        } else if (e.attack <= 0 && d < 500) {
          e.warn = e.eliteStyle === "dash" ? 1 : 0.85;
          e.attack = e.eliteStyle === "dash" ? 6 : 4.5;
          e.aimX = dx / d;
          e.aimY = dy / d;
        }
        if ((e.dashTime || 0) > 0) {
          const step = Math.min(dt, e.dashTime!) * 420;
          e.dashTime = Math.max(0, e.dashTime! - dt);
          e.x = Math.max(
            30,
            Math.min(RULES.width - 30, e.x + (e.aimX || 0) * step),
          );
          e.y = Math.max(
            30,
            Math.min(RULES.height - 30, e.y + (e.aimY || 0) * step),
          );
          this.clearStone(e);
          if (Math.hypot(p.x - e.x, p.y - e.y) < p.radius + e.radius + 5)
            this.damage(p, e.damage * 1.25);
        }
      }
      if (e.kind === "boss") {
        e.attack -= dt;
        if (e.attack <= 0 && e.warn <= 0) {
          e.warn = 1.25;
          e.attack = 6;
        } else if (e.warn > 0) {
          e.warn -= dt;
          if (e.warn <= 0 && d < 145) this.damage(p, 20);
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
          const crit = this.random() < this.critChance;
          this.hitEnemy(e, this.bladeDamage(a.b) * (crit ? 2 : 1), crit);
        }
      for (const b of ep)
        if (
          e.blades.includes(b.b) &&
          b.b.stun <= 0 &&
          Math.hypot(b.x - p.x, b.y - p.y) < p.radius + 12
        )
          this.damage(p, e.damage);
    }
    for (const shot of this.projectiles) {
      shot.life -= dt;
      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;
      if (Math.hypot(shot.x - p.x, shot.y - p.y) < p.radius + 6) {
        this.damage(p, shot.damage);
        shot.life = 0;
      }
    }
    this.projectiles = this.projectiles.filter((s) => s.life > 0);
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
    if (this.absorbingBlades.length === 0) this.levelUp();
  }
}
