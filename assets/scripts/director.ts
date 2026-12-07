// Wave director: time-based spawn pool, scripted waves, elites and bosses.
import { RULES } from "./config.ts";
import type { Game } from "./core.ts";
import type { EnemyKind } from "./types.ts";

/** Ordinary spawn pool: kind, weight, first second it may appear, max alive (0 = no limit). */
export const POOL: { kind: EnemyKind; weight: number; from: number; max: number }[] = [
  { kind: "grunt", weight: 5, from: 0, max: 0 },
  { kind: "runner", weight: 3, from: 0, max: 0 },
  { kind: "bomber", weight: 1.6, from: 100, max: 6 },
  { kind: "shield", weight: 1.4, from: 140, max: 6 },
  { kind: "splitter", weight: 1.4, from: 170, max: 5 },
  { kind: "caster", weight: 1.1, from: 200, max: 4 },
  { kind: "summoner", weight: 0.5, from: 250, max: 2 },
];

/** Ordinary enemies alive at once. */
export function enemyCap(t: number) {
  return Math.min(34, Math.floor(12 + t / 12));
}
/** Seconds between two ordinary spawns. */
export function spawnInterval(t: number) {
  return Math.max(0.4, 1.6 - t / 200);
}

type WaveId = "opening" | "encircle" | "charge" | "casters" | "summon" | "bombers" | "splitters";
export const WAVE_NAMES: Record<WaveId, string> = {
  opening: "初入竹林",
  encircle: "四面埋伏",
  charge: "疾风突袭",
  casters: "符师结阵",
  summon: "招魂夜行",
  bombers: "爆符雨",
  splitters: "裂魂潮",
};
/** Scripted opening; afterwards CYCLE repeats every CYCLE_GAP seconds, growing stronger. */
const SCRIPT: { at: number; id: WaveId }[] = [
  { at: 0, id: "opening" },
  { at: 60, id: "encircle" },
  { at: 130, id: "charge" },
  { at: 200, id: "casters" },
  { at: 270, id: "summon" },
  { at: 330, id: "bombers" },
  { at: 390, id: "splitters" },
];
const CYCLE: WaveId[] = ["encircle", "charge", "casters", "summon", "bombers", "splitters"];
const CYCLE_GAP = 50;

export function waveAt(index: number): { at: number; id: WaveId } {
  if (index < SCRIPT.length) return SCRIPT[index];
  const n = index - SCRIPT.length;
  return { at: SCRIPT[SCRIPT.length - 1].at + (n + 1) * CYCLE_GAP, id: CYCLE[n % CYCLE.length] };
}

/** Place `count` enemies on an arc around the player. */
function arc(g: Game, kind: EnemyKind, count: number, distance: number, center = 0, width = Math.PI * 2) {
  const p = g.player;
  for (let i = 0; i < count; i++) {
    if (g.enemies.length >= RULES.hardCap) return;
    const a = width >= Math.PI * 2 ? center + (i * width) / count : center - width / 2 + (width * (i + 0.5)) / count;
    const r = distance + (g.random() - 0.5) * 30;
    g.spawn(
      kind,
      Math.max(40, Math.min(RULES.width - 40, p.x + Math.cos(a) * r)),
      Math.max(40, Math.min(RULES.height - 40, p.y + Math.sin(a) * r)),
    );
  }
}

function runWave(g: Game, id: WaveId) {
  const t = g.time,
    power = 1 + Math.max(0, t - 60) / 240,
    n = (base: number) => Math.round(base * power);
  const facing = g.random() * Math.PI * 2;
  switch (id) {
    case "encircle":
      arc(g, t > 300 ? "runner" : "grunt", n(6), 300, facing);
      arc(g, "grunt", n(6), 330, facing + 0.25);
      break;
    case "charge":
      arc(g, "runner", n(8), 380, facing, 1.2);
      if (t >= 100) arc(g, "bomber", n(2), 420, facing, 0.6);
      break;
    case "casters":
      arc(g, "caster", Math.min(4, n(3)), 300, facing, 1.6);
      arc(g, "shield", n(3), 220, facing, 1.2);
      break;
    case "summon":
      arc(g, "summoner", 2, 320, facing, Math.PI);
      arc(g, "grunt", n(6), 300, facing + Math.PI / 6);
      break;
    case "bombers":
      arc(g, "bomber", n(7), 340, facing);
      break;
    case "splitters":
      arc(g, "splitter", n(4), 320, facing);
      break;
  }
  g.waveName = WAVE_NAMES[id];
  g.emit({ type: "wave", name: g.waveName });
}

function pickKind(g: Game): EnemyKind {
  const t = g.time;
  const options = POOL.filter(
    (o) => t >= o.from && (!o.max || g.enemies.filter((e) => e.kind === o.kind).length < o.max),
  );
  let roll = g.random() * options.reduce((s, o) => s + o.weight, 0);
  for (const o of options) if ((roll -= o.weight) < 0) return o.kind;
  return "grunt";
}

export function runDirector(g: Game, dt: number) {
  const p = g.player,
    t = g.time;
  // Scripted waves. A time jump (tests) runs only the latest due wave.
  if (t >= g.nextWaveAt) {
    let index = g.waveIndex;
    while (waveAt(index + 1).at <= t) index++;
    runWave(g, waveAt(index).id);
    g.waveIndex = index + 1;
    g.nextWaveAt = waveAt(g.waveIndex).at;
  }
  // Ordinary trickle. Far stragglers are recycled near the player.
  g.spawnClock -= dt;
  if (g.spawnClock <= 0) {
    g.spawnClock = spawnInterval(t);
    const far = g.enemies.find((e) => e.kind !== "boss" && Math.hypot(e.x - p.x, e.y - p.y) > 650);
    if (far) g.enemies = g.enemies.filter((e) => e !== far);
    const ordinary = g.enemies.filter((e) => e.kind !== "elite" && e.kind !== "boss" && e.owner === undefined).length;
    if (far || (ordinary < enemyCap(t) && g.enemies.length < RULES.hardCap)) g.spawn(pickKind(g));
  }
  // Elites: at most 1 before 2:00, 2 before 5:00, then 3.
  if (t >= g.eliteClock) {
    const limit = t < 120 ? 1 : t < 300 ? 2 : 3;
    if (g.enemies.filter((e) => e.kind === "elite").length < limit) {
      if (g.enemies.length >= RULES.hardCap) {
        const ordinary = g.enemies.find((e) => e.kind !== "elite" && e.kind !== "boss");
        if (ordinary) g.enemies = g.enemies.filter((e) => e !== ordinary);
      }
      g.spawn("elite");
    }
    g.eliteClock = t + Math.max(16, 30 - t / 40);
  }
  // Boss: one at a time; the next is due bossEvery seconds after the last appeared.
  if (!g.bossSpawned && t >= g.nextBossAt) {
    g.spawn("boss");
    g.nextBossAt = t + RULES.bossEvery;
    g.emit({ type: "bossSpawn" });
    g.effect(p.x, p.y - 90, "刀阵统领 · 来袭", "#ffb6a0");
  }
}
