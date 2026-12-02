// A large bottom-area stick with a bounded, following center.
export class BoundedJoystick {
  readonly radius = 48;
  readonly knobRadius = 16;
  readonly travel = this.radius - this.knobRadius;
  readonly deadZone = 1;
  readonly bounds = { left: 90, right: 330, top: 548, bottom: 634 };
  active = false;
  x = 210;
  y = 632;
  offsetX = 0;
  offsetY = 0;
  begin(x: number, y: number) {
    const b = this.bounds;
    if (x < b.left || x > b.right || y < b.top || y > b.bottom) return false;
    this.active = true;
    this.x = x;
    this.y = y;
    this.offsetX = this.offsetY = 0;
    return true;
  }
  move(x: number, y: number) {
    if (!this.active) return { x: 0, y: 0 };
    let dx = x - this.x,
      dy = y - this.y;
    const distance = Math.hypot(dx, dy);
    // Follow only when the thumb leaves the knob's travel; never move off the safe area.
    if (distance > this.travel) {
      const b = this.bounds;
      this.x = Math.max(
        b.left,
        Math.min(b.right, x - (dx / distance) * this.travel),
      );
      this.y = Math.max(
        b.top,
        Math.min(b.bottom, y - (dy / distance) * this.travel),
      );
      dx = x - this.x;
      dy = y - this.y;
    }
    const remaining = Math.hypot(dx, dy);
    if (remaining <= this.deadZone) {
      this.offsetX = this.offsetY = 0;
      return { x: 0, y: 0 };
    }
    const reach = Math.min(this.travel, remaining);
    this.offsetX = (dx / remaining) * reach;
    this.offsetY = (dy / remaining) * reach;
    // Enlarging the artwork must not make reaching walking speed harder.
    return { x: dx / remaining, y: dy / remaining };
  }
  end() {
    this.active = false;
    this.x = 210;
    this.y = 632;
    this.offsetX = this.offsetY = 0;
  }
}
