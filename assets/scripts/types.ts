// Shared data shapes of the combat simulation. Type-only module: no runtime code.
export type Phase = "playing" | "upgrade" | "paused" | "lost";

/** Every actor kind. "guard" and "brawler" are legacy names: spawning them creates a "grunt". */
export type Kind =
  | "player"
  | "grunt"
  | "runner"
  | "guard"
  | "brawler"
  | "elite"
  | "boss"
  | "shield"
  | "bomber"
  | "splitter"
  | "splitling"
  | "caster"
  | "summoner";
export type EnemyKind = Exclude<Kind, "player" | "guard" | "brawler">;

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
  /** Blade quality of an armed enemy (colours its blades and its blade reward). */
  tier: number;
  blades: Blade[];
  bladeReward: number[];
  /** Player: invulnerability after a hit. Enemy: blade hit gap. */
  invincible: number;
  kind: Kind;
  eliteStyle?: "blade" | "dash" | "ranged";
  /** Locked attack direction (unit vector) while warning / dashing / casting. */
  aimX?: number;
  aimY?: number;
  dashTime?: number;
  /** Seconds until the next special attack. */
  attack: number;
  /** >0: telegraphing an attack (boss slam, elite dash/shot, caster bolt, summoner ritual). */
  warn: number;
  /** Knock-back pause: the enemy does not walk while >0. */
  stagger?: number;
  /** Hit flash for the renderer (≈0.1 s). */
  hitFlash?: number;
  /** shield: world-space angle of the shield (radians). */
  facing?: number;
  /** bomber: seconds until detonation while lit (>0 shows the warning). */
  fuse?: number;
  bossPhase?: 1 | 2;
  /** boss: enraged after staying alive too long. */
  enraged?: boolean;
  /** Seconds since spawn. */
  age?: number;
  /** Summoned minion: id of its summoner (minions dissolve with it). */
  owner?: number;
  /** Experience granted on death. */
  xp?: number;
  /** Boss: radius of the slam being telegraphed; 0 while telegraphing an orb volley. */
  slamRadius?: number;
  /** Enraged boss: >0 while telegraphing a lunge along aimX/aimY. */
  lungeWarn?: number;
  /** Enraged boss: seconds until the next lunge. */
  lungeClock?: number;
}

export interface Drop {
  x: number;
  y: number;
  xp: number;
  /** Locked on to the player; keeps homing even out of range. */
  absorb?: boolean;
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
/** Enemy shot. Player blades destroy it on contact. */
export interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  life: number;
  radius: number;
  kind: "dart" | "orb";
}
/** Ground strike telegraphed at a spot (caster sigil): dodge by moving away. */
export interface Hazard {
  x: number;
  y: number;
  radius: number;
  /** Seconds until it strikes. */
  warn: number;
  /** Total telegraph time (for drawing progress). */
  duration: number;
  damage: number;
}
/** Player flying knife (飞刃). */
export interface Knife {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  damage: number;
  pierce: number;
  hits: number[];
}
export interface Choice {
  id: string;
  name: string;
  desc: string;
  icon: string;
  /** Card rank line, e.g. "第 2 / 4 层" or "新功法". */
  rankText?: string;
}

export type GameEvent =
  | { type: "hit"; x: number; y: number; amount: number; crit: boolean; target: Kind }
  | { type: "kill"; x: number; y: number; kind: Kind }
  | { type: "bladeBreak"; x: number; y: number; tier: number; owner: "player" | "enemy" }
  | { type: "playerHurt"; amount: number; source?: string }
  | { type: "levelUp"; level: number }
  | { type: "bossSpawn" }
  | { type: "bossPhase" }
  | { type: "explode"; x: number; y: number; radius: number }
  | { type: "pickup"; tier: number }
  | { type: "wave"; name: string }
  | { type: "block"; x: number; y: number }
  | { type: "revive" };

/** Run modifiers bought with coins outside of a run (see meta.ts). */
export interface MetaBonus {
  maxHp: number;
  blades: number;
  damage: number;
  speed: number;
  xp: number;
  revives: number;
}
