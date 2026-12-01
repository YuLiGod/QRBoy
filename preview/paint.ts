import { paintHud } from "./hud.js";
import { Game, Fighter, TIERS, RULES } from "../assets/scripts/core.js";
import { LANDMARKS, MINIMAP } from "../assets/scripts/world.js";
import { CRESCENT } from "../assets/scripts/blade-shape.js";
import { bladeVisual, impactPieces } from "../assets/scripts/feedback.js";
import { paintTerrain, paintActor, hasArt } from "./art.js";
export function paint(c: CanvasRenderingContext2D, g: Game) {
  const p = g.player;
  c.clearRect(0, 0, 420, 760);
  const bg = c.createLinearGradient(0, 0, 420, 760);
  bg.addColorStop(0, "#647252");
  bg.addColorStop(1, "#526448");
  c.fillStyle = bg;
  c.fillRect(0, 0, 420, 760);
  const camera = g.camera;
  c.save();
  c.beginPath();
  c.rect(0, 83, 420, 640);
  c.clip();
  c.translate(-camera.x, -camera.y);
  paintTerrain(c, g);
  c.strokeStyle = "#89af8a80";
  c.lineWidth = 3;
  c.strokeRect(0, 0, RULES.width, RULES.height);
  c.lineWidth = 1;
  for (const spot of LANDMARKS)
    if (!hasArt() && g.visible(spot.x, spot.y)) {
      c.fillStyle = "#64876922";
      c.beginPath();
      c.ellipse(spot.x, spot.y, 75, 43, 0, 0, Math.PI * 2);
      c.fill();
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4;
        c.fillStyle = i % 2 ? "#345c4d" : "#436351";
        c.beginPath();
        c.arc(
          spot.x + Math.cos(a) * 52,
          spot.y + Math.sin(a) * 36,
          7 + (i % 3) * 3,
          0,
          Math.PI * 2,
        );
        c.fill();
      }
      c.fillStyle = "#9bb49d88";
      c.font = "13px serif";
      c.textAlign = "center";
      c.fillText(spot.name, spot.x, spot.y + 52);
    }
  c.save();
  c.translate(p.x, p.y);
  c.strokeStyle = "#d8e6cf12";
  c.setLineDash([3, 8]);
  c.beginPath();
  c.arc(0, 0, p.orbit, 0, Math.PI * 2);
  c.stroke();
  c.restore();
  for (const d of g.drops) {
    c.save();
    c.translate(d.x, d.y);
    c.rotate(Math.PI / 4);
    c.shadowBlur = 9;
    c.shadowColor = "#66e5cb";
    c.fillStyle = "#84e5cb";
    c.fillRect(-4, -4, 8, 8);
    c.restore();
  }
  for (const drop of [...g.bladeDrops, ...g.absorbingBlades])
    if (g.visible(drop.x, drop.y, 40)) {
      c.save();
      c.translate(drop.x, drop.y + Math.sin(g.time * 3 + drop.id) * 2);
      c.shadowColor = TIERS[drop.tier];
      c.shadowBlur = 14;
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
      c.beginPath();
      c.moveTo(...CRESCENT.tip);
      c.bezierCurveTo(...CRESCENT.outer);
      c.bezierCurveTo(...CRESCENT.inner);
      c.closePath();
      c.fill();
      c.restore();
    }
  function person(f: Fighter) {
    const hero = f.kind === "player",
      boss = f.kind === "boss",
      s = boss ? 1.55 : hero ? 1.05 : 0.9;
    if (!paintActor(c, g, f)) {
      c.save();
      c.translate(f.x, f.y);
      c.scale(s, s);
      c.globalAlpha = f.invincible > 0 ? 0.55 : 1;
      c.fillStyle = "#0005";
      c.beginPath();
      c.ellipse(0, 15, 18, 7, 0, 0, 7);
      c.fill();
      if (boss && f.warn > 0) {
        c.save();
        c.scale(1 / s, 1 / s);
        c.fillStyle = "#ff6f6f25";
        c.strokeStyle = "#ff9d86";
        c.lineWidth = 2;
        c.beginPath();
        c.arc(0, 0, 145, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        c.fillStyle = "#fff0c9";
        c.font = "bold 15px sans-serif";
        c.textAlign = "center";
        c.fillText("散刃 · 离开红圈", 0, -110);
        c.restore();
      }
      c.fillStyle = hero
        ? "#f1e9d2"
        : boss
          ? "#ac5354"
          : f.kind === "guard"
            ? "#829390"
            : "#6c8090";
      c.beginPath();
      c.moveTo(-10, -4);
      c.lineTo(13, -4);
      c.lineTo(19, 16);
      c.quadraticCurveTo(0, 23, -18, 15);
      c.closePath();
      c.fill();
      c.fillStyle = hero ? "#57b9ad" : "#c59b74";
      c.fillRect(-3, -2, 6, 20);
      c.fillStyle = "#17242b";
      c.fillRect(-11, 3, 23, 4);
      c.fillStyle = "#efd0a5";
      c.beginPath();
      c.arc(0, -13, 12, 0, 7);
      c.fill();
      c.fillStyle = "#18252e";
      c.beginPath();
      c.arc(0, -18, 12, Math.PI, Math.PI * 2);
      c.lineTo(11, -10);
      c.lineTo(4, -17);
      c.lineTo(-7, -11);
      c.lineTo(-12, -11);
      c.fill();
      c.beginPath();
      c.arc(1, -30, 5, 0, 7);
      c.fill();
      c.strokeStyle = hero ? "#ef8571" : "#af7c79";
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(4, -26);
      c.quadraticCurveTo(18, -25, 20 + Math.sin(g.time * 6) * 5, -15);
      c.stroke();
      c.fillStyle = "#25343b";
      c.fillRect(-7, -13, 3, 3);
      c.fillRect(5, -13, 3, 3);
      c.restore();
    } else if (boss && f.warn > 0) {
      c.fillStyle = "#ff6f6f25";
      c.strokeStyle = "#ff9d86";
      c.lineWidth = 2;
      c.beginPath();
      c.arc(f.x, f.y, 145, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
    c.fillStyle = "#09181dcc";
    const barY = f.y + (boss ? 57 : f.kind === "elite" ? 46 : hero ? 39 : 35);
    c.beginPath();
    c.roundRect(f.x - 22, barY - 1, 44, 6, 3);
    c.fill();
    c.fillStyle = hero ? "#83e2bd" : "#ef9283";
    c.beginPath();
    c.roundRect(
      f.x - 20,
      barY,
      Math.max(1, 40 * Math.max(0, f.hp / f.maxHp)),
      4,
      2,
    );
    c.fill();
    const blades = g.positions(f);
    for (let i = 0; i < blades.length; i++) {
      const { b, x, y, angle } = blades[i];
      c.save();
      const visual = bladeVisual(b);
      c.translate(x + visual.shake, y);
      c.rotate(angle + Math.PI / 2);
      c.globalAlpha = visual.alpha;
      c.shadowBlur = 12;
      c.shadowColor = TIERS[b.tier];
      c.fillStyle = visual.flash ? "#ffffff" : TIERS[b.tier];
      c.strokeStyle = b.tier === 0 ? "#ffffff" : TIERS[b.tier];
      c.lineWidth = 1.8;
      c.beginPath();
      c.moveTo(...CRESCENT.tip);
      c.bezierCurveTo(...CRESCENT.outer);
      c.bezierCurveTo(...CRESCENT.inner);
      c.closePath();
      c.fill();
      c.stroke();
      c.shadowBlur = 0;
      c.strokeStyle = "#fff4cd";
      c.lineWidth = 1.3;
      c.beginPath();
      c.moveTo(...CRESCENT.gleamStart);
      c.bezierCurveTo(...CRESCENT.gleam);
      c.stroke();
      c.fillStyle = "#239182";
      c.strokeStyle = "#f4da9a";
      c.lineWidth = 0.8;
      c.beginPath();
      c.moveTo(14, -3);
      c.lineTo(17, 0);
      c.lineTo(14, 3);
      c.lineTo(11, 0);
      c.closePath();
      c.fill();
      c.stroke();
      if (b.hp < b.maxHp) {
        c.shadowBlur = 0;
        c.strokeStyle = "#233f48";
        c.beginPath();
        c.moveTo(3, -9);
        c.lineTo(8, -3);
        c.lineTo(3, 1);
        c.stroke();
      }
      c.restore();
    }
  }
  for (const e of g.enemies) if (g.visible(e.x, e.y)) person(e);
  person(p);
  for (const impact of g.impacts) {
    if (!g.visible(impact.x, impact.y, 30)) continue;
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
  }
  for (const e of g.effects) {
    c.globalAlpha = Math.min(1, e.life * 3);
    c.fillStyle = e.color;
    c.font = "bold 16px sans-serif";
    c.textAlign = "center";
    c.fillText(e.text, e.x, e.y);
  }
  c.globalAlpha = 1;
  c.restore();
  paintHud(c, g);
  const map = MINIMAP;
  c.fillStyle = "#06191de8";
  c.fillRect(map.x - 5, map.y - 5, map.width + 10, map.height + 10);
  c.fillStyle = "#25463f";
  c.fillRect(map.x, map.y, map.width, map.height);
  const rx = map.width / RULES.width,
    ry = map.height / RULES.height;
  c.strokeStyle = "#b7d2bb70";
  c.strokeRect(
    map.x + camera.x * rx,
    map.y + (camera.y + 83) * ry,
    420 * rx,
    640 * ry,
  );
  const mark = (x: number, y: number, r: number, color: string) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(map.x + x * rx, map.y + y * ry, r, 0, Math.PI * 2);
    c.fill();
  };
  for (const spot of LANDMARKS) mark(spot.x, spot.y, 1.5, "#5e8a70");
  for (const enemy of g.enemies)
    mark(
      enemy.x,
      enemy.y,
      enemy.kind === "boss" ? 3 : 1.8,
      enemy.kind === "boss" ? "#ffda78" : "#e6897e",
    );
  for (const drop of [...g.bladeDrops, ...g.absorbingBlades])
    mark(drop.x, drop.y, 1.8, TIERS[drop.tier]);
  mark(p.x, p.y, 3, "#b1f5d0");
  const boss = g.enemies.find((e) => e.kind === "boss");
  if (boss) {
    c.fillStyle = "#061b22dc";
    c.fillRect(90, 91, 220, 25);
    c.fillStyle = "#f09482";
    c.fillRect(95, 111, (210 * boss.hp) / boss.maxHp, 3);
    c.fillStyle = "#f3d0b8";
    c.font = "11px sans-serif";
    c.textAlign = "center";
    c.fillText("刀阵统领", 210, 105);
  }
  c.fillStyle = "#071c22e8";
  c.fillRect(0, 723, 420, 37);
  c.fillStyle = "#a4c5ba";
  c.font = "11px sans-serif";
  c.textAlign = "left";
  c.fillText(
    `境界 ${g.level}  ·  飞刃 ${p.blades.length}/${g.capacity}  ·  坚韧 ${g.toughness}`,
    20,
    746,
  );
  c.textAlign = "right";
  c.fillStyle = TIERS[p.tier];
  c.fillText(
    ["凡铁", "青锋", "玄刃", "紫霄", "金阙"][p.tier] +
      (g.equipment ? " · 鸿运符" : ""),
    400,
    746,
  );
  if (g.time < 6) {
    c.fillStyle = "#09272bd9";
    c.beginPath();
    c.roundRect(76, 580, 268, 42, 16);
    c.fill();
    c.fillStyle = "#e4e9cd";
    c.textAlign = "center";
    c.font = "13px sans-serif";
    c.fillText("轻推轮盘移动 · 绿点是你，红点是怪", 210, 606);
  }
}
