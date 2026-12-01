import type { Game } from "./core";
export type HudShape =
  | {
      kind: "box";
      x: number;
      y: number;
      w: number;
      h: number;
      r: number;
      fill: string;
      stroke?: string;
    }
  | {
      kind: "path";
      points: number[][];
      fill?: string;
      stroke: string;
      width: number;
    }
  | {
      kind: "circle";
      x: number;
      y: number;
      r: number;
      fill: string;
      stroke: string;
    };
export interface HudText {
  text: string;
  x: number;
  y: number;
  size: number;
  width: number;
  color: string;
}
export class HudDesign {
  private model?: Game;
  private trails = new Map<number, number>();
  draw(g: Game, dt: number) {
    if (this.model !== g) {
      this.model = g;
      this.trails.clear();
    }
    const shapes: HudShape[] = [],
      texts: HudText[] = [];
    const box = (
      x: number,
      y: number,
      w: number,
      h: number,
      fill: string,
      stroke?: string,
      r = 3,
    ) => {
      if (w > 0)
        shapes.push({
          kind: "box",
          x,
          y,
          w,
          h,
          r: Math.min(r, w / 2, h / 2),
          fill,
          stroke,
        });
    };
    const text = (
      text: string,
      x: number,
      y: number,
      size = 12,
      width = 140,
      color = "#f3dfb2",
    ) => texts.push({ text, x, y, size, width, color });
    const path = (
      points: number[][],
      stroke = "#bd9756",
      fill?: string,
      width = 1,
    ) => shapes.push({ kind: "path", points, stroke, fill, width });
    const diamond = (x: number, y: number, r = 4) =>
      path(
        [
          [x, y - r],
          [x + r, y],
          [x, y + r],
          [x - r, y],
          [x, y - r],
        ],
        "#dab873",
        "#dab873",
      );
    const panel = (
      x: number,
      y: number,
      w: number,
      h: number,
      fill = "#173d35",
    ) => {
      const n = 7;
      path(
        [
          [x + n, y],
          [x + w - n, y],
          [x + w, y + n],
          [x + w, y + h - n],
          [x + w - n, y + h],
          [x + n, y + h],
          [x, y + h - n],
          [x, y + n],
          [x + n, y],
        ],
        "#c6a067",
        fill,
        1.3,
      );
      box(x + 4, y + 4, w - 8, h - 8, fill, "#627558", 2);
      for (const a of [x + 9, x + w - 9])
        for (const b of [y + 8, y + h - 8]) diamond(a, b, 1.5);
    };
    const bar = (
      x: number,
      y: number,
      w: number,
      h: number,
      ratio: number,
      fill: string,
      trail = ratio,
    ) => {
      h = Math.max(10, h);
      panel(x, y, w, h, "#172724");
      box(x + 4, y + 4, w - 8, h - 8, "#392a27");
      box(
        x + 4,
        y + 4,
        (w - 8) * Math.max(0, Math.min(1, trail)),
        h - 8,
        "#b89458",
      );
      box(x + 4, y + 4, (w - 8) * Math.max(0, Math.min(1, ratio)), h - 8, fill);
      box(
        x + 5,
        y + 5,
        (w - 10) * Math.max(0, Math.min(1, ratio)),
        2,
        "#f6d5aa",
      );
      diamond(x - 2, y + h / 2, 3);
      diamond(x + w + 2, y + h / 2, 3);
    };
    const fieldBar = (
      x: number,
      y: number,
      w: number,
      h: number,
      ratio: number,
      fill: string,
      trail = ratio,
    ) => {
      box(x - 1, y - 1, w + 2, h + 2, "#091b19", "#ecdfba", 3);
      box(x + 1, y + 1, w - 2, h - 2, "#152421", undefined, 2);
      box(
        x + 1,
        y + 1,
        (w - 2) * Math.max(0, Math.min(1, trail)),
        h - 2,
        "#bc9156",
        undefined,
        2,
      );
      box(
        x + 1,
        y + 1,
        (w - 2) * Math.max(0, Math.min(1, ratio)),
        h - 2,
        fill,
        undefined,
        2,
      );
    };
    const trail = (id: number, ratio: number) => {
      const old = this.trails.get(id) ?? ratio,
        value = ratio > old ? ratio : Math.max(ratio, old - dt * 0.45);
      this.trails.set(id, value);
      return value;
    };
    const p = g.player,
      hp = p.hp / p.maxHp;
    // Lacquered jade plaque, cloud curls, inset vermilion life and jade cultivation.
    box(0, 0, 420, 83, "#102b28", undefined, 0);
    panel(5, 5, 410, 73);
    shapes.push({
      kind: "circle",
      x: 40,
      y: 39,
      r: 28,
      fill: "#142e29",
      stroke: "#e1bd76",
    });
    shapes.push({
      kind: "circle",
      x: 40,
      y: 39,
      r: 25,
      fill: "#32564a",
      stroke: "#7b895b",
    });
    for (const x of [13, 331])
      path(
        [
          [x, 16],
          [x + 5, 11],
          [x + 12, 11],
          [x + 16, 16],
          [x + 12, 20],
          [x + 7, 20],
        ],
        "#b89a5c",
      );
    text("千刃小侠", 119, 17, 14, 100);
    text(`第 ${g.level} 境`, 291, 17, 11, 65, "#d3c6a0");
    bar(79, 28, 246, 23, hp, hp < 0.3 ? "#a93138" : "#b94336", trail(p.id, hp));
    text(`气血  ${Math.ceil(p.hp)} / ${p.maxHp}`, 202, 39, 12, 230, "#fff0d6");
    bar(79, 56, 246, 16, Math.min(1, g.xp / g.xpNeed), "#409d82");
    text(`修为  ${g.xp} / ${g.xpNeed}`, 202, 64, 10, 224, "#f5e6bc");
    text(g.elapsed, 354, 55, 13, 48);
    text("存活", 354, 37, 9, 40, "#b8baa0");
    panel(378, 20, 28, 31, "#284b40");
    text("Ⅱ", 392, 36, 17, 25);
    // Bottom jade tablet: visible build status, ten permanent upgrade seals.
    panel(5, 688, 410, 68, "#142f2b");
    text(
      g.furyUntil > g.time
        ? `摧锋 · ${Math.ceil(g.furyUntil - g.time)}秒`
        : g.ultimate === "blood" && p.hp < p.maxHp / 2
          ? "血战 · 浴血"
          : g.buildName,
      68,
      700,
      12,
      110,
      "#e9c27c",
    );
    text(`飞刃 ${p.blades.length}/${g.capacity}`, 174, 700, 11, 96);
    text(
      `暴击 ${Math.round(g.critChance * 100)}% · 吸血 ${Math.round(g.leechRate * 100)}%`,
      307,
      700,
      11,
      164,
      "#c9d9bd",
    );
    g.upgrades.forEach((c, i) => {
      const x = 14 + i * 39,
        rank = g.rank(c.id);
      panel(x, 714, 35, 34, rank ? "#395a47" : "#1c3731");
      text(c.name, x + 17.5, 725, 10, 31, rank ? "#ffdfa0" : "#81917c");
      for (let j = 0; j < 3; j++)
        shapes.push({
          kind: "circle",
          x: x + 10 + j * 7.5,
          y: 740,
          r: 2,
          fill: j < rank ? "#edc576" : "#26382b",
          stroke: j < rank ? "#edc576" : "#677258",
        });
    });
    const alive = new Set([p.id, ...g.enemies.map((e) => e.id)]);
    for (const id of this.trails.keys())
      if (!alive.has(id)) this.trails.delete(id);
    const camera = g.camera;
    for (const e of g.phase === "playing" ? g.enemies : []) {
      const ratio = Math.max(0, e.hp / e.maxHp),
        t = trail(e.id, ratio);
      if (!g.visible(e.x, e.y, 0)) continue;
      const x = e.x - camera.x,
        y = e.y - camera.y;
      if (e.kind === "elite" && e.warn > 0 && e.eliteStyle !== "blade") {
        path(
          [
            [x, y],
            [x + (e.aimX || 0) * 126, y + (e.aimY || 0) * 126],
          ],
          "#ffb96a",
          undefined,
          3,
        );
        shapes.push({
          kind: "circle",
          x,
          y,
          r: 22,
          fill: "#704333",
          stroke: "#ffce87",
        });
      }
      if (e.kind === "elite") {
        const bx = Math.max(7, Math.min(323, x - 45)),
          by = Math.max(124, Math.min(647, y + 49));
        box(bx, by, 90, 35, "#251c18", "#b59a6a", 4);
        text(
          e.eliteStyle === "dash"
            ? "精英 · 疾袭"
            : e.eliteStyle === "ranged"
              ? "精英 · 飞镖"
              : "精英 · 刀卫",
          bx + 45,
          by + 8,
          10,
          84,
          "#eac48b",
        );
        fieldBar(bx + 5, by + 16, 80, 16, ratio, "#ba4641", t);
        text(
          `${Math.ceil(e.hp)} / ${Math.ceil(e.maxHp)}`,
          bx + 45,
          by + 24,
          10,
          75,
          "#fff4dd",
        );
      } else if (e.kind !== "boss" && e.hp < e.maxHp)
        fieldBar(x - 22, y + 35, 44, 7, ratio, "#d16a51", t);
    }
    if (g.phase === "playing") {
      for (const shot of g.projectiles)
        if (g.visible(shot.x, shot.y, 0))
          shapes.push({
            kind: "circle",
            x: shot.x - camera.x,
            y: shot.y - camera.y,
            r: 6,
            fill: "#eb946d",
            stroke: "#ffe6b5",
          });
      if (g.healingPulse > 0) {
        const x = p.x - camera.x,
          y = p.y - camera.y;
        for (let i = 0; i < 3; i++) {
          const angle = g.time * 7 + i * 2.1,
            r = 12 + g.healingPulse * 60;
          path(
            [
              [x + Math.cos(angle) * r, y + Math.sin(angle) * r],
              [x, y],
            ],
            "#ec9aa7",
            undefined,
            1.5,
          );
        }
      }
    }
    const boss = g.enemies.find((e) => e.kind === "boss");
    if (boss) {
      panel(81, 89, 235, 37, "#392d2c");
      text("刀阵统领 · 首领", 198, 99, 11, 224, "#f0c687");
      bar(
        89,
        107,
        219,
        15,
        boss.hp / boss.maxHp,
        "#b83e49",
        this.trails.get(boss.id),
      );
      text(
        `${Math.ceil(boss.hp)} / ${Math.ceil(boss.maxHp)}`,
        198,
        114.5,
        10,
        200,
      );
    }
    if (g.phase === "playing") {
      const x = p.x - camera.x,
        y = p.y - camera.y + 43;
      fieldBar(
        x - 32,
        y,
        64,
        14,
        hp,
        hp < 0.3 ? "#d34545" : "#36a998",
        this.trails.get(p.id),
      );
      text(`${Math.ceil(p.hp)} / ${p.maxHp}`, x, y + 7, 10, 60, "#ffffff");
    }
    return { shapes, texts };
  }
}
