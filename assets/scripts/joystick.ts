// Floating directional control: a short push starts walking; subsequent short
// strokes steer from the last accepted finger position, not the trailing base.
export class FloatingJoystick {
  readonly radius = 16;
  readonly deadZone = 3;
  readonly fullSpeedDistance = 6;
  readonly steeringDistance = 4;
  active = false;
  x = 0;
  y = 0;
  offsetX = 0;
  offsetY = 0;
  private anchorX = 0;
  private anchorY = 0;
  private output = { x: 0, y: 0 };
  begin(x: number, y: number) {
    this.active = true;
    this.x = this.anchorX = x;
    this.y = this.anchorY = y;
    this.offsetX = this.offsetY = 0;
    this.output = { x: 0, y: 0 };
  }
  move(x: number, y: number) {
    if (!this.active) return { x: 0, y: 0 };
    const dx = x - this.anchorX,
      dy = y - this.anchorY;
    const distance = Math.hypot(dx, dy);
    const previousPower = Math.hypot(this.output.x, this.output.y);
    if (
      distance <= this.deadZone ||
      (previousPower > 0 && distance < this.steeringDistance)
    )
      return { ...this.output };
    const power = Math.max(
      previousPower,
      Math.min(1, distance / this.fullSpeedDistance),
    );
    this.output = { x: (dx / distance) * power, y: (dy / distance) * power };
    this.anchorX = x;
    this.anchorY = y;
    this.offsetX = this.output.x * this.radius;
    this.offsetY = this.output.y * this.radius;
    this.x = x - this.offsetX;
    this.y = y - this.offsetY;
    return { ...this.output };
  }
  end() {
    this.active = false;
    this.offsetX = this.offsetY = 0;
    this.output = { x: 0, y: 0 };
  }
}
