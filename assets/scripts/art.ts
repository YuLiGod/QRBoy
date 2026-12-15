import { Fighter, Game } from "./core";

export interface ActorArt {
  /** Character design index shared by all three views. */
  cell: number;
  /** Final draw height in design units (already includes `scale`). */
  height: number;
  /** Multiplicative sprite tint "#rrggbb"; "#ffffff" = untinted. */
  tint: string;
  /** Size relative to the row's normal height (already applied to `height`); for shadows/effects. */
  scale: number;
}

// Splitlings inherit their parent design at a smaller size.
const ART: Record<string, { cell: number; base: number; tint: string; scale: number }> = {
  player: { cell: 0, base: 100, tint: "#ffffff", scale: 1 },
  grunt: { cell: 1, base: 90, tint: "#ffffff", scale: 1 },
  guard: { cell: 1, base: 90, tint: "#dfe6cf", scale: 1.06 },
  brawler: { cell: 1, base: 90, tint: "#ffe2c4", scale: 1.04 },
  shield: { cell: 5, base: 90, tint: "#ffffff", scale: 1.1 },
  bomber: { cell: 4, base: 90, tint: "#ffffff", scale: 0.96 },
  splitter: { cell: 6, base: 90, tint: "#ffffff", scale: 1.14 },
  splitling: { cell: 6, base: 90, tint: "#ffffff", scale: 0.64 },
  runner: { cell: 2, base: 90, tint: "#ffffff", scale: 1 },
  caster: { cell: 7, base: 90, tint: "#ffffff", scale: 1 },
  summoner: { cell: 8, base: 110, tint: "#ffffff", scale: 0.9 },
  elite: { cell: 3, base: 110, tint: "#ffffff", scale: 1 },
  boss: { cell: 3, base: 139, tint: "#ffffff", scale: 1 },
};

export function actorArt(f: Fighter): ActorArt {
  const kind: string = f.kind;
  const a = ART[kind] ?? ART.grunt;
  return {
    cell: a.cell,
    height: Math.round(a.base * a.scale),
    tint: a.tint,
    scale: a.scale,
  };
}

// The generated rows have slightly different gutters; rectangles avoid cutting feet.
export const ATLAS_WIDTH = 1484,
  ATLAS_HEIGHT = 1060;
const ROWS = [0, 226, 434, 640, 844, 1060];
// Original sheet includes five rows (the last holds scenery). Extra sheet
// starts with 5 side triplets, then front/back triplets for all 9 designs.
export const EXTRA_START = 35;
const VERTICAL_START = EXTRA_START + 5 * 3;
export const FRAME_COUNT = VERTICAL_START + 9 * 6;
const STRIDE_KEYS = [0, 0, 1, 2, 2, 1];

export function actorFrame(art: ActorArt, pose: Pose) {
  const phase = pose.frame - 1;
  const key = phase < 0 ? 1 : STRIDE_KEYS[phase];
  if (pose.view !== "side") {
    const back = pose.view === "back";
    const index = VERTICAL_START + art.cell * 6 + (back ? 3 : 0) + key;
    // The original front-facing characters lead with the same leg in both
    // contact drawings. Alternate their lead without flipping enemy props.
    const flip = !back && art.cell < 4 && key === 2;
    return { index, face: flip ? -1 : 1 };
  }
  const index = art.cell < 4
    ? art.cell * 7 + pose.frame
    : EXTRA_START + (art.cell - 4) * 3 + key;
  return { index, face: pose.face };
}

export function atlasRect(cell: number) {
  if (cell >= EXTRA_START) {
    const offset = cell - EXTRA_START;
    return { x: (offset % 9) * 176, y: Math.floor(offset / 9) * 176, width: 176, height: 176 };
  }
  const row = Math.floor(cell / 7),
    top = ROWS[row];
  return {
    x: (cell % 7) * 212,
    y: top,
    width: 212,
    height: ROWS[row + 1] - top,
  };
}

/**
 * Per-actor animation state for the renderer.
 * - face: 1 looks right, -1 looks left (mirror the sprite's x scale).
 * - frame: 0 idle, 1..6 run cycle.
 * - bob: vertical lift in design pixels, positive = up (canvas: y - bob; Cocos: y + bob).
 * - lean: radians, positive = top of the sprite tilts toward +x (canvas: rotate(lean);
 *   Cocos: node.angle = -lean * 180 / PI). Pivot near the feet looks best.
 * - squash: y scale around the feet (x scale ~ 1 / squash).
 * - dust: true on exactly one frame per run cycle (a footfall) — spawn a dust puff.
 */
export interface Pose {
  view: "front" | "back" | "side";
  face: 1 | -1;
  frame: number;
  bob: number;
  lean: number;
  squash: number;
  dust: boolean;
}

interface Track extends Pose {
  x: number;
  y: number;
  /** Run cycle position in frames (6 per cycle). */
  phase: number;
  /** Smoothed velocity (px/s), pushes excluded. */
  vx: number;
  vy: number;
  moving: boolean;
  still: number;
  run: number;
  clock: number;
  sq: number;
  sqv: number;
}

const IDLE: Pose = {
  view: "side",
  face: 1,
  frame: 0,
  bob: 0,
  lean: 0,
  squash: 1,
  dust: false,
};

export const MOTION = {
  /** Input |x| (normalized direction) needed to turn the player around. */
  faceInput: 0.25,
  /** Same, for an enemy's smoothed velocity direction. */
  faceVelocity: 0.25,
  /** Enemies at rest turn toward the player beyond this horizontal gap. */
  faceGap: 12,
  /** Max lean (rad) at full own speed. */
  maxLean: 0.12,
  /** Run bob amplitude (px), +/-. */
  bob: 2.5,
  /** Idle breathing amplitude (px) and period (s). */
  breath: 0.5,
  breathPeriod: 2.4,
  /** Stride per run frame at REF_SPEED for a 100 px tall actor (px). */
  stride: 10,
  refSpeed: 160,
  minStride: 3,
  maxStride: 14,
  /** Squash clamp. */
  squashMin: 0.94,
  squashMax: 1.04,
  /** Displacement treated as a teleport (reset pose). */
  teleport: 120,
  /** Stop counts after this long without movement (s). */
  stopGrace: 0.05,
};

const loose = (o: unknown) => o as Record<string, number | undefined>;

export class ArtMotion {
  private model?: Game;
  private poses = new Map<number, Track>();

  update(g: Game, dt = 1 / 60) {
    if (this.model !== g) {
      this.model = g;
      this.poses.clear();
    }
    dt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 1 / 60;
    const frozen = g.phase !== "playing" || (loose(g).hitStop ?? 0) > 0;
    const alive = new Set<number>();
    for (const f of [g.player, ...g.enemies]) {
      alive.add(f.id);
      let t = this.poses.get(f.id);
      if (!t) {
        t = this.spawn(f, g);
        this.poses.set(f.id, t);
        continue;
      }
      t.dust = false;
      if (frozen) continue;
      this.step(t, f, g, dt);
    }
    for (const id of this.poses.keys())
      if (!alive.has(id)) this.poses.delete(id);
  }

  get(f: Fighter): Pose {
    const t = this.poses.get(f.id);
    if (!t) return { ...IDLE };
    return {
      view: t.view,
      face: t.face,
      frame: t.frame,
      bob: t.bob,
      lean: t.lean,
      squash: t.squash,
      dust: t.dust,
    };
  }

  private spawn(f: Fighter, g: Game): Track {
    const face: 1 | -1 =
      f.kind === "player" ? 1 : g.player.x < f.x ? -1 : 1;
    return {
      ...IDLE,
      face,
      x: f.x,
      y: f.y,
      phase: 0,
      vx: 0,
      vy: 0,
      moving: false,
      still: 1,
      run: 0,
      clock: (f.id * 0.618) % 1,
      sq: 0,
      sqv: 0,
    };
  }

  private step(t: Track, f: Fighter, g: Game, dt: number) {
    const dx = f.x - t.x,
      dy = f.y - t.y,
      distance = Math.hypot(dx, dy);
    t.x = f.x;
    t.y = f.y;
    t.clock += dt;
    if (distance > MOTION.teleport) {
      t.moving = false;
      t.phase = t.vx = t.vy = t.sq = t.sqv = t.run = 0;
      t.still = 1;
      t.view = "side";
      t.frame = 0;
      t.bob = t.lean = 0;
      t.squash = 1;
      return;
    }
    const extra = loose(f);
    // Knockback is a sudden shove, not a step: no run cycle, no turning around.
    const dashing = (extra.dashTime ?? 0) > 0;
    const pushed =
      (extra.stagger ?? 0) > 0 ||
      (!dashing && distance > Math.max(f.speed, 30) * dt * 3 + 4);
    const smooth = 1 - Math.exp(-dt / 0.1);
    if (!pushed) {
      t.vx += (dx / dt - t.vx) * smooth;
      t.vy += (dy / dt - t.vy) * smooth;
    }
    const stepping = !pushed && distance > 0.015;
    const was = t.moving;
    t.still = stepping ? 0 : t.still + dt;
    t.moving = stepping || (was && t.still < MOTION.stopGrace);
    if (t.moving && !was) t.sqv -= 4.2; // push off: brief squash
    if (!t.moving && was) t.sqv -= 3.4; // plant: squash then settle
    if (!t.moving) t.phase = 0;

    // Run cycle advances by distance; slower actors take shorter strides so
    // their feet do not slide (cadence ~ sqrt(speed)).
    const speed = Math.max(Math.hypot(t.vx, t.vy), stepping ? distance / dt : 0);
    const art = actorArt(f);
    const stride = Math.max(
      MOTION.minStride,
      Math.min(
        MOTION.maxStride,
        ((MOTION.stride * art.height) / 100) *
          Math.sqrt(speed / MOTION.refSpeed),
      ),
    );
    if (stepping) {
      const before = Math.floor((t.phase + 3) / 6);
      t.phase += distance / stride;
      t.dust = Math.floor((t.phase + 3) / 6) > before;
    }
    t.frame = t.moving ? 1 + (Math.floor(t.phase) % 6) : 0;

    // Positive world Y is down. Keep the last view at rest and through
    // knockback. Separate enter/exit slopes prevent diagonal flickering.
    if (stepping) {
      const stick = f.kind === "player" && Math.hypot(g.input.x, g.input.y) > 0.05;
      const x = stick ? g.input.x : t.vx;
      const y = stick ? g.input.y : t.vy;
      const slope = t.view === "side" ? 1.2 : 0.85;
      t.view = Math.abs(y) > Math.abs(x) * slope
        ? (y > 0 ? "front" : "back")
        : "side";
    }

    // Facing: player follows the stick, enemies their heading (both hysteretic).
    if (f.kind === "player") {
      const ix = g.input?.x ?? 0,
        iy = g.input?.y ?? 0,
        im = Math.hypot(ix, iy);
      if (im > 0.05) {
        const nx = ix / im;
        if (nx > MOTION.faceInput) t.face = 1;
        else if (nx < -MOTION.faceInput) t.face = -1;
      }
    } else if (!pushed && (extra.stagger ?? 0) <= 0) {
      const v = Math.hypot(t.vx, t.vy);
      if (t.moving && v > 4) {
        const nx = t.vx / v;
        if (nx > MOTION.faceVelocity) t.face = 1;
        else if (nx < -MOTION.faceVelocity) t.face = -1;
      } else if (!t.moving) {
        const gap = g.player.x - f.x;
        if (gap > MOTION.faceGap) t.face = 1;
        else if (gap < -MOTION.faceGap) t.face = -1;
      }
    }

    // Blend between idle breathing and the run bob.
    t.run += ((t.moving ? 1 : 0) - t.run) * (1 - Math.exp(-dt / 0.08));
    const own = Math.max(f.speed, 20);
    const intensity = Math.min(1, Math.max(0.5, speed / Math.min(own, 80)));
    const amp = (f.kind === "player" ? MOTION.bob : MOTION.bob * 0.85) * intensity;
    const gait = Math.abs(Math.sin((Math.PI * t.phase) / 3)); // 0 at footfalls
    const runBob = amp * (2 * gait - 1);
    const breath =
      MOTION.breath *
      Math.sin((2 * Math.PI * t.clock) / MOTION.breathPeriod);
    t.bob = t.run * runBob + (1 - t.run) * breath;

    // Lean into horizontal travel, eased.
    const leanTarget =
      Math.max(-1, Math.min(1, t.vx / own)) * MOTION.maxLean;
    t.lean += (leanTarget - t.lean) * (1 - Math.exp(-dt / 0.09));
    if (Math.abs(t.lean) < 1e-4) t.lean = 0;

    // Squash: damped spring (about 7 Hz) kicked on start/stop, plus a tiny
    // per-step compress at footfalls while running.
    const w = 2 * Math.PI * 7,
      zeta = 0.45,
      n = Math.max(1, Math.ceil(dt / (1 / 120))),
      h = dt / n;
    for (let i = 0; i < n; i++) {
      t.sqv += (-w * w * t.sq - 2 * zeta * w * t.sqv) * h;
      t.sq += t.sqv * h;
    }
    if (Math.abs(t.sq) < 1e-4 && Math.abs(t.sqv) < 1e-3) t.sq = t.sqv = 0;
    const stepSquash = t.run * 0.015 * (2 * gait - 1);
    t.squash = Math.max(
      MOTION.squashMin,
      Math.min(MOTION.squashMax, 1 + t.sq + stepSquash),
    );
  }
}
