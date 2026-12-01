import { Impact, Blade } from "./core";
// Visual-only offsets: no change to physical positions, damage or movement.
export function bladeVisual(b: Blade) {
  return {
    flash: b.flash > 0,
    shake:
      b.flash > 0 ? (Math.sin((0.1 - b.flash) * 150) * 2.5 * b.flash) / 0.1 : 0,
    alpha: b.flash > 0 ? 1 : b.stun > 0 ? 0.25 : 1,
  };
}
export function impactPieces(e: Impact) {
  const t = 1 - e.life / e.duration;
  return Array.from({ length: e.broken ? 6 : 8 }, (_, i) => {
    const a = (i * Math.PI * 2) / (e.broken ? 6 : 8) + e.seed * 0.73;
    const distance = (e.broken ? 42 : 27) * t;
    return {
      x: e.x + Math.cos(a) * distance,
      y: e.y + Math.sin(a) * distance + (e.broken ? 22 * t * t : 0),
      angle: a + (e.broken ? t * 5 : 0),
      size: (e.broken ? 5 : 7) * (1 - t * 0.65),
      alpha: 1 - t,
    };
  });
}
