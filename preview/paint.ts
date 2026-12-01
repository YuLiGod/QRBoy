import { Game, Fighter, TIERS, RULES } from "../assets/scripts/core.js";
export function paint(c: CanvasRenderingContext2D, g: Game) {
  const p = g.player;
  c.clearRect(0, 0, 420, 760);
  const bg = c.createLinearGradient(0, 0, 420, 760);
  bg.addColorStop(0, "#163b3d");
  bg.addColorStop(1, "#0b242a");
  c.fillStyle = bg;
  c.fillRect(0, 0, 420, 760);
  c.strokeStyle = "#ffffff06";
  c.lineWidth = 1;
  for (let x = -760; x < 500; x += 48) {
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x + 760, 760);
    c.stroke();
  }
  for (let y = 0; y < 760; y += 48) {
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(420, y);
    c.stroke();
  }
  for (const [x, y, r] of [
    [45, 190, 22],
    [372, 340, 32],
    [60, 620, 28],
    [345, 680, 19],
  ]) {
    c.fillStyle = "#68847716";
    c.beginPath();
    c.ellipse(x, y, r, r * 0.45, -0.2, 0, Math.PI * 2);
    c.fill();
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
  function person(f: Fighter) {
    const hero = f.kind === "player",
      boss = f.kind === "boss",
      s = boss ? 1.55 : hero ? 1.05 : 0.9;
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
    c.fillStyle = "#09181dcc";
    c.fillRect(f.x - 20, f.y + 26, 40, 4);
    c.fillStyle = hero ? "#83e2bd" : "#ef9283";
    c.fillRect(f.x - 20, f.y + 26, 40 * Math.max(0, f.hp / f.maxHp), 4);
    const blades = g.positions(f);
    for (let i = 0; i < blades.length; i++) {
      const { b, x, y } = blades[i];
      c.save();
      c.translate(x, y);
      c.rotate(f.angle + (i * Math.PI * 2) / f.blades.length + Math.PI / 2);
      c.globalAlpha = b.stun > 0 ? 0.3 : 1;
      c.shadowBlur = f.tier > 0 ? 12 : 3;
      c.shadowColor = TIERS[f.tier];
      c.fillStyle = TIERS[f.tier];
      c.strokeStyle = hero ? "#ffedbc" : "#ff9b97";
      c.lineWidth = hero ? 1 : 2;
      c.beginPath();
      c.moveTo(-5, 15);
      c.quadraticCurveTo(20, -1, 1, -22);
      c.quadraticCurveTo(8, -2, -5, 15);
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
  for (const e of g.enemies) person(e);
  person(p);
  for (const e of g.effects) {
    c.globalAlpha = Math.min(1, e.life * 3);
    c.fillStyle = e.color;
    c.font = "bold 16px sans-serif";
    c.textAlign = "center";
    c.fillText(e.text, e.x, e.y);
  }
  c.globalAlpha = 1;
  c.fillStyle = "#071c22e8";
  c.fillRect(0, 0, 420, 83);
  c.fillStyle = "#f2dbaf";
  c.font = "bold 19px serif";
  c.textAlign = "left";
  c.fillText("千刃小侠", 22, 32);
  c.fillStyle = "#92b6b3";
  c.font = "11px sans-serif";
  c.fillText("竹影试炼 · 第一关", 22, 52);
  c.textAlign = "right";
  c.fillStyle = "#f1dfbd";
  c.font = "bold 16px monospace";
  const remain = Math.max(0, Math.ceil(RULES.bossAt - g.time));
  c.fillText(
    g.bossSpawned
      ? "首领来袭"
      : `${Math.floor(remain / 60)}:${String(remain % 60).padStart(2, "0")}`,
    350,
    32,
  );
  c.fillStyle = "#86aaa7";
  c.font = "10px sans-serif";
  c.fillText("距首领现身", 350, 50);
  c.fillStyle = "#314b48";
  c.fillRect(22, 66, 376, 3);
  c.fillStyle = "#d4b777";
  c.fillRect(22, 66, 376 * Math.min(1, g.xp / g.xpNeed), 3);
  const boss = g.enemies.find((e) => e.kind === "boss");
  if (boss) {
    c.fillStyle = "#061b22dc";
    c.fillRect(90, 91, 240, 25);
    c.fillStyle = "#f09482";
    c.fillRect(95, 111, (230 * boss.hp) / boss.maxHp, 3);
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
    c.fillText("拖动移动，飞刀自动攻击", 210, 606);
  }
}
