// Level-up cards: ordinary upgrades, milestone (purple/gold) cards, ultimates, supplies.
import { RULES, OPTIONS, ULTIMATES, ULTIMATE_PATHS, SUPPLIES, UPGRADE, MAX_RANK, MILESTONE, ULT } from "./config.ts";
import type { Game } from "./core.ts";
import type { Choice } from "./types.ts";

const pct = (v: number) => `${Math.round(v * 100)}%`;
const one = (v: number) => (Math.round(v * 10) / 10).toString();

/** Card text with the actual current → next numbers. */
export function describe(g: Game, id: string): Choice {
  const base = OPTIONS.find((c) => c.id === id)!;
  const r = g.rank(id),
    p = g.player;
  let desc = base.desc;
  switch (id) {
    case "blade":
      desc = `刀阵容量 ${g.capacity} → ${Math.min(g.maxCapacity + UPGRADE.blade.maxBonus, g.capacity + UPGRADE.blade.capacity)}\n容量上限 ${g.maxCapacity} → ${g.maxCapacity + UPGRADE.blade.maxBonus}\n立得 ${UPGRADE.blade.blades} 把飞刀`;
      break;
    case "damage": {
      const now = g.bladeDamage({ tier: 0 });
      const next = now + (RULES.playerBaseDamage * UPGRADE.damage.perRank * now) / (p.damage + RULES.playerBaseDamage * g.milestonePower);
      desc = `白刀单击 ${one(now)} → ${one(next)}\n(+${pct(UPGRADE.damage.perRank)})`;
      break;
    }
    case "spin":
      desc = `转速 +${pct(r * UPGRADE.spin.perRank)} → +${pct((r + 1) * UPGRADE.spin.perRank)}\n同一敌人出手更密`;
      break;
    case "reach":
      desc = `刀圈半径 +${r * UPGRADE.reach.radius} → +${(r + 1) * UPGRADE.reach.radius}\n击退 +${pct(r * UPGRADE.reach.push)} → +${pct((r + 1) * UPGRADE.reach.push)}`;
      break;
    case "knife": {
      const k = UPGRADE.knife,
        dmg = one(g.bladeDamage({ tier: 0 }) * k.damage);
      desc =
        r === 0
          ? `每 ${k.interval[0]} 秒向最近敌人\n射出 ${k.count[0]} 把飞刀 · 伤害 ${dmg}`
          : `每 ${k.interval[r - 1]}秒 ${k.count[r - 1]} 把 → 每 ${k.interval[r]}秒 ${k.count[r]} 把\n穿透 ${k.pierce[r - 1]} → ${k.pierce[r]} · 伤害 ${dmg}`;
      break;
    }
    case "leech":
      desc = `吸血 ${pct(r * UPGRADE.leech.rate)} → ${pct((r + 1) * UPGRADE.leech.rate)}\n每秒上限 ${one(p.maxHp * r * UPGRADE.leech.capPerSecond)} → ${one(p.maxHp * (r + 1) * UPGRADE.leech.capPerSecond)} 点`;
      break;
    case "health":
      desc = `生命上限 ${Math.round(p.maxHp)} → ${Math.round(p.maxHp + UPGRADE.health.maxHp)}\n每秒回血 ${one(r * UPGRADE.health.regen)} → ${one((r + 1) * UPGRADE.health.regen)}`;
      break;
    case "speed": {
      const s = UPGRADE.speed;
      desc = `移速 +${pct(r * s.move)} → +${pct((r + 1) * s.move)}\n闪避 ${pct(r * s.dodge)} → ${pct((r + 1) * s.dodge)}\n拾取范围 ${g.xpPickupRadius} → ${g.xpPickupRadius + s.pickup}`;
      break;
    }
  }
  return { ...base, desc, rankText: r === 0 ? "新功法" : `第 ${r} → ${r + 1} / ${MAX_RANK} 层` };
}

export function ultimatesFor(g: Game) {
  if (g.ultimate || g.level < 6) return [];
  const score = (ids: string[]) => ids.reduce((sum, id) => sum + g.rank(id), 0);
  return ULTIMATES.filter(
    (c) => score(ULTIMATE_PATHS[c.id]) >= 4 && (c.id !== "blood" || g.rank("leech") > 0),
  );
}

function milestoneCards(g: Game): Choice[] {
  const gold = g.cardTier === "gold";
  const cards: Choice[] = [
    {
      id: "great-damage",
      name: gold ? "天罡刀意" : "凝锋诀",
      desc: `伤害加成 +${Math.round(Math.min(0.9 - g.milestonePower, gold ? 0.3 : 0.18) * 100)}%\n另获 ${gold ? 5 : 3} 把飞刀\n机缘增伤上限 90%`,
      icon: "锋",
    },
    {
      id: "great-health",
      name: gold ? "金身养元" : "归元诀",
      desc: `生命上限 +${Math.min(MILESTONE.healthCap - g.milestoneHealth, gold ? MILESTONE.goldHealth : MILESTONE.purpleHealth)}\n恢复 ${gold ? MILESTONE.goldHealth : MILESTONE.purpleHealth} 生命\n机缘加血上限 ${MILESTONE.healthCap}`,
      icon: "元",
    },
    {
      id: "great-crit",
      name: gold ? "洞玄杀意" : "破妄诀",
      desc: `暴击率 +${Math.round(Math.min(0.2 - g.milestoneCrit, gold ? 0.12 : 0.08) * 100)}%\n另获 ${gold ? 5 : 3} 把飞刀\n机缘暴击上限 20%`,
      icon: "决",
    },
  ];
  const ultimates = gold ? ultimatesFor(g) : [];
  if (ultimates.length) cards[0] = ultimates[Math.floor(g.random() * ultimates.length)];
  return cards;
}

export function offerCards(g: Game) {
  g.phase = "upgrade";
  if (g.cardTier !== "silver") {
    g.choices = milestoneCards(g);
    return;
  }
  const pool = OPTIONS.filter((c) => g.rank(c.id) < MAX_RANK);
  const picked: Choice[] = [];
  while (pool.length && picked.length < 3) {
    const weights = pool.map((c) => 1 + (g.rank(c.id) > 0 ? 0.6 : 0));
    let roll = g.random() * weights.reduce((a, b) => a + b, 0),
      index = 0;
    while (index < weights.length - 1 && (roll -= weights[index]) >= 0) index++;
    picked.push(describe(g, pool.splice(index, 1)[0].id));
  }
  for (const c of SUPPLIES) if (picked.length < 3) picked.push(c);
  g.choices = picked;
}

function grantBlades(g: Game, count: number) {
  for (let i = 0; i < count; i++) g.collectBlade({ tier: g.rollDropTier() });
}

/** Apply a card. Returns false when the id is not currently legal. */
export function chooseCard(g: Game, id: string) {
  const p = g.player;
  if (id.startsWith("great-")) {
    if (g.cardTier === "silver") return false;
    const gold = g.cardTier === "gold";
    if (id === "great-damage") g.milestonePower = Math.min(0.9, g.milestonePower + (gold ? 0.3 : 0.18));
    else if (id === "great-crit") g.milestoneCrit = Math.min(0.2, g.milestoneCrit + (gold ? 0.12 : 0.08));
    else if (id === "great-health") {
      const heal = gold ? MILESTONE.goldHealth : MILESTONE.purpleHealth;
      const add = Math.min(MILESTONE.healthCap - g.milestoneHealth, heal);
      g.milestoneHealth += add;
      p.maxHp += add;
      p.hp = Math.min(p.maxHp, p.hp + heal);
    } else return false;
    if (id !== "great-health") grantBlades(g, gold ? 5 : 3);
    return true;
  }
  const ordinary = OPTIONS.some((c) => c.id === id),
    ultimate = ULTIMATES.some((c) => c.id === id);
  if (ordinary && g.rank(id) >= MAX_RANK) return false;
  if (ultimate && !ultimatesFor(g).some((c) => c.id === id)) return false;
  if (!ordinary && !ultimate && !SUPPLIES.some((c) => c.id === id)) return false;
  if (ordinary) g.ranks[id] = g.rank(id) + 1;
  if (ultimate) {
    g.ultimate = id;
    if (id === "myriad") {
      g.capacity = Math.min(g.maxCapacity, g.capacity + ULT.myriad.capacity);
      grantBlades(g, ULT.myriad.blades);
    }
  }
  if (id === "health") {
    p.maxHp += UPGRADE.health.maxHp;
    p.hp = Math.min(p.maxHp, p.hp + UPGRADE.health.maxHp);
  }
  if (id === "blade") {
    g.capacity = Math.min(g.maxCapacity, g.capacity + UPGRADE.blade.capacity);
    grantBlades(g, UPGRADE.blade.blades);
  }
  if (id === "knife") g.knifeClock = Math.min(g.knifeClock, 0.3);
  if (id === "supply-blade") grantBlades(g, 3);
  if (id === "supply-heal") p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.25);
  if (id === "supply-repair")
    [...p.blades]
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)
      .slice(0, 2)
      .forEach((b) => (b.hp = b.maxHp));
  g.refreshStats();
  g.effect(p.x, p.y - 40, ultimate ? "绝技领悟" : "强化完成");
  return true;
}
