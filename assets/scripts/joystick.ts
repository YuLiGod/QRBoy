// A small floating thumbstick. Its base trails the finger by at most 16 units,
// so reversing never requires dragging back across a distant touch-down point.
export class FloatingJoystick {
  readonly radius = 16;
  readonly deadZone = 3;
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
    if (distance > this.radius) {
      this.x = x - (dx / distance) * this.radius;
      this.y = y - (dy / distance) * this.radius;
    }
    this.offsetX = x - this.x;
    this.offsetY = y - this.y;
    const reach = Math.min(this.radius, distance);
    const power = Math.max(
      0,
      (reach - this.deadZone) / (this.radius - this.deadZone),
    );
    if (distance === 0) return { x: 0, y: 0 };
    return { x: (dx / distance) * power, y: (dy / distance) * power };
  }
  end() {
    this.active = false;
    this.offsetX = this.offsetY = 0;
  }
}
