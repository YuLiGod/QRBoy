// A conventional virtual stick. The touch-down center stays fixed until release;
// holding a deflection keeps walking indefinitely without further move events.
export class FloatingJoystick {
  readonly radius = 16;
  readonly deadZone = 1;
  active = false;
  x = 0;
  y = 0;
  offsetX = 0;
  offsetY = 0;
  begin(x: number, y: number) {
    this.active = true;
    this.x = x;
    this.y = y;
    this.offsetX = this.offsetY = 0;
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
