import { Game } from "../assets/scripts/core.js";
import { paintPortrait } from "./art.js";
let model: Game | undefined,
  trail = 1,
  lastTime = 0;
export function paintHud(c: CanvasRenderingContext2D, g: Game) {
  const ratio = Math.max(0, g.player.hp / g.player.maxHp),
    dt = Math.max(0, g.time - lastTime);
  lastTime = g.time;
  if (model !== g) {
    model = g;
    trail = ratio;
  }
  trail = ratio > trail ? ratio : Math.max(ratio, trail - dt * 0.42);
  const box = (
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    fill: string,
    stroke?: string,
  ) => {
    c.fillStyle = fill;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = 1.5;
      c.stroke();
    }
  };
  c.save();
  c.fillStyle = "#0b242a";
  c.fillRect(0, 0, 420, 83);
  box(5, 6, 410, 69, 12, "#12352f", "#b58e50");
  box(9, 10, 402, 61, 9, "#183c33", "#56664a");
  box(17, 44, 120, 21, 5, "#943d2b", "#c09651");
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = "bold 23px serif";
  c.fillStyle = "#ffe2a0";
  c.strokeStyle = "#412e1a";
  c.lineWidth = 3;
  c.strokeText("千刃小侠", 77, 28);
  c.fillText("千刃小侠", 77, 28);
  c.font = "11px serif";
  c.fillStyle = "#fff0c1";
  c.fillText("无 尽 生 存", 77, 55);
  c.fillStyle = "#17362d";
  c.strokeStyle = "#edc879";
  c.lineWidth = 2;
  c.beginPath();
  c.arc(162, 35, 25, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  paintPortrait(c, 162, 35);
  box(190, 16, 167, 25, 11, "#2a2922", "#cfb575");
  box(194, 20, 159, 17, 8, "#4b2824");
  if (trail > 0)
    box(
      194,
      20,
      Math.max(1, 159 * trail),
      17,
      Math.min(8, (159 * trail) / 2),
      "#d7a563",
    );
  if (ratio > 0) {
    box(
      194,
      20,
      Math.max(1, 159 * ratio),
      17,
      Math.min(8, (159 * ratio) / 2),
      "#dd4d32",
    );
    box(196, 21, Math.max(1, 155 * ratio), 5, 2, "#ff8e5e");
  }
  c.font = "bold 12px sans-serif";
  c.fillStyle = "#fff4d9";
  c.fillText(`${Math.ceil(g.player.hp)} / ${g.player.maxHp}`, 273, 28);
  c.font = "bold 17px monospace";
  c.fillStyle = "#ffedc5";
  c.fillText(g.elapsed, 317, 56);
  c.strokeStyle = "#ecd9ae";
  c.lineWidth = 2;
  c.beginPath();
  c.arc(271, 56, 7, 0, Math.PI * 2);
  c.stroke();
  c.beginPath();
  c.moveTo(271, 52);
  c.lineTo(271, 56);
  c.lineTo(275, 56);
  c.stroke();
  box(12, 77, 396, 4, 2, "#344e3a");
  if (g.xp > 0)
    box(12, 77, 396 * Math.min(1, g.xp / g.xpNeed), 4, 2, "#dfbf79");
  c.restore();
}
