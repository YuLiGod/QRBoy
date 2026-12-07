// Battle HUD description shared by Cocos (GameHud.ts) and the browser preview (preview/hud.ts).
// Pure logic: produces shapes and texts in design units (x right, y down from the top of the
// visible area). The HUD is split into layers with a change key so the Cocos side only
// redraws a layer when its key changes.
import type { Game } from "./core.ts";
import { ENEMIES, MAX_RANK, OPTIONS } from "./config.ts";
import { hudLayout, type Capsule, type HudLayout } from "./ui-layout.ts";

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
  /** Horizontal alignment inside the [x - width/2, x + width/2] box (default centre). */
  align?: "left" | "center" | "right";
  /** Box height for wrapped multi-line text (default size + 8). */
  height?: number;
}
/** Visible area: height ≥ 760, safe paddings, optional WeChat capsule. */
export interface HudView {
  height: number;
  top: number;
  bottom: number;
  capsule?: Capsule | null;
}
export type HudLayerId = "field" | "frame" | "stats" | "seals" | "boss" | "banner";
export interface HudLayer {
  id: HudLayerId;
  /** Same key as last frame → shapes/texts unchanged (they are left empty when skipped). */
  key: string;
  skipped: boolean;
  shapes: HudShape[];
  texts: HudText[];
}
/** Draw order (back to front). */
export const HUD_LAYERS: HudLayerId[] = ["field", "frame", "stats", "seals", "boss", "banner"];

/** Seconds the wave banner stays up. */
export const BANNER_TIME = 2.6;

/** Shape / text collector in design units (also used by GameUI screens). */
export class HudPen {
  shapes: HudShape[] = [];
  texts: HudText[] = [];
  box(x: number, y: number, w: number, h: number, fill: string, stroke?: string, r = 3) {
    if (w > 0)
      this.shapes.push({ kind: "box", x, y, w, h, r: Math.max(0, Math.min(r, w / 2, h / 2)), fill, stroke });
  }
  text(
    text: string,
    x: number,
    y: number,
    size = 12,
    width = 140,
    color = "#f3dfb2",
    extra?: { align?: HudText["align"]; height?: number },
  ) {
    const t: HudText = { text, x, y, size, width, color };
    if (extra?.align && extra.align !== "center") t.align = extra.align;
    if (extra?.height) t.height = extra.height;
    this.texts.push(t);
  }
  path(points: number[][], stroke = "#bd9756", fill?: string, width = 1) {
    this.shapes.push({ kind: "path", points, stroke, fill, width });
  }
  circle(x: number, y: number, r: number, fill: string, stroke: string) {
    this.shapes.push({ kind: "circle", x, y, r, fill, stroke });
  }
  diamond(x: number, y: number, r = 4, color = "#dab873") {
    this.path(
      [
        [x, y - r],
        [x + r, y],
        [x, y + r],
        [x - r, y],
        [x, y - r],
      ],
      color,
      color,
    );
  }
  panel(x: number, y: number, w: number, h: number, fill = "#173d35") {
    const n = 7;
    this.path(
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
    this.box(x + 4, y + 4, w - 8, h - 8, fill, "#627558", 2);
    for (const a of [x + 9, x + w - 9]) for (const b of [y + 8, y + h - 8]) this.diamond(a, b, 1.5);
  }
  bar(x: number, y: number, w: number, h: number, ratio: number, fill: string, trail = ratio) {
    h = Math.max(10, h);
    const r = clamp01(ratio),
      t = clamp01(trail);
    this.panel(x, y, w, h, "#172724");
    this.box(x + 4, y + 4, w - 8, h - 8, "#392a27");
    this.box(x + 4, y + 4, (w - 8) * t, h - 8, "#b89458");
    this.box(x + 4, y + 4, (w - 8) * r, h - 8, fill);
    this.box(x + 5, y + 5, (w - 10) * r, 2, "#f6d5aa");
    this.diamond(x - 2, y + h / 2, 3);
    this.diamond(x + w + 2, y + h / 2, 3);
  }
  fieldBar(x: number, y: number, w: number, h: number, ratio: number, fill: string, trail = ratio) {
    this.box(x - 1, y - 1, w + 2, h + 2, "#091b19", "#ecdfba", 3);
    this.box(x + 1, y + 1, w - 2, h - 2, "#152421", undefined, 2);
    this.box(x + 1, y + 1, (w - 2) * clamp01(trail), h - 2, "#bc9156", undefined, 2);
    this.box(x + 1, y + 1, (w - 2) * clamp01(ratio), h - 2, fill, undefined, 2);
  }
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));

export class HudDesign {
  private model?: Game;
  private trails = new Map<number, number>();
  private view: HudView = { height: 760, top: 0, bottom: 0, capsule: null };
  private frame: HudLayout = hudLayout({ width: 420, height: 760, top: 0, bottom: 0 });
  private viewKey = "760|0|0|-";
  private wave = "";
  private waveAge = BANNER_TIME;

  /** Change the visible area (Cocos: from GameUI.layout). */
  setView(view: HudView) {
    this.view = { ...view };
    const c = view.capsule;
    this.frame = hudLayout({ width: 420, height: view.height, top: view.top, bottom: view.bottom }, c);
    this.viewKey = `${view.height}|${view.top}|${view.bottom}|${c ? [c.left, c.top, c.right, c.bottom].join(",") : "-"}`;
  }
  get layout() {
    return this.frame;
  }

  /** All layers flattened (browser preview and tests). */
  draw(g: Game, dt: number) {
    const shapes: HudShape[] = [],
      texts: HudText[] = [];
    for (const l of this.layers(g, dt)) {
      shapes.push(...l.shapes);
      texts.push(...l.texts);
    }
    return { shapes, texts };
  }

  /**
   * Build every layer whose key differs from `previous[id]` (all of them when omitted).
   * Trails and the wave banner clock advance by `dt` on every call.
   */
  layers(g: Game, dt: number, previous?: Partial<Record<HudLayerId, string>>): HudLayer[] {
    if (this.model !== g) {
      this.model = g;
      this.trails.clear();
      this.wave = g.waveName;
      this.waveAge = g.time < 1 && g.waveName ? 0 : BANNER_TIME;
    }
    if (g.waveName !== this.wave) {
      this.wave = g.waveName;
      this.waveAge = g.waveName ? 0 : BANNER_TIME;
    }
    if (g.phase === "playing") this.waveAge += dt;
    const p = g.player,
      hp = p.hp / p.maxHp,
      hpTrail = this.trail(p.id, hp, dt),
      F = this.frame;
    const status =
      g.furyUntil > g.time
        ? `摧锋 · ${Math.ceil(g.furyUntil - g.time)}秒`
        : g.ultimate === "blood" && p.hp < p.maxHp / 2
          ? "血战 · 浴血"
          : g.buildName;
    const boss = g.enemies.find((e) => e.kind === "boss");
    const bannerAlpha = g.phase === "playing" ? this.bannerAlpha() : 0;
    const keys: Record<HudLayerId, string> = {
      field: `${this.viewKey}|${g.phase}|${g.time}|${g.enemies.length}|${p.hp}`,
      frame: this.viewKey,
      stats: [
        this.viewKey,
        Math.ceil(p.hp),
        p.maxHp,
        hpTrail.toFixed(3),
        g.xp,
        g.xpNeed,
        g.level,
        g.elapsed,
        g.revives,
        status,
        p.blades.length,
        g.capacity,
        Math.round(g.critChance * 100),
        Math.round(g.leechRate * 100),
      ].join("|"),
      seals: `${this.viewKey}|${OPTIONS.map((c) => g.rank(c.id)).join(",")}`,
      boss: boss
        ? `${this.viewKey}|${Math.ceil(boss.hp)}|${Math.ceil(boss.maxHp)}|${(this.trails.get(boss.id) ?? 1).toFixed(3)}|${boss.bossPhase}|${boss.enraged}`
        : `${this.viewKey}|none`,
      banner: `${this.viewKey}|${this.wave}|${bannerAlpha.toFixed(2)}`,
    };
    const out: HudLayer[] = [];
    for (const id of HUD_LAYERS) {
      const key = keys[id];
      const skipped = !!previous && previous[id] === key;
      // Field trails must advance even when the layer is not rebuilt this frame.
      if (skipped) {
        out.push({ id, key, skipped, shapes: [], texts: [] });
        continue;
      }
      const pen = new HudPen();
      if (id === "field") this.field(pen, g, dt);
      else if (id === "frame") this.drawFrame(pen, F);
      else if (id === "stats") this.stats(pen, g, F, hp, hpTrail, status);
      else if (id === "seals") this.seals(pen, g, F);
      else if (id === "boss") this.boss(pen, boss, F);
      else this.banner(pen, F, bannerAlpha);
      out.push({ id, key, skipped, shapes: pen.shapes, texts: pen.texts });
    }
    return out;
  }

  private trail(id: number, ratio: number, dt: number) {
    const old = this.trails.get(id) ?? ratio,
      value = ratio > old ? ratio : Math.max(ratio, old - dt * 0.45);
    this.trails.set(id, value);
    return value;
  }
  private bannerAlpha() {
    const t = this.waveAge;
    if (!this.wave || t >= BANNER_TIME) return 0;
    return Math.max(0, Math.min(1, 0.3 + t / 0.3, (BANNER_TIME - t) / 0.6));
  }

  // Lacquered jade plaques: background bands, portrait ring, static captions.
  private drawFrame(k: HudPen, F: HudLayout) {
    const T = F.top,
      R = F.plaqueRight,
      B = F.bottomY;
    k.box(0, 0, 420, T + 83, "#102b28", undefined, 0);
    k.panel(5, T + 5, R - 5, 73);
    k.circle(40, T + 39, 28, "#142e29", "#e1bd76");
    k.circle(40, T + 39, 25, "#32564a", "#7b895b");
    for (const x of F.narrow ? [13] : [13, R - 84])
      k.path(
        [
          [x, T + 16],
          [x + 5, T + 11],
          [x + 12, T + 11],
          [x + 16, T + 16],
          [x + 12, T + 20],
          [x + 7, T + 20],
        ],
        "#b89a5c",
      );
    k.text("千刃小侠", 119, T + 17, 14, 100);
    if (F.side) k.panel(F.side.x, F.side.y, F.side.w, F.side.h, "#173d35");
    else k.text("存活", F.clock.x, T + 37, 9, 40, "#b8baa0");
    k.panel(F.pause.x, F.pause.y, F.pause.w, F.pause.h, "#284b40");
    k.text("Ⅱ", F.pause.x + F.pause.w / 2, F.pause.y + F.pause.h / 2, 17, 25);
    // Bottom band: build status row and the eight upgrade seals.
    k.box(0, B + 40, 420, F.height - B - 40, "#0b242a", undefined, 0);
    k.panel(5, B + 3, 410, 74, "#142f2b");
  }

  private stats(k: HudPen, g: Game, F: HudLayout, hp: number, hpTrail: number, status: string) {
    const p = g.player,
      T = F.top,
      w = F.barRight - 79,
      cx = 79 + w / 2,
      B = F.bottomY;
    k.text(`第 ${g.level} 境`, F.levelX, T + 17, 11, 65, "#d3c6a0");
    if (g.revives > 0) k.text(`还魂 ×${g.revives}`, (119 + 50 + F.levelX - 32) / 2, T + 17, 10, 56, "#f0a08c");
    k.bar(79, T + 28, w, 23, hp, hp < 0.3 ? "#a93138" : "#b94336", hpTrail);
    k.text(`气血  ${Math.ceil(p.hp)} / ${Math.round(p.maxHp)}`, cx, T + 39, 12, w - 16, "#fff0d6");
    k.bar(79, T + 56, w, 16, Math.min(1, g.xp / g.xpNeed), "#409d82");
    k.text(`修为  ${g.xp} / ${g.xpNeed}`, cx, T + 64, 10, w - 22, "#f5e6bc");
    k.text(g.elapsed, F.clock.x, F.clock.y, 13, F.side ? 44 : 48);
    k.text(status, 68, B + 15, 12, 110, "#e9c27c");
    k.text(`飞刃 ${p.blades.length}/${g.capacity}`, 176, B + 15, 11, 96);
    k.text(
      `暴击 ${Math.round(g.critChance * 100)}% · 吸血 ${Math.round(g.leechRate * 100)}%`,
      312,
      B + 15,
      11,
      164,
      "#c9d9bd",
    );
  }

  private seals(k: HudPen, g: Game, F: HudLayout) {
    const y = F.bottomY + 27,
      step = 50.5;
    OPTIONS.forEach((c, i) => {
      const x = 12 + i * step,
        w = 46,
        rank = Math.min(MAX_RANK, g.rank(c.id));
      k.panel(x, y, w, 44, rank ? "#395a47" : "#1c3731");
      k.text(c.name, x + w / 2, y + 15, 11, w - 6, rank ? "#ffdfa0" : "#81917c");
      for (let j = 0; j < MAX_RANK; j++) {
        const on = j < rank;
        k.circle(x + w / 2 - ((MAX_RANK - 1) * 8) / 2 + j * 8, y + 32, 2.2, on ? "#edc576" : "#26382b", on ? "#edc576" : "#677258");
      }
    });
  }

  // Monster bars, elite name plates and the player's foot bar (follow the world camera).
  private field(k: HudPen, g: Game, dt: number) {
    const p = g.player,
      F = this.frame,
      oy = F.worldY;
    const alive = new Set<number>([p.id]);
    for (const e of g.enemies) alive.add(e.id);
    for (const id of this.trails.keys()) if (!alive.has(id)) this.trails.delete(id);
    const camera = g.camera,
      playing = g.phase === "playing";
    for (const e of g.enemies) {
      const ratio = Math.max(0, e.hp / e.maxHp),
        t = this.trail(e.id, ratio, dt);
      if (!playing || e.kind === "boss" || !g.visible(e.x, e.y, 0)) continue;
      const x = e.x - camera.x,
        y = e.y - camera.y + oy;
      if (e.kind === "elite") {
        let bx = Math.max(7, Math.min(323, x - 45));
        const by = Math.max(F.top + 90, Math.min(F.bottomY - 40, y + 49));
        if (by < F.minimap.y + F.minimap.h + 4 && bx + 90 > F.minimap.x - 4) bx = F.minimap.x - 96;
        k.box(bx, by, 90, 35, "#251c18", "#b59a6a", 4);
        k.text(
          e.eliteStyle === "dash" ? "精英 · 疾袭" : e.eliteStyle === "ranged" ? "精英 · 飞镖" : "精英 · 刀卫",
          bx + 45,
          by + 8,
          10,
          84,
          "#eac48b",
        );
        k.fieldBar(bx + 5, by + 16, 80, 16, ratio, "#ba4641", t);
        k.text(`${Math.ceil(e.hp)} / ${Math.ceil(e.maxHp)}`, bx + 45, by + 24, 10, 75, "#fff4dd");
      } else if (e.hp < e.maxHp) {
        const w = e.radius >= 17 ? 50 : 44;
        k.fieldBar(x - w / 2, y + e.radius + 20, w, 7, ratio, "#d16a51", t);
      }
    }
    if (playing) {
      const hp = p.hp / p.maxHp,
        x = p.x - camera.x,
        y = p.y - camera.y + oy + 43;
      k.fieldBar(x - 32, y, 64, 14, hp, hp < 0.3 ? "#d34545" : "#36a998", this.trails.get(p.id));
      k.text(`${Math.ceil(p.hp)} / ${Math.round(p.maxHp)}`, x, y + 7, 10, 60, "#ffffff");
    }
  }

  private boss(k: HudPen, boss: Game["enemies"][number] | undefined, F: HudLayout) {
    if (!boss) return;
    const T = F.top,
      suffix = boss.enraged ? "狂暴" : boss.bossPhase === 2 ? "二阶" : "首领";
    k.panel(81, T + 89, 235, 37, "#392d2c");
    k.text(`${ENEMIES.boss.name} · ${suffix}`, 198, T + 99, 11, 224, boss.enraged ? "#ff9a7a" : "#f0c687");
    k.bar(89, T + 107, 219, 15, boss.hp / boss.maxHp, "#b83e49", this.trails.get(boss.id));
    k.text(`${Math.ceil(boss.hp)} / ${Math.ceil(boss.maxHp)}`, 198, T + 114.5, 10, 200);
  }

  private banner(k: HudPen, F: HudLayout, alpha: number) {
    if (alpha <= 0) return;
    const y = F.bannerY,
      a = Math.round(alpha * 255)
        .toString(16)
        .padStart(2, "0");
    k.path(
      [
        [56, y - 20],
        [304, y - 20],
        [316, y],
        [304, y + 20],
        [56, y + 20],
        [44, y],
        [56, y - 20],
      ],
      "#d8b46a" + a,
      "#102b28" + (alpha > 0.9 ? "e6" : Math.round(alpha * 230).toString(16).padStart(2, "0")),
      1.5,
    );
    k.box(60, y - 15, 26, 30, "#a8362c" + a, "#f0c98a" + a, 3);
    k.text("波", 73, y, 15, 24, "#fff0d6" + a);
    k.text(this.wave, 192, y, 19, 200, "#f6dca0" + a);
  }
}
