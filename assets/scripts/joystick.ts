// Floating analog stick for the lower half of the portrait screen, plus a
// per-frame input smoother. Pure logic: shared by Cocos and the browser preview.
// Coordinates are design units (420 x 760, y grows downward).

export interface JoystickArea {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export interface Vec {
  x: number;
  y: number;
}

/** Default touch-down area: lower half, under the HUD and above the status bar (688). */
export const JOYSTICK_AREA: Readonly<JoystickArea> = {
  left: 16,
  right: 404,
  top: 400,
  bottom: 680,
};

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));

export class BoundedJoystick {
  readonly radius = 52;
  readonly knobRadius = 18;
  /** How far the knob can leave the center (design units). */
  readonly travel = this.radius - this.knobRadius;
  /** No output until the thumb is this far from the center. */
  readonly deadZone = 6;
  /** Once engaged, output keeps going until the thumb falls back inside this. */
  readonly releaseZone = 4.5;
  /** Output magnitude just outside the dead zone (slow walk). */
  readonly minOutput = 0.35;
  /** Fraction of `travel` at which output reaches full speed. */
  readonly fullAt = 0.55;
  /** Thumb wobble (perpendicular to the held direction) that is ignored. */
  readonly jitter = 1.5;
  /** Touch-down area; the floating center is also kept inside it. */
  bounds: JoystickArea = { ...JOYSTICK_AREA };
  active = false;
  x = 210;
  y = 632;
  offsetX = 0;
  offsetY = 0;
  private restX = 210;
  private restY = 632;
  private engaged = false;
  private dirX = 0;
  private dirY = 0;
  private out: Vec = { x: 0, y: 0 };

  /** Last analog output (0..1 magnitude); zero while idle. Read every frame for smoothing. */
  get value(): Vec {
    return { x: this.out.x, y: this.out.y };
  }

  /** True when a touch at (x, y) would start the stick. */
  contains(x: number, y: number) {
    const b = this.bounds;
    return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
  }

  /** Change the touch area (e.g. safe-area insets). Idle position follows the area. */
  setArea(area: JoystickArea) {
    const left = Math.min(area.left, area.right),
      right = Math.max(area.left, area.right),
      top = Math.min(area.top, area.bottom),
      bottom = Math.max(area.top, area.bottom);
    this.bounds = { left, right, top, bottom };
    this.restX = (left + right) / 2;
    this.restY = clamp(bottom - 48, top, bottom);
    if (this.active) {
      this.x = clamp(this.x, left, right);
      this.y = clamp(this.y, top, bottom);
    } else {
      this.x = this.restX;
      this.y = this.restY;
    }
  }

  /** Touch down: the press point becomes the stick center. Returns false outside the area. */
  begin(x: number, y: number) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !this.contains(x, y))
      return false;
    this.active = true;
    this.x = x;
    this.y = y;
    this.offsetX = this.offsetY = 0;
    this.engaged = false;
    this.dirX = this.dirY = 0;
    this.out = { x: 0, y: 0 };
    return true;
  }

  /** Touch move: returns the analog direction (magnitude 0..1). */
  move(x: number, y: number): Vec {
    if (!this.active || !Number.isFinite(x) || !Number.isFinite(y))
      return { x: 0, y: 0 };
    let dx = x - this.x,
      dy = y - this.y;
    const distance = Math.hypot(dx, dy);
    // Follow only when the thumb leaves the knob's travel; never leave the area.
    if (distance > this.travel) {
      const b = this.bounds;
      this.x = clamp(x - (dx / distance) * this.travel, b.left, b.right);
      this.y = clamp(y - (dy / distance) * this.travel, b.top, b.bottom);
      dx = x - this.x;
      dy = y - this.y;
    }
    const r = Math.hypot(dx, dy);
    const reach = Math.min(this.travel, r);
    this.offsetX = r > 0 ? (dx / r) * reach : 0;
    this.offsetY = r > 0 ? (dy / r) * reach : 0;
    // Dead zone with a little hysteresis so the boundary does not flicker.
    this.engaged = r > (this.engaged ? this.releaseZone : this.deadZone);
    if (!this.engaged) {
      this.dirX = this.dirY = 0;
      this.out = { x: 0, y: 0 };
      return { x: 0, y: 0 };
    }
    // Keep the held direction while the thumb only wobbles sideways a little;
    // near the dead zone a 1-unit wobble would otherwise swing the angle a lot.
    const along = dx * this.dirX + dy * this.dirY,
      side = Math.abs(dx * this.dirY - dy * this.dirX);
    if (!(along > 0 && side <= this.jitter)) {
      this.dirX = dx / r;
      this.dirY = dy / r;
    }
    const magnitude = Math.max(this.minOutput, this.curve(r));
    this.out = { x: this.dirX * magnitude, y: this.dirY * magnitude };
    return { x: this.out.x, y: this.out.y };
  }

  /** Analog response: 0 in the dead zone, minOutput..1 along a smoothstep, 1 from fullAt*travel. */
  curve(r: number) {
    if (r <= this.deadZone) return 0;
    const full = this.travel * this.fullAt;
    const t = clamp((r - this.deadZone) / (full - this.deadZone), 0, 1);
    const s = t * t * (3 - 2 * t);
    return this.minOutput + (1 - this.minOutput) * s;
  }

  /** Release or cancel: back to the idle spot, no output. */
  end() {
    this.active = false;
    this.engaged = false;
    this.x = this.restX;
    this.y = this.restY;
    this.offsetX = this.offsetY = 0;
    this.dirX = this.dirY = 0;
    this.out = { x: 0, y: 0 };
  }
}

/**
 * Per-frame exponential easing of the movement vector: short start/stop ramps
 * (about 0.07-0.09 s) while sideways and reversing components die out quickly,
 * so sharp turns do not swing around in an arc.
 */
export class InputSmoother {
  /** Time constant while speeding up toward the target (s). ~0.07 s to 90 %. */
  readonly startTime = 0.03;
  /** Time constant while slowing down or releasing (s). ~0.06 s to 10 %. */
  readonly stopTime = 0.025;
  /** Time constant for velocity pointing sideways or backward (s). */
  readonly turnTime = 0.016;
  private x = 0;
  private y = 0;

  update(target: Vec, dt: number): Vec {
    if (!(dt > 0) || !Number.isFinite(dt)) return { x: this.x, y: this.y };
    let tx = Number.isFinite(target?.x) ? target.x : 0,
      ty = Number.isFinite(target?.y) ? target.y : 0;
    let tm = Math.hypot(tx, ty);
    if (tm > 1) {
      tx /= tm;
      ty /= tm;
      tm = 1;
    }
    const k = (tau: number) => Math.exp(-dt / tau);
    if (tm < 1e-6) {
      const f = k(this.stopTime);
      this.x *= f;
      this.y *= f;
    } else {
      const ux = tx / tm,
        uy = ty / tm;
      let along = this.x * ux + this.y * uy;
      let px = this.x - along * ux,
        py = this.y - along * uy;
      const fp = k(this.turnTime);
      px *= fp;
      py *= fp;
      const tau =
        along < 0
          ? this.turnTime
          : along < tm
            ? this.startTime
            : this.stopTime;
      along = tm + (along - tm) * k(tau);
      this.x = along * ux + px;
      this.y = along * uy + py;
    }
    if (Math.hypot(this.x - tx, this.y - ty) < 0.002) {
      this.x = tx;
      this.y = ty;
    }
    return { x: this.x, y: this.y };
  }

  reset() {
    this.x = this.y = 0;
  }
}
