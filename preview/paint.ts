// Browser preview renderer (debug tool for core logic). The Cocos renderer is the
// reference; this mirrors it with plain canvas shapes.
import { paintHud } from "./hud.js";
import { Game, Fighter, TIERS, RULES } from "../assets/scripts/core.js";
import { LANDMARKS, MINIMAP } from "../assets/scripts/world.js";
import { CRESCENT } from "../assets/scripts/blade-shape.js";
import { bladeVisual, impactPieces } from "../assets/scripts/feedback.js";
import { FxWorld, telegraphs, effectStyle, particleState, type Telegraph } from "../assets/scripts/fx.js";
import { paintTerrain, paintActor, hasArt, motion } from "./art.js";
export const fx = new FxWorld();
let clock = 0;

function crescent(c: CanvasRenderingContext2D) {
  c.beginPath();
  c.moveTo(...CRESCENT.tip);
  c.bezierCurveTo(...CRESCENT.outer);
  c.bezierCurveTo(...CRESCENT.inner);
  c.closePath();
}

function telegraph(c: CanvasRenderingContext2D, t: Telegraph) {
  c.beginPath();
  if (t.shape === "circle") {
    c.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    if (t.fill) {
      c.fillStyle = t.fill;
      c.fill();
    }
    if (t.stroke) {
      c.strokeStyle = t.stroke;
      c.lineWidth = t.width ?? 2;
      c.stroke();
    }
  } else if (t.shape === "line") {
    c.moveTo(t.x1, t.y1);
    c.lineTo(t.x2, t.y2);
    c.strokeStyle = t.color;
    c.lineWidth = t.width;
    c.lineCap = "round";
    c.stroke();
  } else if (t.shape === "arc") {
    c.arc(t.x, t.y, t.r, t.start, t.end);
    c.strokeStyle = t.color;
    c.lineWidth = t.width;
    c.stroke();
  } else {
    c.fillStyle = t.color;
    c.font = `bold ${t.size}px sans-serif`;
    c.textAlign = "center";
    c.fillText(t.text, t.x, t.y);
  }
}

export function paint(c: CanvasRenderingContext2D, g: Game, dt: number) {
  clock += dt;
  fx.update(dt);
  motion.update(g, dt);
  const p = g.player;
  c.clearRect(0, 0, 420, 760);
  c.fillStyle = "#7a746c";
  c.fillRect(0, 0, 420, 760);
  const camera = g.camera;
  c.save();
  c.translate(-camera.x + fx.shake.x, -camera.y + fx.shake.y);
  paintTerrain(c, g, { left: camera.x, top: camera.y, right: camera.x + 420, bottom: camera.y + 760 });
  for (const spot of LANDMARKS)
    if (g.visible(spot.x, spot.y)) {
      c.fillStyle = "#9bb49d88";
      c.font = "13px serif";
      c.textAlign = "center";
      c.fillText(spot.name, spot.x, spot.y + 52);
    }
  const tele = telegraphs(g, clock);
  for (const t of tele) if (t.layer === "under") telegraph(c, t);
  for (const d of g.drops) {
    c.save();
    c.translate(d.x, d.y);
    c.rotate(Math.PI / 4);
    c.fillStyle = "#84e5cb";
    c.fillRect(-4, -4, 8, 8);
    c.restore();
  }
  for (const drop of [...g.bladeDrops, ...g.absorbingBlades])
    if (g.visible(drop.x, drop.y, 40)) {
      c.save();
      c.translate(drop.x, drop.y + Math.sin(g.time * 3 + drop.id) * 2);
      c.fillStyle = TIERS[drop.tier] + "30";
      c.beginPath();
      c.arc(0, 0, 20, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = TIERS[drop.tier];
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(0, 0, 17, 0, Math.PI * 2);
      c.stroke();
      c.scale(0.58, 0.58);
      c.fillStyle = TIERS[drop.tier];
      crescent(c);
      c.fill();
      c.restore();
    }
  if (g.healingPulse > 0) {
    const t = g.healingPulse / 0.35;
    c.strokeStyle = `rgba(182,255,208,${(0.8 * t).toFixed(3)})`;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(p.x, p.y - 6, 35 - 15 * t, 0, Math.PI * 2);
    c.stroke();
  }
  const actors = [...g.enemies.filter((e) => g.visible(e.x, e.y)), p].sort((a, b) => a.y - b.y);
  for (const f of actors)
    if (!paintActor(c, g, f)) {
      c.fillStyle = f.kind === "player" ? "#f1e9d2" : "#7e939b";
      c.beginPath();
      c.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
      c.fill();
    }
  const blades = (f: Fighter) => {
    for (const { b, x, y, angle } of g.positions(f)) {
      const visual = bladeVisual(b);
      c.save();
      c.translate(x + visual.shake, y);
      c.rotate(angle + Math.PI / 2);
      c.globalAlpha = visual.alpha;
      c.fillStyle = visual.flash ? "#ffffff" : TIERS[b.tier];
      c.strokeStyle = b.tier === 0 ? "#ffffff" : TIERS[b.tier];
      c.lineWidth = 1.8;
      crescent(c);
      c.fill();
      c.stroke();
      c.fillStyle = "#239182";
      c.beginPath();
      c.moveTo(14, -3);
      c.lineTo(17, 0);
      c.lineTo(14, 3);
      c.lineTo(11, 0);
      c.closePath();
      c.fill();
      c.restore();
    }
  };
  for (const e of g.enemies) if (g.visible(e.x, e.y)) blades(e);
  blades(p);
  for (const t of tele) if (t.layer === "over") telegraph(c, t);
  for (const s of g.projectiles) {
    c.fillStyle = s.kind === "dart" ? "#ffcf8a" : "#c9a8ff";
    c.beginPath();
    c.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
    c.fill();
  }
  for (const k of g.knives) {
    c.save();
    c.translate(k.x, k.y);
    c.rotate(Math.atan2(k.vy, k.vx));
    c.scale(0.5, 0.5);
    c.fillStyle = "#eaf7ff";
    crescent(c);
    c.fill();
    c.restore();
  }
  for (const impact of g.impacts)
    for (const part of impactPieces(impact)) {
      c.save();
      c.translate(part.x, part.y);
      c.rotate(part.angle);
      c.globalAlpha = part.alpha;
      c.fillStyle = c.strokeStyle = impact.color;
      c.lineWidth = 2;
      c.beginPath();
      if (impact.broken) {
        c.moveTo(-part.size, -part.size * 0.5);
        c.lineTo(part.size, 0);
        c.lineTo(0, part.size);
        c.closePath();
        c.fill();
      } else {
        c.moveTo(0, 0);
        c.lineTo(part.size, 0);
        c.stroke();
      }
      c.restore();
    }
  for (const q of fx.particles) {
    const s = particleState(q);
    c.save();
    c.globalAlpha = Math.max(0, s.alpha) * (q.sprite === "dot" ? 0.6 : 1);
    c.translate(q.x, q.y);
    c.rotate(q.rot);
    c.fillStyle = c.strokeStyle = q.color;
    c.beginPath();
    if (q.sprite === "ring") {
      c.lineWidth = 2;
      c.arc(0, 0, s.size / 2, 0, Math.PI * 2);
      c.stroke();
    } else if (q.sprite === "square" || q.sprite === "shard") c.fillRect((-s.size * q.stretch) / 2, -s.size / 2, s.size * q.stretch, s.size);
    else {
      c.arc(0, 0, s.size / 2, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }
  c.textAlign = "center";
  for (const e of g.effects) {
    const st = effectStyle(e);
    c.globalAlpha = st.alpha;
    c.fillStyle = e.color;
    c.font = `bold ${Math.round(st.size * st.scale)}px sans-serif`;
    c.fillText(e.text, e.x, e.y);
  }
  c.globalAlpha = 1;
  c.restore();
  if (fx.hurt > 0.01) {
    c.strokeStyle = `rgba(232,41,28,${(fx.hurt * 0.7).toFixed(3)})`;
    c.lineWidth = 36;
    c.strokeRect(0, 0, 420, 760);
  }
  if (fx.flash.alpha > 0.01) {
    c.globalAlpha = fx.flash.alpha;
    c.fillStyle = fx.flash.color;
    c.fillRect(0, 0, 420, 760);
    c.globalAlpha = 1;
  }
  paintHud(c, g, dt);
  const map = MINIMAP;
  c.fillStyle = "#06191de8";
  c.fillRect(map.x - 5, map.y - 5, map.width + 10, map.height + 10);
  c.fillStyle = "#25463f";
  c.fillRect(map.x, map.y, map.width, map.height);
  const rx = map.width / RULES.width,
    ry = map.height / RULES.height;
  c.strokeStyle = "#b7d2bb70";
  c.strokeRect(map.x + camera.x * rx, map.y + Math.max(0, camera.y) * ry, 420 * rx, 760 * ry);
  const mark = (x: number, y: number, r: number, color: string) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(map.x + x * rx, map.y + y * ry, r, 0, Math.PI * 2);
    c.fill();
  };
  for (const spot of LANDMARKS) mark(spot.x, spot.y, 1.5, "#5e8a70");
  for (const enemy of g.enemies) mark(enemy.x, enemy.y, enemy.kind === "boss" ? 3 : 1.8, enemy.kind === "boss" ? "#ffda78" : "#e6897e");
  for (const drop of g.bladeDrops) mark(drop.x, drop.y, 1.8, TIERS[drop.tier]);
  mark(p.x, p.y, 3, "#b1f5d0");
  if (!hasArt()) {
    c.fillStyle = "#e4e9cd";
    c.font = "12px sans-serif";
    c.fillText("美术加载中…", 210, 380);
  }
}
