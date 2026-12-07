import { Game } from "../assets/scripts/core.js";
import { HudDesign } from "../assets/scripts/hud-design.js";
import { paintPortrait } from "./art.js";
const design = new HudDesign();
export function paintHud(c: CanvasRenderingContext2D, g: Game, dt: number) {
  const { shapes, texts } = design.draw(g, dt);
  c.save();
  c.lineJoin = "round";
  for (const s of shapes) {
    c.beginPath();
    c.lineWidth = s.kind === "path" ? s.width : 1;
    if (s.kind === "box") c.roundRect(s.x, s.y, s.w, s.h, s.r);
    else if (s.kind === "circle") c.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    else {
      s.points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      if (s.fill) c.closePath();
    }
    if (s.fill) {
      c.fillStyle = s.fill;
      c.fill();
    }
    if (s.stroke) {
      c.strokeStyle = s.stroke;
      c.stroke();
    }
  }
  paintPortrait(c, 40, 39);
  c.textBaseline = "middle";
  for (const t of texts) {
    c.textAlign = t.align ?? "center";
    const x = t.align === "left" ? t.x - t.width / 2 : t.align === "right" ? t.x + t.width / 2 : t.x;
    c.font = `${t.size}px serif`;
    c.fillStyle = t.color;
    c.strokeStyle = "#172822";
    c.lineWidth = 2;
    c.strokeText(t.text, x, t.y, t.width);
    c.fillText(t.text, x, t.y, t.width);
  }
  c.restore();
}
