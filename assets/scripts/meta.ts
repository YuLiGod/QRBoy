// Out-of-run progression: coins, best record and talents. Pure logic, no storage
// (the platform layer persists MetaState as JSON).
import { runCoins } from "./config.ts";
import type { MetaBonus } from "./types.ts";

export type { MetaBonus } from "./types.ts";

export interface MetaState {
  coins: number;
  best: { time: number; kills: number; level: number };
  talents: Record<string, number>;
}

export interface Talent {
  id: string;
  name: string;
  desc: string;
  max: number;
  /** Price of the next level when the talent is at `lv`. */
  cost: (lv: number) => number;
  apply: (bonus: MetaBonus, lv: number) => void;
}

export const TALENTS: Talent[] = [
  {
    id: "vitality",
    name: "体魄",
    desc: "初始生命 +12 / 级",
    max: 5,
    cost: (lv) => 30 + lv * 30,
    apply: (b, lv) => (b.maxHp += lv * 12),
  },
  {
    id: "sheath",
    name: "刀匣",
    desc: "开局多带 1 把飞刀 / 级",
    max: 3,
    cost: (lv) => 60 + lv * 60,
    apply: (b, lv) => (b.blades += lv),
  },
  {
    id: "edge",
    name: "锋芒",
    desc: "飞刀伤害 +5% / 级",
    max: 5,
    cost: (lv) => 40 + lv * 35,
    apply: (b, lv) => (b.damage += lv * 0.05),
  },
  {
    id: "stride",
    name: "轻功",
    desc: "移动速度 +4% / 级",
    max: 4,
    cost: (lv) => 35 + lv * 35,
    apply: (b, lv) => (b.speed += lv * 0.04),
  },
  {
    id: "insight",
    name: "悟性",
    desc: "修为获取 +8% / 级",
    max: 5,
    cost: (lv) => 40 + lv * 40,
    apply: (b, lv) => (b.xp += lv * 0.08),
  },
  {
    id: "rebirth",
    name: "还魂",
    desc: "每局可复活一次（半血）",
    max: 1,
    cost: () => 400,
    apply: (b, lv) => (b.revives += lv),
  },
];

export function defaultMeta(): MetaState {
  return { coins: 0, best: { time: 0, kills: 0, level: 1 }, talents: {} };
}

/** Repair a loaded (possibly old or tampered) save. */
export function normalizeMeta(raw: unknown): MetaState {
  const m = defaultMeta();
  if (!raw || typeof raw !== "object") return m;
  const r = raw as Partial<MetaState>;
  const num = (v: unknown, min = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.max(min, v) : min);
  m.coins = Math.floor(num(r.coins));
  if (r.best && typeof r.best === "object")
    m.best = { time: num(r.best.time), kills: Math.floor(num(r.best.kills)), level: Math.floor(num(r.best.level, 1)) };
  for (const t of TALENTS) {
    const lv = Math.floor(num(r.talents?.[t.id]));
    if (lv) m.talents[t.id] = Math.min(t.max, lv);
  }
  return m;
}

export function talentLevel(m: MetaState, id: string) {
  return m.talents[id] || 0;
}

/** Price of the next level, or null when maxed / unknown. */
export function talentCost(m: MetaState, id: string) {
  const t = TALENTS.find((x) => x.id === id);
  if (!t) return null;
  const lv = talentLevel(m, id);
  return lv >= t.max ? null : t.cost(lv);
}

export function metaBonus(m: MetaState): MetaBonus {
  const bonus: MetaBonus = { maxHp: 0, blades: 0, damage: 0, speed: 0, xp: 0, revives: 0 };
  for (const t of TALENTS) {
    const lv = Math.min(t.max, talentLevel(m, t.id));
    if (lv > 0) t.apply(bonus, lv);
  }
  return bonus;
}

export function buyTalent(m: MetaState, id: string) {
  const cost = talentCost(m, id);
  if (cost === null || m.coins < cost) return false;
  m.coins -= cost;
  m.talents[id] = talentLevel(m, id) + 1;
  return true;
}

/** Bank the coins of a finished run and update the best record (longest survival wins). */
export function settleRun(
  m: MetaState,
  g: { time: number; kills: number; level: number; bossesDefeated: number },
) {
  const coins = runCoins(g.time, g.kills, g.bossesDefeated, g.level);
  m.coins += coins;
  const newBest = g.time > m.best.time;
  if (newBest) m.best = { time: g.time, kills: g.kills, level: g.level };
  return { coins, newBest };
}
