// Fixed bottom-center stick. Only touches in its activation area start movement.
export class FixedJoystick {
  readonly radius = 28;
  readonly activationRadius = 64;
  readonly deadZone = 1;
  active = false;
  readonly x = 210;
  readonly y = 632;
  offsetX = 0;
  offsetY = 0;
  begin(x: number, y: number) {
    if (Math.hypot(x - this.x, y - this.y) > this.activationRadius)
      return false;
    this.active = true;
    this.offsetX = this.offsetY = 0;
    return true;
  }
  move(x: number, y: number) {
    if (!this.active) return { x: 0, y: 0 };
    const dx = x - this.x,
      dy = y - this.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= this.deadZone) {
      this.offsetX = this.offsetY = 0;
      return { x: 0, y: 0 };
    }
    const reach = Math.min(this.radius, distance);
    this.offsetX = (dx / distance) * reach;
    this.offsetY = (dy / distance) * reach;
    // Any deliberate deflection means full walking speed, not accumulated drag.
    return { x: dx / distance, y: dy / distance };
  }
  end() {
    this.active = false;
    this.offsetX = this.offsetY = 0;
  }
}
