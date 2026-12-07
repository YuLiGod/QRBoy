// Balance tables. Every tunable number of the combat simulation lives here.
import type { Choice, EnemyKind } from "./types.ts";

export const RULES = {
  width: 1260,
  height: 1800,
  viewWidth: 420,
  viewHeight: 760,
  topHUD: 83,
  bottomHUD: 723,
  /** First boss; later bosses follow `bossEvery` seconds after the previous one spawned. */
  bossAt: 90,
  bossEvery: 105,
  maxBlades: 40,
  bladeRadius: 71,
  bladeHitRadius: 12,
  bladePickupRadius: 120,
  clashCooldown: 0.28,
  lastBladeStun: 0.65,
  playerInvincible: 0.65,
  playerBaseSpeed: 162.624,
  playerBaseHp: 100,
  playerBaseDamage: 12,
  playerBaseSpin: 2.9,
  startBlades: 3,
  startCapacity: 8,
  /** Experience orbs start homing within this distance. */
  xpPickupRadius: 140,
  /** Minimum battle time between two card offers (prevents chained pop-ups). */
  upgradeGap: 1.2,
  /** Base gap between two blade hits on the same enemy. */
  enemyHitGap: 0.2,
  baseCrit: 0.05,
  /** Enemy blades touching the player deal this share of the owner's body damage. */
  enemyBladeDamage: 0.45,
  /** Every level-up raises max HP by this much (and heals it). */
  levelHp: 5,
  /** Ordinary enemies alive at once (elites/boss/summons are extra but bounded by hardCap). */
  hardCap: 44,
};

export const TIERS = ["#dce6ed", "#7bdf9c", "#69bdff", "#c797ff", "#ffd36c"];
export const BLADE_DAMAGE = [1, 1.1, 1.25, 1.4, 1.6];
export const BLADE_TOUGHNESS = [2, 2, 2, 3, 3];
/** Seconds after which each blade quality may drop from the road. */
export const TIER_UNLOCK = [0, 60, 150, 300, 480];

export interface EnemySpec {
  name: string;
  hp: number;
  speed: number;
  damage: number;
  radius: number;
  xp: number;
  /** Knock-back distance when hit by a blade. */
  push: number;
  /** Walk pause after a blade hit. */
  stagger: number;
}
export const ENEMIES: Record<EnemyKind, EnemySpec> = {
  grunt: { name: "喽啰", hp: 30, speed: 44, damage: 7, radius: 15, xp: 1, push: 14, stagger: 0.15 },
  runner: { name: "疾行鬼", hp: 16, speed: 80, damage: 5, radius: 13, xp: 1, push: 18, stagger: 0.2 },
  shield: { name: "盾卫", hp: 55, speed: 36, damage: 9, radius: 17, xp: 3, push: 8, stagger: 0.12 },
  bomber: { name: "爆符鬼", hp: 16, speed: 62, damage: 0, radius: 14, xp: 1, push: 16, stagger: 0.15 },
  splitter: { name: "裂魂", hp: 50, speed: 36, damage: 8, radius: 18, xp: 2, push: 12, stagger: 0.15 },
  splitling: { name: "碎魂", hp: 10, speed: 72, damage: 4, radius: 10, xp: 1, push: 18, stagger: 0.2 },
  caster: { name: "符师", hp: 28, speed: 42, damage: 5, radius: 14, xp: 3, push: 20, stagger: 0.2 },
  summoner: { name: "招魂师", hp: 60, speed: 30, damage: 6, radius: 17, xp: 5, push: 12, stagger: 0.15 },
  elite: { name: "精英", hp: 100, speed: 40, damage: 10, radius: 15, xp: 10, push: 8, stagger: 0.15 },
  boss: { name: "刀阵统领", hp: 600, speed: 34, damage: 15, radius: 27, xp: 30, push: 3, stagger: 0 },
};

/** Special behaviour numbers per enemy kind. */
export const BEHAVIOR = {
  shield: { arc: Math.PI / 3, blockedDamage: 0.3, turnRate: 1.2, blockPush: 12 },
  bomber: { igniteAt: 72, fuse: 0.8, fuseSpeed: 0.4, radius: 85, playerDamage: 22, enemyDamage: 45 },
  splitter: { pieces: 3 },
  caster: {
    keepMin: 170,
    keepMax: 250,
    cooldown: 3.6,
    warn: 0.8,
    speed: 135,
    damage: 9,
    radius: 8,
    life: 4,
    /** Share of casts that are ground sigils (unblockable, hit where the player stood). */
    sigilChance: 0.5,
    sigilRadius: 44,
    sigilWarn: 1.2,
    sigilDamage: 10,
  },
  summoner: { keep: 270, cooldown: 7, warn: 1.1, count: 3, maxMinions: 6, minionHp: 0.6 },
  elite: { dashWarn: 1, dashCooldown: 6, dashSpeed: 420, dashTime: 0.3, shotWarn: 0.85, shotCooldown: 4.5, shotSpeed: 110 },
  boss: {
    slamRadius: 145,
    slamDamage: 28,
    slamWarn: 1.25,
    slamCooldown: 6,
    phase2Speed: 1.35,
    phase2Cooldown: 4.2,
    volley: 12,
    volleySpeed: 120,
    volleyDamage: 10,
    /** Seconds alive before the boss enrages (faster, harder, attacks more often). */
    enrageAfter: 70,
    enrageSpeed: 1.8,
    enrageDamage: 1.5,
    enrageCooldown: 0.6,
    /** Enraged boss lunges at the player every few seconds. */
    lungeEvery: 3.2,
    lungeWarn: 0.5,
    lungeSpeed: 460,
    lungeTime: 0.35,
  },
};

/** Health multiplier for ordinary enemies at time t (seconds). */
export function hpScale(t: number) {
  return 1 + t / 70 + Math.pow(t / 280, 2);
}
/** Walk speed multiplier for ordinary enemies and elites: late monsters outrun a pure kiter. */
export function speedScale(t: number) {
  return 1 + t / 700;
}
/** Damage multiplier for enemies at time t. */
export function damageScale(t: number) {
  return 1 + t / 120 + Math.pow(t / 450, 2);
}
/** Experience needed to leave `level`. */
export function xpForLevel(level: number) {
  const n = level - 1;
  return Math.round(12 + n * 6 + n * n * 0.4);
}

export const HITSTOP = {
  crit: 0.03,
  bladeBreak: 0.05,
  elite: 0.04,
  boss: 0.015,
  /** A single freeze never exceeds this. */
  max: 0.06,
  /** Simulated seconds that must pass between two freezes. */
  gap: 0.25,
};

/** Card ranks cap at this. */
export const MAX_RANK = 4;
/** The eight ordinary upgrades; numbers per rank are in UPGRADE. */
export const OPTIONS: Choice[] = [
  { id: "blade", name: "添刃", desc: "刀阵容量与上限 +2，立得 2 把飞刀", icon: "阵" },
  { id: "damage", name: "淬刃", desc: "飞刀伤害 +27%", icon: "刃" },
  { id: "spin", name: "疾旋", desc: "刀阵转速 +15%", icon: "旋" },
  { id: "reach", name: "广域", desc: "刀圈半径 +10，击退 +35%", icon: "域" },
  { id: "knife", name: "飞刃", desc: "周期向最近的敌人射出飞刀", icon: "飞" },
  { id: "leech", name: "饮血", desc: "伤害吸血，每秒有上限", icon: "血" },
  { id: "health", name: "根骨", desc: "生命上限 +25，回血", icon: "元" },
  { id: "speed", name: "身法", desc: "移速、拾取范围、闪避提升", icon: "风" },
];
export const UPGRADE = {
  /** maxBonus: also raises the blade cap (40) per rank. */
  blade: { capacity: 2, blades: 2, maxBonus: 2 },
  damage: { perRank: 0.27 },
  spin: { perRank: 0.15 },
  reach: { radius: 10, push: 0.35 },
  /** Knives per volley and volley interval by rank (index 0 = rank 1). */
  knife: {
    count: [1, 2, 3, 4],
    interval: [1.2, 1.0, 0.85, 0.7],
    damage: 1.7,
    pierce: [2, 2, 3, 4],
    speed: 430,
    range: 380,
  },
  leech: { rate: 0.03, capPerSecond: 0.008 },
  health: { maxHp: 20, regen: 0.2 },
  /** dodge: chance per rank to ignore a hit entirely. */
  speed: { move: 0.1, pickup: 60, dodge: 0.1 },
};
/** Purple (every 5th level) and gold (every 10th) breakthrough cards. */
export const MILESTONE = { purpleHealth: 30, goldHealth: 45, healthCap: 120 };
export const ULTIMATES: Choice[] = [
  {
    id: "myriad",
    name: "万刃归宗",
    desc: "容量 +8 · 立得 8 把飞刀\n刀圈半径 +12\n单刀伤害 -10%",
    icon: "万",
  },
  {
    id: "breaker",
    name: "摧锋",
    desc: "击杀或碎敌刀后\n增伤 25% · 3秒\n受伤 +10%",
    icon: "破",
  },
  {
    id: "blood",
    name: "血战",
    desc: "半血伤害 +25%\n吸血上限 2.5%/秒\n受伤 +10%",
    icon: "煞",
  },
];
/** Ultimate numbers. */
export const ULT = {
  myriad: { capacity: 8, blades: 8, radius: 12, damage: 0.9 },
  breaker: { damage: 1.25, time: 3 },
  blood: { damage: 1.25, leechCap: 0.025 },
  /** breaker and blood: damage taken multiplier. */
  taken: 1.1,
};
/** Upgrade ids whose ranks unlock each ultimate (needs 4 ranks in total). */
export const ULTIMATE_PATHS: Record<string, string[]> = {
  myriad: ["blade", "spin", "damage"],
  breaker: ["reach", "knife", "speed"],
  blood: ["leech", "health", "damage"],
};
export const SUPPLIES: Choice[] = [
  { id: "supply-heal", name: "调息", desc: "恢复 25% 最大生命", icon: "息" },
  { id: "supply-blade", name: "补阵", desc: "获得三把当前可掉落飞刀", icon: "补" },
  { id: "supply-repair", name: "养刃", desc: "修复最残损的两把飞刀", icon: "养" },
];

/** Coins awarded for a run (also shown live as Game.coinsEarned). */
export function runCoins(time: number, kills: number, bosses: number, level: number) {
  return Math.floor(time / 15) + Math.floor(kills / 8) + bosses * 15 + level;
}
