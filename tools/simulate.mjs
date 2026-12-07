// Headless balance simulator. Plays the compiled core (dist/) with scripted AIs.
//
//   npm run build:preview && node tools/simulate.mjs [options]
//     --n 16                 seeds per group (default 16)
//     --max 900              run length cap in seconds (default 900)
//     --ai idle,kite,hunt    movement AIs
//     --policy random,tank,dps,utility   card policies (also focus:<id>, list:<id>+<id>…)
//     --curve                also print the XP curve of an invulnerable hunter
//     --json                 machine-readable output
//     --core <url>           another compiled core.js (e.g. an older build for before/after)
//
// Imported by tests/balance.test.mjs (runOne / summarize), so it only runs
// its CLI when executed directly.
import { pathToFileURL } from "node:url";

const here = new URL("../dist/assets/scripts/core.js", import.meta.url);

export const POLICIES = {
  // Survival picks.
  tank: ["health", "leech", "blood", "great-health", "supply-heal"],
  // Damage picks.
  dps: ["damage", "spin", "blade", "myriad", "great-damage", "great-crit"],
  // Utility / behaviour picks.
  utility: ["knife", "reach", "speed", "breaker", "great-crit"],
  random: [],
};

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 4294967296;
  };
}

export function pick(g, policy, rand) {
  // "focus:<id>" always takes that upgrade first (to compare single cards).
  // "list:a+b+c" is a custom priority list.
  const order = policy.startsWith("focus:")
    ? [policy.slice(6)]
    : policy.startsWith("list:")
      ? policy.slice(5).split("+")
      : POLICIES[policy] || [];
  for (const id of order) if (g.choices.some((c) => c.id === id)) return id;
  return g.choices[Math.floor(rand() * g.choices.length)].id;
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Threat avoidance shared by the moving AIs: bombers, boss slams, dashes, shots. */
function dodge(g, p) {
  let x = 0,
    y = 0,
    urgent = false;
  const away = (sx, sy, weight) => {
    const dx = p.x - sx,
      dy = p.y - sy,
      d = Math.hypot(dx, dy) || 1;
    x += (dx / d) * weight;
    y += (dy / d) * weight;
  };
  for (const e of g.enemies) {
    const d = dist(e, p);
    if (e.kind === "bomber" && e.fuse !== undefined && d < 140) {
      away(e.x, e.y, 4);
      urgent = true;
    }
    if (e.kind === "boss" && e.warn > 0 && e.slamRadius && d < e.slamRadius + 45) {
      away(e.x, e.y, 6);
      urgent = true;
    }
    const charging =
      (e.kind === "elite" && e.eliteStyle === "dash" && (e.warn > 0 || e.dashTime > 0) && d < 220) ||
      (e.kind === "boss" && (e.lungeWarn > 0 || e.dashTime > 0) && d < 320);
    if (charging) {
      // Step sideways out of the charge line.
      const side = (p.x - e.x) * (e.aimY || 0) - (p.y - e.y) * (e.aimX || 0) >= 0 ? 1 : -1;
      x += -(e.aimY || 0) * side * 3;
      y += (e.aimX || 0) * side * 3;
      urgent = true;
    }
  }
  for (const h of g.hazards || []) {
    if (dist(h, p) < h.radius + 20) {
      // Standing on the centre: pick a side (away from the arena centre).
      if (dist(h, p) < 2) away(h.x + (p.x > 630 ? -1 : 1), h.y + (p.y > 900 ? -1 : 1), 3);
      else away(h.x, h.y, 3);
      urgent = true;
    }
  }
  for (const s of g.projectiles) {
    const d = dist(s, p);
    const closing = (p.x - s.x) * s.vx + (p.y - s.y) * s.vy > 0;
    if (d < 110 && closing) {
      const side = (p.x - s.x) * s.vy - (p.y - s.y) * s.vx >= 0 ? 1 : -1;
      const v = Math.hypot(s.vx, s.vy) || 1;
      x += (-s.vy / v) * side * 1.5;
      y += (s.vx / v) * side * 1.5;
    }
  }
  return { x, y, urgent };
}

export function steer(g, ai) {
  const p = g.player;
  if (ai === "idle") return { x: 0, y: 0 };
  const threat = dodge(g, p);
  if (threat.urgent) return threat;
  let x = threat.x,
    y = threat.y;
  if (ai === "kite") {
    for (const e of g.enemies) {
      const dx = p.x - e.x,
        dy = p.y - e.y,
        d = Math.hypot(dx, dy) || 1;
      if (d < 200) {
        const w = ((200 - d) / 200) * (e.kind === "boss" ? 3 : 1);
        x += (dx / d) * w;
        y += (dy / d) * w;
      }
    }
    const drop = [...g.bladeDrops].sort((a, b) => dist(a, p) - dist(b, p))[0];
    if (drop) {
      const d = dist(drop, p) || 1;
      x += ((drop.x - p.x) / d) * 0.6;
      y += ((drop.y - p.y) / d) * 0.6;
    }
    x += (630 - p.x) / 2000;
    y += (900 - p.y) / 2000;
    return { x, y };
  }
  // hunt: engage the most valuable nearby target, keep it inside the blade ring,
  // but stand off armed enemies until their blades are broken by clashes.
  const score = (e) =>
    dist(e, p) -
    (e.kind === "summoner" ? 220 : e.kind === "caster" ? 120 : 0) +
    (e.kind === "bomber" ? 150 : 0) +
    (e.kind === "boss" && e.blades.length > 3 ? 80 : 0);
  const target = [...g.enemies].filter((e) => !(e.kind === "bomber" && e.fuse !== undefined)).sort((a, b) => score(a) - score(b))[0];
  // Refill the ring: collect nearby road blades when not already in a fight.
  const drop = p.blades.length < g.capacity && [...g.bladeDrops].filter((d) => dist(d, p) < 300).sort((a, b) => dist(a, p) - dist(b, p))[0];
  if (drop && (!target || dist(target, p) > p.orbit * 0.8)) {
    const d = dist(drop, p) || 1;
    x += (drop.x - p.x) / d;
    y += (drop.y - p.y) / d;
  } else if (target) {
    const dx = target.x - p.x,
      dy = target.y - p.y,
      d = Math.hypot(dx, dy) || 1;
    const want = Math.max(p.orbit * 0.55, target.blades.length ? target.orbit + p.radius + 16 : 0);
    let fx = d > want ? dx / d : (-dx / d) * 0.6,
      fy = d > want ? dy / d : (-dy / d) * 0.6;
    if (target.kind === "shield" && d < p.orbit + 60) {
      // Circle around to the unshielded side.
      fx = -dy / d + (dx / d) * 0.3;
      fy = dx / d + (dy / d) * 0.3;
    }
    x += fx;
    y += fy;
    // Do not dive into a crowd at low health.
    if (p.hp < p.maxHp * 0.35) {
      let cx = 0,
        cy = 0;
      for (const e of g.enemies)
        if (dist(e, p) < 120) {
          cx += p.x - e.x;
          cy += p.y - e.y;
        }
      const c = Math.hypot(cx, cy);
      if (c) {
        x += (cx / c) * 1.5;
        y += (cy / c) * 1.5;
      }
    }
  } else {
    const drop = [...g.bladeDrops].sort((a, b) => dist(a, p) - dist(b, p))[0];
    if (drop) {
      x += drop.x - p.x;
      y += drop.y - p.y;
    }
  }
  return { x, y };
}

/**
 * One run. Returns survival time, level, kills, bosses and level timings.
 * `god` keeps the player at full health (to measure the XP curve).
 */
export function runOne(Game, { seed = 1, ai = "hunt", policy = "random", max = 900, god = false, meta } = {}) {
  const g = new Game(seed, meta);
  const rand = rng(seed * 7919 + policy.length);
  const levels = [];
  const marks = {};
  let frame = 0;
  while (g.phase !== "lost" && g.time < max) {
    if (g.phase === "upgrade") {
      g.choose(pick(g, policy, rand));
      levels.push(Math.round(g.time));
      continue;
    }
    if (frame++ % 3 === 0) {
      const s = steer(g, ai);
      const l = Math.hypot(s.x, s.y);
      g.input = l > 0.001 ? { x: s.x / l, y: s.y / l } : { x: 0, y: 0 };
    }
    if (g.events) g.events.length = 0; // nobody renders: drop events
    g.tick(1 / 30);
    if (god) g.player.hp = g.player.maxHp;
    for (const m of [60, 180, 300, 600, 900]) if (marks[m] === undefined && g.time >= m) marks[m] = g.level;
  }
  return {
    seed,
    ai,
    policy,
    time: Math.round(g.time),
    level: g.level,
    kills: g.kills,
    bosses: g.bossesDefeated,
    blades: g.player.blades.length,
    lv2: levels[0] ?? null,
    levelAt: marks,
    ranks: { ...g.ranks },
    ultimate: g.ultimate,
    cause: g.phase === "lost" ? g.hurtSource : "",
  };
}

export const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0;
};

export function summarize(runs) {
  const times = runs.map((r) => r.time);
  const mean = (f) => runs.reduce((s, r) => s + f(r), 0) / runs.length;
  return {
    median: median(times),
    min: Math.min(...times),
    max: Math.max(...times),
    full: runs.filter((r) => r.time >= 900).length,
    level: mean((r) => r.level),
    kills: mean((r) => r.kills),
    bosses: mean((r) => r.bosses),
    lv2: median(runs.map((r) => r.lv2 ?? 999)),
    lv180: median(runs.map((r) => r.levelAt[180] ?? r.level)),
    causes: runs.reduce((m, r) => (r.cause && (m[r.cause] = (m[r.cause] || 0) + 1), m), {}),
  };
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (name, fallback) => {
    const i = args.indexOf("--" + name);
    return i >= 0 ? args[i + 1] : fallback;
  };
  const { Game } = await import(opt("core", here.href));
  const n = +opt("n", 16),
    max = +opt("max", 900);
  const ais = opt("ai", "idle,kite,hunt").split(",");
  const policies = opt("policy", "random,tank,dps,utility").split(",");
  const json = args.includes("--json");
  const out = [];
  for (const ai of ais)
    for (const policy of ai === "idle" ? ["random"] : policies) {
      const runs = Array.from({ length: n }, (_, i) => runOne(Game, { seed: 1000 + i, ai, policy, max }));
      const s = summarize(runs);
      out.push({ ai, policy, ...s });
      if (!json)
        console.log(
          `${ai.padEnd(5)} ${policy.padEnd(8)} median ${String(s.median).padStart(4)}s  min ${String(s.min).padStart(4)}  max ${String(s.max).padStart(4)}  full ${s.full}/${n}  lv ${s.level.toFixed(1)}  lv2@${s.lv2}s  lv@3min ${s.lv180}  kills ${s.kills.toFixed(0)}  boss ${s.bosses.toFixed(2)}  ${JSON.stringify(s.causes)}`,
        );
    }
  if (args.includes("--curve")) {
    const runs = Array.from({ length: Math.min(n, 8) }, (_, i) =>
      runOne(Game, { seed: 2000 + i, ai: "hunt", policy: "random", max, god: true }),
    );
    const curve = Object.fromEntries([60, 180, 300, 600, 900].map((m) => [m, median(runs.map((r) => r.levelAt[m] ?? 0))]));
    out.push({ curve, lv2: median(runs.map((r) => r.lv2 ?? 999)) });
    if (!json) console.log("xp curve (invulnerable hunter, median level at seconds):", curve, "lv2 at", median(runs.map((r) => r.lv2 ?? 999)) + "s");
  }
  if (json) console.log(JSON.stringify(out, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
