// Rendering-side effects shared by Cocos (GameArt / GameFx) and the browser preview.
// Pure logic, no engine imports:
// - buildFxAtlas(): one small RGBA texture (blade crescent, gem trim, soft dot, ring...)
//   rasterised at start-up so every blade / particle is a batched sprite instead of
//   a Graphics path re-tessellated each frame.
// - telegraphs(g): attack warnings per enemy kind (the 145 slam circle is only for the boss).
// - FxWorld: particles, screen flash / vignette / shake driven by Game.events.
// - effectStyle(e): how a Game.effects text (damage numbers, banners) is drawn.
import { BEHAVIOR, TIERS } from "./config.ts";
import { CRESCENT } from "./blade-shape.ts";
import type { Effect, Fighter, GameEvent, Kind } from "./types.ts";
import type { Game } from "./core.ts";

// ------------------------------------------------------------------ atlas
export type FxSprite =
  | "blade"
  | "trim"
  | "trimCracked"
  | "dot"
  | "disc"
  | "ring"
  | "shard"
  | "square"
  | "vignette";
export interface AtlasRegion {
  /** Texel rectangle in the atlas (row 0 = top). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Anchor (0..1) from the left and from the TOP of the region. */
  ax: number;
  ay: number;
  /** Size in design units when drawn at scale 1. */
  width: number;
  height: number;
}
export interface FxAtlas {
  width: number;
  height: number;
  data: Uint8Array;
  regions: Record<FxSprite, AtlasRegion>;
}
/** Texels per design unit for the blade regions (crisp on DPR 3 phones). */
export const BLADE_TEXEL = 3;
/** Blade region bounds in blade-local design units (u right, v down). */
export const BLADE_BOUNDS = { left: -15, right: 24, top: -27, bottom: 27 };

type Pt = [number, number];
function bezier(p0: Pt, c: readonly number[], n: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n,
      m = 1 - t;
    out.push([
      m * m * m * p0[0] + 3 * m * m * t * c[0] + 3 * m * t * t * c[2] + t * t * t * c[4],
      m * m * m * p0[1] + 3 * m * m * t * c[1] + 3 * m * t * t * c[3] + t * t * t * c[5],
    ]);
  }
  return out;
}
/** Closed crescent outline (blade-local units). */
export function crescentPolygon(n = 24): Pt[] {
  const tip: Pt = [CRESCENT.tip[0], CRESCENT.tip[1]];
  const outer = bezier(tip, CRESCENT.outer, n);
  const inner = bezier(outer[outer.length - 1], CRESCENT.inner, n);
  return [tip, ...outer, ...inner.slice(0, -1)];
}
function segDist(px: number, py: number, a: Pt, b: Pt) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l)) : 0;
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
}
function lineDist(px: number, py: number, pts: Pt[], closed: boolean) {
  let d = Infinity;
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) d = Math.min(d, segDist(px, py, pts[i], pts[(i + 1) % pts.length]));
  return d;
}
function inside(px: number, py: number, pts: Pt[]) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i],
      [xj, yj] = pts[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
function smoothstep(a: number, b: number, v: number) {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}
export function hexRgb(hex: string): [number, number, number, number] {
  const h = hex.replace("#", "");
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  if (h.length === 3 || h.length === 4) {
    const s = (i: number) => parseInt(h[i] + h[i], 16);
    return [s(0), s(1), s(2), h.length === 4 ? s(3) : 255];
  }
  return [n(0), n(2), n(4), h.length >= 8 ? n(6) : 255];
}

export function buildFxAtlas(): FxAtlas {
  const width = 512,
    height = 256,
    data = new Uint8Array(width * height * 4);
  // Transparent texels stay white so linear filtering never darkens edges.
  for (let i = 0; i < data.length; i += 4) data[i] = data[i + 1] = data[i + 2] = 255;
  const regions = {} as Record<FxSprite, AtlasRegion>;
  const put = (x: number, y: number, r: number, g: number, b: number, a: number) => {
    const i = (y * width + x) * 4;
    // "over" composite onto what is already there (straight alpha).
    const da = data[i + 3] / 255,
      sa = clamp01(a),
      oa = sa + da * (1 - sa);
    if (oa <= 0) return;
    data[i] = Math.round((r * sa + data[i] * da * (1 - sa)) / oa);
    data[i + 1] = Math.round((g * sa + data[i + 1] * da * (1 - sa)) / oa);
    data[i + 2] = Math.round((b * sa + data[i + 2] * da * (1 - sa)) / oa);
    data[i + 3] = Math.round(oa * 255);
  };
  const region = (
    name: FxSprite,
    x: number,
    y: number,
    w: number,
    h: number,
    texel: number,
    ax = 0.5,
    ay = 0.5,
  ) => (regions[name] = { x, y, w, h, ax, ay, width: w / texel, height: h / texel });

  // Blade body (white, tinted per quality at draw time) + soft glow.
  const S = BLADE_TEXEL,
    B = BLADE_BOUNDS,
    bw = (B.right - B.left) * S,
    bh = (B.bottom - B.top) * S;
  const poly = crescentPolygon();
  const gleam = [
    [CRESCENT.gleamStart[0], CRESCENT.gleamStart[1]] as Pt,
    ...bezier([CRESCENT.gleamStart[0], CRESCENT.gleamStart[1]], CRESCENT.gleam, 20),
  ];
  const gem: Pt[] = [
    [14, -3],
    [17, 0],
    [14, 3],
    [11, 0],
  ];
  const crack: Pt[] = [
    [3, -9],
    [8, -3],
    [3, 1],
  ];
  const [gr, gg, gb] = hexRgb("#fff4cd"),
    [jr, jg, jb] = hexRgb("#239182"),
    [rr, rg, rb] = hexRgb("#f4da9a"),
    [cr, cg, cb] = hexRgb("#233f48");
  const bladeAt = (ox: number, kind: "blade" | "trim" | "trimCracked") => {
    region(kind, ox, 0, bw, bh, S, -B.left / (B.right - B.left), -B.top / (B.bottom - B.top));
    for (let j = 0; j < bh; j++)
      for (let i = 0; i < bw; i++) {
        const u = B.left + (i + 0.5) / S,
          v = B.top + (j + 0.5) / S;
        if (kind === "blade") {
          const d = lineDist(u, v, poly, true),
            sd = inside(u, v, poly) ? -d : d;
          const cov = clamp01(0.5 - sd * S);
          const rim = sd < 0 && d < 0.85 ? 1 : 0.84;
          const glow = sd > 0 ? 0.55 * Math.exp(-sd / 2.1) * clamp01((5.5 - sd) / 2) : 0;
          const a = cov + (1 - cov) * glow;
          if (a <= 0.002) continue;
          const c = (cov * rim + (1 - cov) * glow) / a;
          put(ox + i, j, 255 * c, 255 * c, 255 * c, a);
        } else {
          const dg = lineDist(u, v, gleam, false);
          const ga = clamp01(0.5 - (dg - 0.6) * S) * 0.95;
          if (ga > 0) put(ox + i, j, gr, gg, gb, ga);
          const dj = lineDist(u, v, gem, true),
            ins = inside(u, v, gem);
          if (ins) put(ox + i, j, jr, jg, jb, clamp01(0.5 + dj * S));
          const ra = clamp01(0.5 - (dj - 0.4) * S);
          if (ra > 0) put(ox + i, j, rr, rg, rb, ra);
          if (kind === "trimCracked") {
            const dc = lineDist(u, v, crack, false);
            const ca = clamp01(0.5 - (dc - 0.7) * S);
            if (ca > 0) put(ox + i, j, cr, cg, cb, ca);
          }
        }
      }
  };
  bladeAt(0, "blade");
  bladeAt(bw + 2, "trim");
  bladeAt(2 * (bw + 2), "trimCracked");

  const right = 3 * (bw + 2) + 2;
  // Soft round glow (gaussian) and hard anti-aliased disc, 32 texels = 16 units.
  region("dot", right, 0, 32, 32, 2);
  region("disc", right + 34, 0, 32, 32, 2);
  for (let j = 0; j < 32; j++)
    for (let i = 0; i < 32; i++) {
      const r = Math.hypot(i + 0.5 - 16, j + 0.5 - 16);
      const n = r / 16;
      put(right + i, j, 255, 255, 255, n >= 1 ? 0 : (1 - n * n) * (1 - n * n));
      put(right + 34 + i, j, 255, 255, 255, clamp01(15 - r + 0.5));
    }
  // Shard: small triangle (broken blade pieces).
  region("shard", right + 68, 0, 16, 16, 2);
  const tri: Pt[] = [
    [-1, -0.5],
    [1, 0],
    [0, 1],
  ];
  for (let j = 0; j < 16; j++)
    for (let i = 0; i < 16; i++) {
      const u = (i + 0.5 - 8) / 7,
        v = (j + 0.5 - 8) / 7;
      const d = lineDist(u, v, tri, true) * 7;
      put(right + 68 + i, j, 255, 255, 255, inside(u, v, tri) ? clamp01(0.5 + d) : clamp01(0.5 - d));
    }
  // Solid white (region is the 4x4 core of an 8x8 block so scaling never bleeds).
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) put(right + 86 + i, j, 255, 255, 255, 1);
  regions.square = { x: right + 88, y: 2, w: 4, h: 4, ax: 0.5, ay: 0.5, width: 4, height: 4 };
  // Ring: 64 texels = 32 units diameter, ~2 units thick.
  region("ring", right, 34, 64, 64, 2);
  // Vignette: transparent centre, opaque edges (stretched over the whole screen).
  region("vignette", right + 66, 34, 64, 64, 1);
  for (let j = 0; j < 64; j++)
    for (let i = 0; i < 64; i++) {
      const r = Math.hypot(i + 0.5 - 32, j + 0.5 - 32);
      put(right + i, 34 + j, 255, 255, 255, clamp01(2 - Math.abs(r - 29.5)));
      const nx = (i + 0.5 - 32) / 32,
        ny = (j + 0.5 - 32) / 32;
      const e = Math.pow(Math.pow(Math.abs(nx), 3) + Math.pow(Math.abs(ny), 3), 1 / 3);
      put(right + 66 + i, 34 + j, 255, 255, 255, smoothstep(0.62, 1.08, e));
    }
  return { width, height, data, regions };
}

// ------------------------------------------------------------------ telegraphs
/** World-space warning shapes. Colours are "#rrggbbaa". */
export type Telegraph =
  | { shape: "circle"; layer: Layer; x: number; y: number; r: number; fill?: string; stroke?: string; width?: number }
  | { shape: "line"; layer: Layer; x1: number; y1: number; x2: number; y2: number; width: number; color: string }
  | {
      shape: "arc";
      layer: Layer;
      x: number;
      y: number;
      r: number;
      start: number;
      end: number;
      width: number;
      color: string;
    }
  | { shape: "text"; layer: Layer; x: number; y: number; text: string; color: string; size: number };
/** "under": painted on the ground below actors; "over": above actors. */
export type Layer = "under" | "over";

export const WARN = {
  bossSlam: { fill: "#ff5c5c2e", core: "#ff5c5c3c", stroke: "#ff9d86e6", text: "#fff0c9" },
  volley: "#ffb08ae0",
  lunge: { band: "#ff3d3d48", edge: "#ff9d86e0" },
  dash: { band: "#ff5c5c48", edge: "#ffb0a0e0" },
  aim: "#ffcf8ab0",
  caster: "#c3b2ffcc",
  ritual: "#8ff0d4d0",
  bomb: "#ff6a4a",
  shield: "#cfd8e0f2",
  shieldBack: "#3e4b57d0",
  sigil: { fill: "#9b7bff22", core: "#9b7bff4a", stroke: "#cdb4ffd8" },
};

function blink(fuse: number) {
  // Faster as the fuse runs out: 4 Hz → ~18 Hz.
  const left = clamp01(fuse / BEHAVIOR.bomber.fuse);
  const freq = 4 + 14 * (1 - left);
  return { freq, on: Math.sin(fuse * freq * Math.PI * 2) > -0.2 };
}

function alphaHex(base: string, a: number) {
  return base.slice(0, 7) + Math.round(clamp01(a) * 255).toString(16).padStart(2, "0");
}

/**
 * Attack warnings drawn by both renderers. Each kind shows its real reach:
 * boss slam → circle of slamRadius; boss volley → radial ticks; lunge / elite dash →
 * a band along the dash; ranged elite / caster bolt → aim line; caster sigil → ground
 * circle; summoner → ritual ring; bomber → blinking blast radius; shield → facing arc.
 */
export function telegraphs(g: Game, time = g.time): Telegraph[] {
  const out: Telegraph[] = [];
  for (const h of g.hazards) {
    const t = 1 - clamp01(h.warn / (h.duration || 1));
    out.push({ shape: "circle", layer: "under", x: h.x, y: h.y, r: h.radius, fill: WARN.sigil.fill, stroke: WARN.sigil.stroke, width: 2 });
    out.push({ shape: "circle", layer: "under", x: h.x, y: h.y, r: Math.max(2, h.radius * t), fill: WARN.sigil.core });
  }
  for (const e of g.enemies) out.push(...enemyTelegraphs(g, e, time));
  return out;
}

export function enemyTelegraphs(g: Game, e: Fighter, time = g.time): Telegraph[] {
  const out: Telegraph[] = [];
  const aimX = e.aimX ?? 0,
    aimY = e.aimY ?? 0;
  const band = (length: number, width: number, colors: { band: string; edge: string }) => {
    const x2 = e.x + aimX * length,
      y2 = e.y + aimY * length;
    out.push({ shape: "line", layer: "under", x1: e.x, y1: e.y, x2, y2, width, color: colors.band });
    out.push({ shape: "line", layer: "under", x1: e.x, y1: e.y, x2, y2, width: 2, color: colors.edge });
    // Arrow head.
    const a = Math.atan2(aimY, aimX);
    for (const s of [-1, 1])
      out.push({
        shape: "line",
        layer: "under",
        x1: x2,
        y1: y2,
        x2: x2 - Math.cos(a + s * 0.5) * 14,
        y2: y2 - Math.sin(a + s * 0.5) * 14,
        width: 2.5,
        color: colors.edge,
      });
  };
  switch (e.kind) {
    case "boss": {
      const b = BEHAVIOR.boss;
      if (e.warn > 0 && e.slamRadius) {
        const t = 1 - clamp01(e.warn / b.slamWarn);
        out.push({ shape: "circle", layer: "under", x: e.x, y: e.y, r: e.slamRadius, fill: WARN.bossSlam.fill, stroke: WARN.bossSlam.stroke, width: 2.5 });
        out.push({ shape: "circle", layer: "under", x: e.x, y: e.y, r: Math.max(4, e.slamRadius * t), fill: WARN.bossSlam.core });
        out.push({ shape: "text", layer: "over", x: e.x, y: e.y - e.slamRadius - 14, text: "离开红圈", color: WARN.bossSlam.text, size: 15 });
      } else if (e.warn > 0) {
        // Orb volley (slamRadius 0): ticks along the 12 shot directions, no area circle.
        const p = g.player,
          base = Math.atan2(p.y - e.y, p.x - e.x);
        for (let i = 0; i < b.volley; i++) {
          const a = base + (i * Math.PI * 2) / b.volley;
          out.push({
            shape: "line",
            layer: "under",
            x1: e.x + Math.cos(a) * (e.radius + 10),
            y1: e.y + Math.sin(a) * (e.radius + 10),
            x2: e.x + Math.cos(a) * (e.radius + 38),
            y2: e.y + Math.sin(a) * (e.radius + 38),
            width: 3,
            color: WARN.volley,
          });
        }
      }
      if ((e.lungeWarn ?? 0) > 0) band(b.lungeSpeed * b.lungeTime + e.radius, e.radius * 1.8, WARN.lunge);
      break;
    }
    case "elite":
      if (e.warn > 0 && e.eliteStyle === "dash") {
        const s = BEHAVIOR.elite;
        band(s.dashSpeed * s.dashTime + e.radius, e.radius * 2, WARN.dash);
      } else if (e.warn > 0 && e.eliteStyle === "ranged")
        out.push({ shape: "line", layer: "under", x1: e.x, y1: e.y, x2: e.x + aimX * 320, y2: e.y + aimY * 320, width: 2, color: WARN.aim });
      break;
    case "caster":
      if (e.warn > 0) {
        out.push({ shape: "line", layer: "under", x1: e.x, y1: e.y - 6, x2: e.x + aimX * 220, y2: e.y - 6 + aimY * 220, width: 2, color: WARN.caster });
        out.push({ shape: "circle", layer: "over", x: e.x, y: e.y - 6, r: e.radius + 6 + 4 * Math.sin(time * 18), stroke: WARN.caster, width: 2 });
      }
      break;
    case "summoner":
      if (e.warn > 0) {
        const t = 1 - clamp01(e.warn / BEHAVIOR.summoner.warn);
        out.push({ shape: "circle", layer: "under", x: e.x, y: e.y + 10, r: 44, fill: "#7fe3c91c", stroke: WARN.ritual, width: 1.5 });
        out.push({ shape: "arc", layer: "under", x: e.x, y: e.y + 10, r: 44, start: -Math.PI / 2, end: -Math.PI / 2 + t * Math.PI * 2, width: 4, color: WARN.ritual });
      }
      break;
    case "bomber":
      if ((e.fuse ?? 0) > 0) {
        const { on } = blink(e.fuse!);
        const r = BEHAVIOR.bomber.radius;
        out.push({ shape: "circle", layer: "under", x: e.x, y: e.y, r, fill: alphaHex(WARN.bomb, on ? 0.16 : 0.07), stroke: alphaHex(WARN.bomb, on ? 0.9 : 0.35), width: 2 });
        out.push({ shape: "circle", layer: "over", x: e.x, y: e.y - 8, r: e.radius + 5, stroke: alphaHex(WARN.bomb, on ? 1 : 0.25), width: 3 });
      }
      break;
    case "shield":
      if (e.facing !== undefined) {
        const arc = BEHAVIOR.shield.arc,
          r = e.radius + 9,
          weak = (e.stagger ?? 0) > 0.3;
        // Sim angles are y-down; renderers convert (see drawTelegraph helpers).
        out.push({ shape: "arc", layer: "over", x: e.x, y: e.y - 6, r, start: e.facing - arc, end: e.facing + arc, width: 7, color: WARN.shieldBack });
        out.push({ shape: "arc", layer: "over", x: e.x, y: e.y - 6, r, start: e.facing - arc, end: e.facing + arc, width: 4, color: weak ? "#cfd8e066" : WARN.shield });
      }
      break;
  }
  return out;
}

// ------------------------------------------------------------------ effect texts
export interface TextStyle {
  size: number;
  scale: number;
  alpha: number;
}
/** Damage numbers pop, crits are larger, banners (e.g. "首领来袭") are larger still. */
export function effectStyle(e: Effect): TextStyle {
  const age = e.maxLife - e.life,
    alpha = clamp01(e.life * 3);
  const crit = e.text.startsWith("暴击");
  const number = /^[+-]?\d/.test(e.text);
  const hurt = e.color.toLowerCase() === "#ff8a82";
  const size = crit ? 21 : hurt ? 18 : number ? 14 : 17;
  const pop = crit ? 0.7 : number ? 0.35 : 0.25;
  const scale = 1 + pop * clamp01(1 - age / 0.12);
  return { size, scale, alpha };
}

// ------------------------------------------------------------------ particles & screen
export interface Particle {
  sprite: FxSprite;
  layer: Layer;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Downward acceleration (px/s²). */
  gravity: number;
  /** Velocity kept per second (0..1). */
  drag: number;
  rot: number;
  spin: number;
  life: number;
  max: number;
  /** Diameter (design units) at birth and death. */
  size0: number;
  size1: number;
  /** Width / height ratio (streaks > 1). */
  stretch: number;
  color: string;
  alpha0: number;
  alpha1: number;
  /** Rotate along velocity (streaks). */
  align?: boolean;
}

export const SHAKE = {
  /** Global multiplier (0 disables screen shake). */
  scale: 1,
  /** Offset at full trauma (design units). */
  max: 9,
  /** Trauma lost per second. */
  decay: 1.9,
};
export class Shake {
  trauma = 0;
  x = 0;
  y = 0;
  private t = 0;
  add(amount: number) {
    this.trauma = Math.min(1, this.trauma + amount);
  }
  update(dt: number) {
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - SHAKE.decay * dt);
    const k = SHAKE.max * SHAKE.scale * this.trauma * this.trauma;
    this.x = k * 0.5 * (Math.sin(this.t * 53) + Math.sin(this.t * 31.3 + 1.7));
    this.y = k * 0.5 * (Math.sin(this.t * 47.1 + 0.4) + Math.sin(this.t * 27.7 + 2.9));
    if (k < 0.05) this.x = this.y = 0;
  }
}

export interface Cue {
  sound: "clash" | "break" | null;
  vibrate: "light" | "heavy" | null;
}

const KIND_INK: Partial<Record<Kind, string>> = {
  grunt: "#c98e74",
  runner: "#a3b8c9",
  shield: "#a9b2bd",
  bomber: "#ff9a5c",
  splitter: "#d4e86c",
  splitling: "#d4e86c",
  caster: "#a3a2ff",
  summoner: "#7fe3c9",
  elite: "#e6c27e",
  boss: "#ff8a6e",
};

export const FX_LIMIT = 320;

export class FxWorld {
  particles: Particle[] = [];
  /** Full-screen flash. */
  flash = { color: "#ffffff", alpha: 0 };
  /** Red edge vignette after the player is hurt (0..1). */
  hurt = 0;
  shake = new Shake();
  private seed = 1234567;
  private lightAt = -1;
  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  clear() {
    this.particles.length = 0;
    this.flash.alpha = 0;
    this.hurt = 0;
    this.shake.trauma = 0;
  }
  add(p: Partial<Particle> & Pick<Particle, "sprite" | "x" | "y" | "life" | "color">) {
    if (this.particles.length >= FX_LIMIT) this.particles.shift();
    const q: Particle = {
      layer: "over",
      vx: 0,
      vy: 0,
      gravity: 0,
      drag: 1,
      rot: 0,
      spin: 0,
      max: p.life,
      size0: 8,
      size1: 8,
      stretch: 1,
      alpha0: 1,
      alpha1: 0,
      ...p,
    };
    this.particles.push(q);
    return q;
  }
  burst(x: number, y: number, n: number, o: { sprite: FxSprite; color: string; speed: [number, number]; size: [number, number]; life: [number, number]; gravity?: number; drag?: number; stretch?: number; layer?: Layer; align?: boolean; alpha?: number }) {
    for (let i = 0; i < n; i++) {
      const a = this.random() * Math.PI * 2,
        v = o.speed[0] + this.random() * (o.speed[1] - o.speed[0]),
        life = o.life[0] + this.random() * (o.life[1] - o.life[0]);
      this.add({
        sprite: o.sprite,
        layer: o.layer ?? "over",
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        gravity: o.gravity ?? 0,
        drag: o.drag ?? 0.05,
        rot: a,
        life,
        size0: o.size[0],
        size1: o.size[1],
        stretch: o.stretch ?? 1,
        color: o.color,
        alpha0: o.alpha ?? 1,
        align: o.align,
      });
    }
  }
  ring(x: number, y: number, from: number, to: number, life: number, color: string, alpha = 0.9, layer: Layer = "over") {
    this.add({ sprite: "ring", layer, x, y, life, size0: from, size1: to, color, alpha0: alpha });
  }
  /** Footfall dust puff. */
  dust(x: number, y: number, scale = 1) {
    for (let i = 0; i < 2; i++)
      this.add({
        sprite: "dot",
        layer: "under",
        x: x + (this.random() - 0.5) * 10 * scale,
        y: y + (this.random() - 0.5) * 3,
        vx: (this.random() - 0.5) * 22,
        vy: -6 - this.random() * 8,
        drag: 0.1,
        life: 0.38,
        size0: 7 * scale,
        size1: 19 * scale,
        color: "#d8ccae",
        alpha0: 0.38,
      });
  }
  /** Enemy death: ink splash and coloured fragments. */
  death(x: number, y: number, kind: Kind) {
    const big = kind === "boss" ? 2.2 : kind === "elite" ? 1.5 : kind === "splitling" ? 0.7 : 1;
    const ink = KIND_INK[kind] ?? "#c98e74";
    this.burst(x, y - 8, Math.round(7 * big), { sprite: "disc", color: "#1b2a29", speed: [60, 170 * big], size: [7 * big, 2], life: [0.3, 0.5], drag: 0.02, alpha: 0.85 });
    this.burst(x, y - 8, Math.round(5 * big), { sprite: "shard", color: ink, speed: [40, 130 * big], size: [9 * big, 3], life: [0.3, 0.55], gravity: 260, drag: 0.1 });
    this.add({ sprite: "dot", x, y: y - 8, life: 0.22, size0: 30 * big, size1: 64 * big, color: "#fff6dc", alpha0: 0.55 });
    this.add({ sprite: "disc", layer: "under", x, y: y + 12, life: 0.9, size0: 22 * big, size1: 30 * big, color: "#1b2a29", alpha0: 0.35 });
  }
  explode(x: number, y: number, radius: number) {
    this.add({ sprite: "dot", x, y, life: 0.25, size0: radius * 1.2, size1: radius * 2.4, color: "#ffb36b", alpha0: 0.75 });
    this.add({ sprite: "disc", layer: "under", x, y, life: 0.32, size0: radius * 1.4, size1: radius * 2, color: "#ff8a4a", alpha0: 0.28 });
    this.ring(x, y, radius * 0.3, radius * 2.1, 0.34, "#ffd2a0", 1);
    this.ring(x, y, radius * 0.2, radius * 1.5, 0.26, "#ff7a4a", 0.8);
    this.burst(x, y, 12, { sprite: "square", color: "#ffcf8a", speed: [120, 320], size: [3, 1], life: [0.25, 0.45], drag: 0.03, stretch: 4, align: true });
    this.burst(x, y, 6, { sprite: "disc", color: "#3a2a22", speed: [60, 160], size: [8, 3], life: [0.4, 0.6], gravity: 200, drag: 0.1, alpha: 0.8 });
  }
  /**
   * React to one frame of Game.events. Returns the sound/vibration cue for the host
   * (the host applies settings, audio throttling and platform calls).
   * `now` is a seconds clock used to throttle light vibration.
   */
  handle(events: GameEvent[], g: Game, now: number): Cue {
    const cue: Cue = { sound: null, vibrate: null };
    const sound = (s: "clash" | "break") => {
      if (cue.sound !== "break") cue.sound = s;
    };
    const vibrate = (v: "light" | "heavy") => {
      if (v === "heavy") cue.vibrate = "heavy";
      else if (!cue.vibrate && now - this.lightAt >= 0.12) {
        cue.vibrate = "light";
        this.lightAt = now;
      }
    };
    const p = g.player;
    for (const e of events)
      switch (e.type) {
        case "hit":
          this.burst(e.x, e.y - 8, e.crit ? 6 : 3, { sprite: "square", color: e.crit ? "#ffe06e" : "#fff6e0", speed: [90, 220], size: [2.6, 1], life: [0.12, 0.22], stretch: 4.5, align: true, drag: 0.02 });
          if (e.crit) this.ring(e.x, e.y - 8, 10, 46, 0.2, "#ffe06e", 0.9);
          sound("clash");
          vibrate("light");
          break;
        case "kill":
          this.death(e.x, e.y, e.kind);
          if (e.kind === "boss") {
            this.shake.add(0.6);
            this.flash = { color: "#fff2cc", alpha: 0.4 };
            vibrate("heavy");
          } else if (e.kind === "elite") this.shake.add(0.25);
          break;
        case "bladeBreak":
          this.add({ sprite: "dot", x: e.x, y: e.y, life: 0.18, size0: 26, size1: 44, color: TIERS[e.tier] ?? "#ffffff", alpha0: 0.8 });
          sound("break");
          if (e.owner === "player") {
            this.shake.add(0.16);
            vibrate("heavy");
          }
          break;
        case "playerHurt":
          this.hurt = Math.min(1, this.hurt + 0.35 + Math.min(0.4, e.amount / 30));
          this.shake.add(0.22);
          this.burst(p.x, p.y - 10, 5, { sprite: "disc", color: "#ff5a4e", speed: [50, 140], size: [5, 1.5], life: [0.2, 0.35], gravity: 220 });
          vibrate("heavy");
          break;
        case "explode": {
          this.explode(e.x, e.y, e.radius);
          const near = Math.hypot(e.x - p.x, e.y - p.y) < 260;
          if (near) this.shake.add(0.22 + Math.min(0.3, e.radius / 450));
          sound("break");
          if (near) vibrate("light");
          break;
        }
        case "block":
          this.burst(e.x, e.y - 6, 6, { sprite: "square", color: "#d7ecff", speed: [110, 240], size: [2.4, 1], life: [0.12, 0.24], stretch: 5, align: true, drag: 0.02 });
          this.ring(e.x, e.y - 6, 8, 34, 0.16, "#d7ecff", 0.9);
          sound("clash");
          break;
        case "bossSpawn":
          this.shake.add(0.7);
          this.flash = { color: "#ffd0c0", alpha: 0.45 };
          vibrate("heavy");
          break;
        case "bossPhase": {
          const boss = g.enemies.find((f) => f.kind === "boss");
          if (boss) {
            this.ring(boss.x, boss.y, 30, 220, 0.5, "#ff6f61", 1);
            this.burst(boss.x, boss.y, 14, { sprite: "square", color: "#ff9f87", speed: [140, 300], size: [3, 1], life: [0.3, 0.5], stretch: 4, align: true, drag: 0.04 });
          }
          this.shake.add(0.55);
          this.flash = { color: "#ff8a7a", alpha: 0.35 };
          vibrate("heavy");
          break;
        }
        case "levelUp":
          this.ring(p.x, p.y - 8, 30, 170, 0.45, "#ffe08a", 1);
          this.burst(p.x, p.y, 10, { sprite: "dot", color: "#ffe9a8", speed: [40, 120], size: [10, 3], life: [0.5, 0.8], gravity: -120, drag: 0.2 });
          break;
        case "pickup":
          this.ring(p.x, p.y - 8, 24, 76, 0.32, TIERS[e.tier] ?? "#ffffff", 0.95);
          this.burst(p.x, p.y - 8, 5, { sprite: "dot", color: TIERS[e.tier] ?? "#ffffff", speed: [30, 90], size: [9, 2], life: [0.3, 0.5], gravity: -150, drag: 0.2 });
          break;
        case "revive":
          this.ring(p.x, p.y - 8, 40, 440, 0.6, "#ffe08a", 1);
          this.flash = { color: "#fff2c0", alpha: 0.55 };
          this.shake.add(0.4);
          vibrate("heavy");
          break;
        case "wave":
          break;
      }
    return cue;
  }
  update(dt: number) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.1);
    let n = 0;
    for (const q of this.particles) {
      q.life -= dt;
      if (q.life <= 0) continue;
      const k = Math.pow(q.drag, dt);
      q.vx *= k;
      q.vy = q.vy * k + q.gravity * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.rot = q.align ? Math.atan2(q.vy, q.vx) : q.rot + q.spin * dt;
      this.particles[n++] = q;
    }
    this.particles.length = n;
    this.flash.alpha = Math.max(0, this.flash.alpha - dt * 1.8);
    this.hurt = Math.max(0, this.hurt - dt * 1.6);
    this.shake.update(dt);
  }
}
/** Interpolated draw state of a particle: diameter, alpha, progress. */
export function particleState(q: Particle) {
  const t = 1 - clamp01(q.life / q.max);
  return {
    t,
    size: q.size0 + (q.size1 - q.size0) * t,
    alpha: q.alpha0 + (q.alpha1 - q.alpha0) * t,
  };
}
export { blink as fuseBlink };
