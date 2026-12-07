// All Cocos screens: home, talents, settings, battle HUD, pause, upgrade cards, result.
// Drawn procedurally (Graphics + Label) in the jade-plaque style of the HUD. Created and
// driven by BladeGame (see .agent-work/CONTRACT.md, "GameUI.ts"). Coordinates handed to the
// touch methods are design units: x right, y down, origin at the top-left of the visible area.
import { Node, Graphics, UIOpacity } from "cc";
import type { Game } from "./core.ts";
import { TIERS } from "./config.ts";
import type { MetaState } from "./meta.ts";
import { TALENTS, buyTalent, settleRun, talentCost, talentLevel } from "./meta.ts";
import { Platform, HEALTH_NOTICE, AGE_RATING, DEFAULT_SHARE_TITLE, type Settings } from "./platform.ts";
import { GameHud, TextPool, paint, uiNode } from "./GameHud.ts";
import { HudPen } from "./hud-design.ts";
import {
  Buttons,
  cardLayout,
  clock,
  homeLayout,
  joystickArea,
  normalizeLayout,
  pauseLayout,
  resultLayout,
  settingsLayout,
  splitNotice,
  talentLayout,
  worldOffsetY,
  type Hit,
  type Rect,
} from "./ui-layout.ts";

export interface UIHost {
  /** Current run. */
  model(): Game;
  /** Out-of-run save (the host loads / persists it). */
  meta(): MetaState;
  saveMeta(): void;
  /** Start a new run with metaBonus(meta). */
  startRun(): void;
  /** Leave the run (model.phase non-playing); the UI shows the home screen. */
  goHome(): void;
}
/** Design units: visible height (≥ 760) and safe paddings. */
export interface Layout {
  width: 420;
  height: number;
  top: number;
  bottom: number;
}
export type Screen = "home" | "talents" | "settings" | "battle" | "pause" | "upgrade" | "result";

/** An abandoned run (restart / back home) still banks its coins once it lasted this long (s). */
export const QUIT_SETTLE_AFTER = 15;
/** Input guards (ms) after a screen opens. */
export const GUARD = { upgrade: 500, result: 800, reroll: 350, menu: 150 };

type Style = "cinnabar" | "jade";
interface ButtonSpec {
  id: string;
  rect: Rect;
  text: string;
  style?: Style;
  size?: number;
  enabled?: boolean;
  sub?: string;
}
interface CardView {
  node: Node;
  ink: Graphics;
  texts: TextPool;
  opacity: UIOpacity;
  rect: Rect;
}

const SETTING_ROWS: { key: keyof Settings; name: string; desc: string }[] = [
  { key: "sound", name: "音效", desc: "刀剑碰撞与击破声" },
  { key: "music", name: "音乐", desc: "背景乐曲" },
  { key: "vibration", name: "震动", desc: "受击与碎刀时轻震" },
];

export class GameUI {
  private root: Node;
  private hud: GameHud;
  private layer: Node;
  private ink: Graphics;
  private texts: TextPool;
  private cards: CardView[] = [];
  private view: Layout = { width: 420, height: 760, top: 0, bottom: 0 };
  private current: Screen = "home";
  private buttons = new Buttons();
  private specs: ButtonSpec[] = [];
  private settingsBack: Screen = "home";
  /** Run that has been settled (coins banked). */
  private settled?: Game;
  private result: { coins: number; newBest: boolean; best: MetaState["best"] } = {
    coins: 0,
    newBest: false,
    best: { time: 0, kills: 0, level: 1 },
  };
  private choiceKey = "";
  private age = 0;
  private guardShown = false;
  private lastActive: string | null = null;

  constructor(
    parent: Node,
    private host: UIHost,
  ) {
    this.root = uiNode(parent, "GameUI");
    this.hud = new GameHud(this.root);
    this.layer = uiNode(this.root, "Screen");
    this.ink = this.layer.addComponent(Graphics);
    this.texts = new TextPool(this.layer, () => ({ x: 210, y: this.view.height / 2 }));
    this.layout(this.view);
    this.show("home");
  }

  // ------------------------------------------------------------------ contract
  get screen(): Screen {
    return this.current;
  }
  /** Non-battle screens swallow every touch; in battle only a press on the pause button. */
  get blocking() {
    return this.current !== "battle" || this.buttons.busy;
  }
  /** Joystick touch-down area for the current layout (design units, y down). */
  get joystickArea() {
    return joystickArea(this.view);
  }
  /** Vertical offset of the 760-high world frame inside the visible area. */
  get worldOffsetY() {
    return worldOffsetY(this.view);
  }
  /** Current touch targets (debug / tests). */
  get targets(): Hit[] {
    return this.buttons.list.map((b) => ({ ...b, rect: { ...b.rect } }));
  }
  get inputReadyAt() {
    return this.buttons.guardUntil;
  }

  layout(l: Layout) {
    this.view = normalizeLayout(l);
    let capsule = null;
    try {
      capsule = Platform.menuButton();
    } catch {
      capsule = null;
    }
    this.hud.setView({ height: this.view.height, top: this.view.top, bottom: this.view.bottom, capsule });
    this.texts.invalidate();
    if (this.current === "upgrade") this.buildCards(false);
    this.render();
  }

  touchStart(x: number, y: number, id: number) {
    const now = Date.now();
    if (this.current === "battle") {
      if (this.host.model().phase !== "playing") return false;
      const used = this.buttons.start(x, y, id, now, false);
      if (used) this.pressChanged();
      return used;
    }
    const used = this.buttons.start(x, y, id, now, true);
    this.pressChanged();
    return used;
  }
  touchMove(x: number, y: number, id: number) {
    const used = this.buttons.move(x, y, id);
    if (used) this.pressChanged();
    return used;
  }
  touchEnd(x: number, y: number, id: number) {
    const { owned, fired } = this.buttons.end(x, y, id, Date.now());
    if (owned) this.pressChanged();
    if (fired) this.fire(fired);
    return owned;
  }

  update(dt: number) {
    const g = this.host.model();
    this.follow(g);
    const hudOn = this.current === "battle" || this.current === "pause" || this.current === "upgrade" || this.current === "result";
    this.hud.visible = hudOn;
    if (hudOn) this.hud.update(g, dt);
    this.age += dt;
    if (this.current === "upgrade") this.animateCards();
    if (!this.guardShown && Date.now() >= this.buttons.guardUntil) {
      this.guardShown = true;
      if (this.current === "result") this.render();
    }
    if (this.current === "battle" && this.buttons.list.length) {
      // Pause target follows the HUD layout (capsule / safe area).
      const r = this.hud.layout.pauseHit;
      const b = this.buttons.list[0].rect;
      if (b.x !== r.x || b.y !== r.y || b.w !== r.w || b.h !== r.h) this.buttons.list[0].rect = { ...r };
    }
  }

  onHide() {
    this.buttons.clear();
    const g = this.host.model();
    if (this.current === "battle" && g.phase === "playing") {
      g.pause();
      this.show("pause");
    }
  }

  destroy() {
    this.hud.destroy();
    this.root.destroy();
  }

  // ------------------------------------------------------------------ flow
  /** Keep the screen in step with the model (level-ups, death, external pauses). */
  private follow(g: Game) {
    switch (this.current) {
      case "home":
      case "talents":
        if (g.phase === "playing") g.phase = "paused";
        break;
      case "settings":
        if (this.settingsBack === "home" && g.phase === "playing") g.phase = "paused";
        break;
      case "battle":
        if (g.phase === "upgrade") this.show("upgrade");
        else if (g.phase === "lost") this.show("result");
        else if (g.phase === "paused") this.show("pause");
        break;
      case "pause":
        if (g.phase === "playing") this.show("battle");
        else if (g.phase === "lost") this.show("result");
        else if (g.phase === "upgrade") this.show("upgrade");
        break;
      case "upgrade":
        if (g.phase === "playing") this.show("battle");
        else if (g.phase === "lost") this.show("result");
        else if (g.phase === "paused") this.show("pause");
        else if (this.cardKey(g) !== this.choiceKey) {
          this.buildCards(true);
          this.render();
        }
        break;
      case "result":
        if (g !== this.settled && g.phase === "playing") this.show("battle");
        break;
    }
  }

  private show(screen: Screen) {
    const g = this.host.model();
    if (screen === "result") this.settle(g, "dead");
    this.current = screen;
    this.age = 0;
    this.buttons.set([]);
    const now = Date.now();
    this.buttons.guard(
      now,
      screen === "upgrade" ? GUARD.upgrade : screen === "result" ? GUARD.result : screen === "battle" ? 0 : GUARD.menu,
    );
    this.guardShown = false;
    if (screen === "upgrade") this.buildCards(true);
    else this.clearCards();
    this.render();
  }

  private startRun() {
    const old = this.host.model();
    if (old.phase !== "lost" && old.time >= QUIT_SETTLE_AFTER) this.settle(old, "restart");
    this.host.startRun(); // the host tracks "run_start"
    const g = this.host.model();
    this.choiceKey = "";
    if (g.phase === "paused") g.phase = "playing";
    this.show("battle");
  }

  private goHome() {
    const g = this.host.model();
    if (g.phase !== "lost" && g.time >= QUIT_SETTLE_AFTER) this.settle(g, "quit");
    this.host.goHome();
    this.show("home");
  }

  /** Bank coins once per run. */
  private settle(g: Game, reason: "dead" | "quit" | "restart") {
    if (this.settled === g) return;
    this.settled = g;
    const meta = this.host.meta();
    const r = settleRun(meta, g);
    this.result = { coins: r.coins, newBest: r.newBest, best: { ...meta.best } };
    this.host.saveMeta();
    Platform.track("run_end", {
      reason,
      time: Math.floor(g.time),
      kills: g.kills,
      level: g.level,
      bosses: g.bossesDefeated,
      coins: r.coins,
      best: r.newBest ? 1 : 0,
    });
    if (reason === "dead")
      Platform.setShareContent(`我在《千刃小侠》坚持了 ${clock(g.time)}，斩敌 ${g.kills}，你能撑多久？`);
  }

  private fire(id: string) {
    const g = this.host.model();
    if (id === "pause") {
      if (g.phase === "playing") {
        g.pause();
        this.show("pause");
      }
      return;
    }
    if (id === "start" || id === "again" || id === "restart") return this.startRun();
    if (id === "home") return this.goHome();
    if (id === "talents") return this.show("talents");
    if (id === "settings") {
      this.settingsBack = this.current === "pause" ? "pause" : "home";
      return this.show("settings");
    }
    if (id === "back") return this.show(this.current === "settings" ? this.settingsBack : "home");
    if (id === "resume") {
      if (g.phase === "paused") g.pause();
      return this.show(g.phase === "upgrade" ? "upgrade" : "battle");
    }
    if (id === "share") {
      Platform.share(g.time > 0 ? `我在《千刃小侠》坚持了 ${clock(g.time)}，斩敌 ${g.kills}，你能撑多久？` : DEFAULT_SHARE_TITLE);
      return;
    }
    if (id.startsWith("toggle:")) {
      const key = id.slice(7) as keyof Settings;
      Platform.setSetting(key, !Platform.settings[key]);
      return this.render();
    }
    if (id.startsWith("buy:")) {
      const tid = id.slice(4),
        meta = this.host.meta(),
        cost = talentCost(meta, tid);
      if (buyTalent(meta, tid)) {
        this.host.saveMeta();
        Platform.track("talent_buy", { id: tid, level: talentLevel(meta, tid), cost: cost ?? 0 });
      }
      return this.render();
    }
    if (id === "reroll") {
      if (g.reroll()) {
        this.buttons.guard(Date.now(), GUARD.reroll);
        this.guardShown = false;
        this.buildCards(true);
        this.render();
      }
      return;
    }
    if (id.startsWith("card:")) {
      const choice = g.choices[Number(id.slice(5))];
      if (!choice) return;
      const tier = g.cardTier,
        level = g.level;
      if (g.choose(choice.id)) {
        Platform.track("upgrade_pick", { id: choice.id, tier, level });
        this.show("battle");
      }
    }
  }

  // ------------------------------------------------------------------ rendering
  private pressChanged() {
    const active = this.buttons.active;
    if (active === this.lastActive) return;
    this.lastActive = active;
    if (this.current === "upgrade") this.paintCards();
    if (this.current !== "battle") this.render();
  }

  private render() {
    const pen = new HudPen(),
      specs: ButtonSpec[] = [];
    const g = this.host.model();
    switch (this.current) {
      case "home":
        this.home(pen, specs);
        break;
      case "talents":
        this.talents(pen, specs);
        break;
      case "settings":
        this.settingsScreen(pen, specs);
        break;
      case "battle":
        specs.push({ id: "pause", rect: { ...this.hud.layout.pauseHit }, text: "" });
        break;
      case "pause":
        this.pauseScreen(pen, specs, g);
        break;
      case "upgrade":
        this.upgradeScreen(pen, specs, g);
        break;
      case "result":
        this.resultScreen(pen, specs, g);
        break;
    }
    // Keep the active press across re-renders when the same buttons remain.
    const pressed = this.buttons.pressed;
    const hits: Hit[] = specs.map((s) => ({ id: s.id, rect: s.rect, enabled: s.enabled !== false }));
    if (this.current === "upgrade") this.cards.forEach((c, i) => hits.push({ id: `card:${i}`, rect: c.rect }));
    if (!this.sameHits(hits)) {
      const keep = pressed && hits.some((h) => h.id === pressed);
      if (keep) this.buttons.list = hits;
      else this.buttons.set(hits);
    } else this.buttons.list = hits;
    this.specs = specs;
    for (const s of specs) if (s.text) this.button(pen, s);
    paint(this.ink, pen.shapes, 210, this.view.height / 2);
    this.texts.set(pen.texts);
  }
  private sameHits(hits: Hit[]) {
    const a = this.buttons.list;
    return a.length === hits.length && a.every((h, i) => h.id === hits[i].id);
  }

  private get waiting() {
    return Date.now() < this.buttons.guardUntil;
  }

  private button(k: HudPen, s: ButtonSpec) {
    const r = s.rect,
      on = this.buttons.active === s.id,
      enabled = s.enabled !== false,
      dim = this.current === "result" && this.waiting;
    const n = Math.min(9, r.h / 4),
      y = r.y + (on ? 2 : 0);
    const fill = !enabled
      ? "#2a302c"
      : s.style === "cinnabar"
        ? on
          ? "#b8452f"
          : "#8e2f26"
        : on
          ? "#2f6a58"
          : "#1d4a3e";
    const edge = !enabled ? "#6c7064" : dim ? "#8a7a55" : "#e2bd73";
    if (!on && enabled) k.box(r.x + 2, r.y + 4, r.w - 4, r.h, "#04100e88", undefined, 6);
    k.path(
      [
        [r.x + n, y],
        [r.x + r.w - n, y],
        [r.x + r.w, y + n],
        [r.x + r.w, y + r.h - n],
        [r.x + r.w - n, y + r.h],
        [r.x + n, y + r.h],
        [r.x, y + r.h - n],
        [r.x, y + n],
        [r.x + n, y],
      ],
      edge,
      dim ? fill + "99" : fill,
      1.5,
    );
    k.box(r.x + 4, y + 4, r.w - 8, r.h - 8, "#00000000", enabled ? (s.style === "cinnabar" ? "#f0b48a66" : "#9cc6a866") : "#4a4f48", 2);
    k.diamond(r.x + 1, y + r.h / 2, 2.5, edge);
    k.diamond(r.x + r.w - 1, y + r.h / 2, 2.5, edge);
    const color = !enabled ? "#8c9188" : dim ? "#b9ab8a" : s.style === "cinnabar" ? "#fff0d6" : "#f3dfb2";
    if (s.sub) {
      k.text(s.text, r.x + r.w / 2, y + r.h / 2 - 7, s.size ?? 16, r.w - 12, color);
      k.text(s.sub, r.x + r.w / 2, y + r.h / 2 + 11, 11, r.w - 10, enabled ? "#e8cf96" : "#80857c");
    } else k.text(s.text, r.x + r.w / 2, y + r.h / 2, s.size ?? 17, r.w - 12, color);
  }

  /** Full-screen lacquer backdrop with a thin gold frame inside the safe area. */
  private backdrop(k: HudPen) {
    const H = this.view.height,
      T = this.view.top,
      B = H - this.view.bottom;
    k.box(0, 0, 420, H, "#0f2c27", undefined, 0);
    // Soft vignette at the top and bottom edges.
    k.box(0, 0, 420, T + 24, "#0b2420", undefined, 0);
    k.box(0, B - 8, 420, H - B + 8, "#0b2420", undefined, 0);
    k.path(
      [
        [22, T + 6],
        [398, T + 6],
        [412, T + 20],
        [412, B - 20],
        [398, B - 6],
        [22, B - 6],
        [8, B - 20],
        [8, T + 20],
        [22, T + 6],
      ],
      "#8a7448",
      undefined,
      1.2,
    );
    for (const [x, y] of [
      [22, T + 6],
      [398, T + 6],
      [22, B - 6],
      [398, B - 6],
    ])
      k.diamond(x, y, 3, "#c6a067");
  }
  /** Dim the battle field below the top HUD plaque. */
  private dim(k: HudPen, alpha = "d8") {
    const top = this.view.top + 83;
    k.box(0, top, 420, this.view.height - top, "#05161c" + alpha, undefined, 0);
  }
  private header(k: HudPen, title: string, y: number) {
    k.text(title, 210, y, 24, 220, "#f6dca0");
    k.path(
      [
        [130, y + 20],
        [290, y + 20],
      ],
      "#8d805b",
    );
    k.diamond(210, y + 20, 3, "#dab873");
  }

  private home(k: HudPen, specs: ButtonSpec[]) {
    const L = homeLayout(this.view),
      meta = this.host.meta();
    this.backdrop(k);
    // Age rating badge (适龄提示).
    k.box(L.age.x, L.age.y, L.age.w, L.age.h, "#1d4a3c", "#e2bd73", 4);
    k.text(AGE_RATING, L.age.x + L.age.w / 2, L.age.y + L.age.h / 2, 15, L.age.w - 4, "#fff0d6");
    k.text("适龄提示", L.age.x + L.age.w / 2, L.age.y + L.age.h + 10, 9, 60, "#a9b8a6");
    // Title and blade-ring emblem.
    k.text("千刃小侠", 210, L.title, 46, 300, "#f6dca0");
    k.text("刀 阵 护 身 · 竹 林 求 生", 210, L.subtitle, 13, 260, "#b8c9b0");
    const e = L.emblem;
    k.circle(e.x, e.y, e.r + 10, "#0f2b26", "#5d6e52");
    k.circle(e.x, e.y, e.r, "#163a33", "#e1bd76");
    k.circle(e.x, e.y, e.r - 7, "#1c463c", "#8a7448");
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      k.diamond(e.x + Math.cos(a) * (e.r + 10), e.y + Math.sin(a) * (e.r + 10), 4, TIERS[i % TIERS.length]);
    }
    k.text("刃", e.x, e.y, 42, 70, "#f3dfb2");
    // Best record and coins.
    const r = L.record;
    k.panel(r.x, r.y, r.w, r.h, "#153a33");
    k.text("最 佳 纪 录", 210, r.y + 18, 12, 140, "#e9c27c");
    k.text(
      meta.best.time > 0
        ? `存活 ${clock(meta.best.time)} · 斩敌 ${meta.best.kills} · 第 ${meta.best.level} 境`
        : "尚无纪录 · 初入江湖",
      210,
      r.y + 44,
      15,
      r.w - 24,
      "#fff0d6",
    );
    k.circle(170, r.y + 70, 7, "#c99a3e", "#f6dca0");
    k.box(167.5, r.y + 67.5, 5, 5, "#153a33", undefined, 0);
    k.text(`铜钱  ${meta.coins}`, 242, r.y + 70, 14, 120, "#f0d08a", { align: "left" });
    specs.push(
      { id: "start", rect: L.start, text: "开始游戏", style: "cinnabar", size: 22 },
      { id: "talents", rect: L.talents, text: "天赋", style: "jade" },
      { id: "settings", rect: L.settings, text: "设置", style: "jade" },
    );
    if (meta.best.time <= 0)
      k.text("按住下半屏拖动行走 · 刀阵自动迎敌\n拾取飞刀壮大刀阵 · 升级时三选一", 210, L.help, 12, 320, "#b8c9b0", {
        height: 36,
      });
    // 健康游戏忠告 (always visible on the start screen).
    const lines = splitNotice(HEALTH_NOTICE);
    k.text("健康游戏忠告", 210, L.notice, 12, 160, "#d8b46a");
    lines.forEach((line, i) => k.text(line, 210, L.notice + 18 + i * 16, 11, 392, "#a9b8a6"));
  }

  private talents(k: HudPen, specs: ButtonSpec[]) {
    const meta = this.host.meta(),
      L = talentLayout(this.view, TALENTS.length);
    this.backdrop(k);
    this.header(k, "天赋 · 局外修行", L.title);
    k.circle(170, L.coins, 7, "#c99a3e", "#f6dca0");
    k.box(167.5, L.coins - 2.5, 5, 5, "#10302a", undefined, 0);
    k.text(`铜钱  ${meta.coins}`, 242, L.coins, 15, 120, "#f0d08a", { align: "left" });
    specs.push({ id: "back", rect: L.back, text: "返回", style: "jade", size: 15 });
    TALENTS.forEach((t, i) => {
      const row = L.rows[i],
        lv = talentLevel(meta, t.id),
        cost = talentCost(meta, t.id);
      k.panel(row.x, row.y, row.w, row.h, lv ? "#1b4639" : "#153a33");
      k.circle(row.x + 32, row.y + row.h / 2, 20, "#10302a", lv ? "#e1bd76" : "#7b895b");
      k.text(t.name.slice(0, 1), row.x + 32, row.y + row.h / 2, 18, 30, lv ? "#f6dca0" : "#b8c9b0");
      k.text(t.name, row.x + 62 + 40, row.y + 23, 17, 80, "#fff0d6", { align: "left" });
      k.text(`${lv} / ${t.max} 重`, row.x + 132 + 45, row.y + 24, 11, 90, lv >= t.max ? "#e9c27c" : "#a9b8a6", {
        align: "left",
      });
      for (let j = 0; j < t.max; j++)
        k.diamond(row.x + 196 + j * 10, row.y + 24, 3, j < lv ? "#edc576" : "#3b5246");
      k.text(t.desc, row.x + 62 + 110, row.y + 48, 12, 220, "#c9d9bd", { align: "left" });
      const buy = L.buy(row);
      if (cost === null) specs.push({ id: `buy:${t.id}`, rect: buy, text: "已圆满", style: "jade", size: 14, enabled: false });
      else
        specs.push({
          id: `buy:${t.id}`,
          rect: buy,
          text: "修习",
          sub: `${cost} 铜钱`,
          style: "cinnabar",
          size: 15,
          enabled: meta.coins >= cost,
        });
    });
  }

  private settingsScreen(k: HudPen, specs: ButtonSpec[]) {
    const L = settingsLayout(this.view),
      s = Platform.settings;
    if (this.settingsBack === "pause") this.dim(k, "f0");
    else this.backdrop(k);
    this.header(k, "设置", L.title);
    SETTING_ROWS.forEach((row, i) => {
      const r = L.rows[i],
        on = !!s[row.key],
        pressed = this.buttons.active === `toggle:${row.key}`;
      k.panel(r.x, r.y, r.w, r.h, pressed ? "#21503f" : "#153a33");
      k.text(row.name, r.x + 20 + 40, r.y + 21, 18, 80, "#fff0d6", { align: "left" });
      k.text(row.desc, r.x + 20 + 80, r.y + 42, 11, 160, "#a9b8a6", { align: "left" });
      const sx = r.x + r.w - 76,
        sy = r.y + 17;
      k.box(sx, sy, 58, 24, on ? "#2f7a62" : "#3a3330", on ? "#e2bd73" : "#7a6f5c", 12);
      k.circle(on ? sx + 46 : sx + 12, sy + 12, 9, on ? "#f6dca0" : "#9a9184", "#172822");
      k.text(on ? "开" : "关", on ? sx + 21 : sx + 37, sy + 12, 11, 20, on ? "#fff0d6" : "#c9bfae");
      specs.push({ id: `toggle:${row.key}`, rect: r, text: "" });
    });
    specs.push({ id: "back", rect: L.back, text: "返回", style: "jade" });
  }

  private pauseScreen(k: HudPen, specs: ButtonSpec[], g: Game) {
    const L = pauseLayout(this.view);
    this.dim(k);
    k.panel(L.panel.x, L.panel.y, L.panel.w, L.panel.h, "#123530");
    k.text("稍作休整", 210, L.title, 26, 220, "#f6dca0");
    k.text(`存活 ${g.elapsed} · 斩敌 ${g.kills} · 第 ${g.level} 境`, 210, L.stats, 13, 280, "#c9d9bd");
    const [resume, restart, settings, home] = L.buttons;
    specs.push(
      { id: "resume", rect: resume, text: "继续", style: "cinnabar", size: 19 },
      { id: "restart", rect: restart, text: "重新开始", style: "jade" },
      { id: "settings", rect: settings, text: "设置", style: "jade" },
      { id: "home", rect: home, text: "返回首页", style: "jade" },
    );
  }

  private upgradeScreen(k: HudPen, specs: ButtonSpec[], g: Game) {
    const L = cardLayout(this.view),
      tier = g.cardTier;
    this.dim(k, "e0");
    k.text(g.cardTitle, 210, L.title, 22, 360, g.cardColor);
    if (g.showUpgradeHelp)
      k.text("战斗已暂停，松手选定一张立即变强\n平时银卡，每五级紫卡，每十级金卡", 210, L.help, 13, 360, "#d6dccb", {
        height: 40,
      });
    if (tier === "silver") {
      k.box(L.reroll.x - 4, L.reroll.y - 4, L.reroll.w + 8, L.reroll.h + 8, "#00000000", "#8d805b66", 8);
      specs.push({
        id: "reroll",
        rect: L.reroll,
        text: `重择机缘 · 余 ${g.rerolls} 次`,
        style: "jade",
        size: 14,
        enabled: g.rerolls > 0,
      });
    } else k.text("突破机缘 · 三选其一", 210, L.reroll.y + L.reroll.h / 2, 14, 240, g.cardColor);
  }

  private resultScreen(k: HudPen, specs: ButtonSpec[], g: Game) {
    const L = resultLayout(this.view),
      r = this.result,
      meta = this.host.meta();
    this.dim(k, "e6");
    k.panel(L.panel.x, L.panel.y, L.panel.w, L.panel.h, "#123530");
    k.text("侠 客 力 竭", 210, L.title, 28, 240, "#f6dca0");
    k.text("江湖路远 · 来日再战", 210, L.title + 32, 12, 200, "#a9b8a6");
    if (r.newBest) {
      const s = L.stamp;
      k.box(s.x - 28, s.y - 22, 56, 44, "#a8362c", "#f0c98a", 4);
      k.box(s.x - 24, s.y - 18, 48, 36, "#00000000", "#f0c98a88", 2);
      k.text("新纪录", s.x, s.y, 14, 50, "#fff0d6");
    }
    const rows: [string, string, string?][] = [
      ["存活时间", g.elapsed, r.newBest ? "#ffd36c" : undefined],
      ["斩敌", `${g.kills}`],
      ["击败首领", `${g.bossesDefeated}`],
      ["境界", `第 ${g.level} 境`],
      ["本局铜钱", `+${r.coins}（余 ${meta.coins}）`, "#f0d08a"],
      ["最佳存活", clock(r.best.time), "#c9d9bd"],
    ];
    rows.forEach(([name, value, color], i) => {
      const y = L.rows[i];
      k.text(name, 70 + 50, y, 15, 100, "#b8c9b0", { align: "left" });
      k.text(value, 350 - 90, y, 17, 180, color ?? "#fff0d6", { align: "right" });
      if (i < rows.length - 1)
        k.path(
          [
            [70, y + 17],
            [350, y + 17],
          ],
          "#3d5a4c",
        );
    });
    specs.push(
      { id: "again", rect: L.again, text: "再来一局", style: "cinnabar", size: 21 },
      { id: "home", rect: L.home, text: "返回首页", style: "jade", size: 15 },
      { id: "share", rect: L.share, text: "分享战绩", style: "jade", size: 15 },
    );
  }

  // ------------------------------------------------------------------ upgrade cards
  private cardKey(g: Game) {
    return `${g.level}|${g.rerolls}|${g.choices.map((c) => c.id + c.desc).join(",")}`;
  }
  private clearCards() {
    for (const c of this.cards) c.node.destroy();
    this.cards = [];
  }
  private buildCards(animate: boolean) {
    const g = this.host.model(),
      L = cardLayout(this.view);
    this.choiceKey = this.cardKey(g);
    this.clearCards();
    g.choices.slice(0, 3).forEach((_, i) => {
      const rect = L.cards[i],
        cx = rect.x + rect.w / 2,
        cy = rect.y + rect.h / 2;
      const node = uiNode(this.layer, `Card${i}`);
      node.setPosition(cx - 210, this.view.height / 2 - cy);
      const ink = node.addComponent(Graphics);
      const opacity = node.addComponent(UIOpacity);
      this.cards.push({ node, ink, opacity, rect, texts: new TextPool(node, () => ({ x: cx, y: cy })) });
    });
    if (animate) {
      this.age = 0;
      if (this.current === "upgrade" && this.buttons.guardUntil < Date.now() + 100)
        this.buttons.guard(Date.now(), GUARD.reroll);
    } else this.age = 10;
    this.paintCards();
    this.animateCards();
  }
  private animateCards() {
    this.cards.forEach((c, i) => {
      const t = Math.max(0, Math.min(1, (this.age - i * 0.06) / 0.24)),
        ease = 1 - Math.pow(1 - t, 3),
        pressed = this.buttons.active === `card:${i}`;
      const s = (0.84 + 0.16 * ease) * (pressed ? 1.04 : 1);
      if (c.node.scale.x !== s) c.node.setScale(s, s, 1);
      const a = Math.round(255 * ease);
      if (c.opacity.opacity !== a) c.opacity.opacity = a;
    });
  }
  private paintCards() {
    const g = this.host.model(),
      tier = g.cardTier,
      tint = g.cardColor;
    this.cards.forEach((card, i) => {
      const c = g.choices[i],
        k = new HudPen(),
        { x, y, w, h } = card.rect,
        cx = x + w / 2,
        pressed = this.buttons.active === `card:${i}`;
      if (!c) return;
      if (tier !== "silver")
        for (const pad of [7, 4]) k.box(x - pad, y - pad, w + pad * 2, h + pad * 2, "#00000000", tint + "40", 12);
      const border = tier === "silver" ? 2 : 4;
      k.box(x, y, w, h, tint, undefined, 10);
      k.box(x + border, y + border, w - border * 2, h - border * 2, pressed ? "#11313a" : "#081b22", undefined, 8);
      k.box(x + 6, y + 6, w - 12, h - 12, "#00000000", tint + "aa", 7);
      if (tier !== "silver") k.box(x + 7, y + 7, w - 14, 36, tint + "2a", undefined, 6);
      // Faceted medallion and ornamental separators.
      const my = y + 88,
        hex: number[][] = [];
      for (let n = 0; n <= 6; n++) {
        const a = (Math.PI / 3) * n + Math.PI / 6;
        hex.push([cx + 37 * Math.cos(a), my + 37 * Math.sin(a)]);
      }
      k.path(hex, tint, "#10242e", tier === "silver" ? 2 : 3.5);
      for (const sy of [y + 132, y + 258])
        k.path(
          [
            [x + 18, sy],
            [x + w - 18, sy],
          ],
          "#8d805b",
        );
      k.diamond(cx, y + 3, 7, tint);
      k.text(tier === "silver" ? "银阶 · 基础强化" : tier === "purple" ? "紫霄 · 强化秘法" : "金曜 · 强化机缘", cx, y + 24, 11, 104, tint);
      k.text(c.icon, cx, my, 32, 60, tint);
      k.text(c.name.replace("装备 · ", ""), cx, y + 150, 18, 108, "#ffe3a2");
      if (c.rankText) k.text(c.rankText, cx, y + 172, 11, 108, c.rankText === "新功法" ? "#8fe0b8" : "#d6c48e");
      k.text(c.desc, cx, y + 216, 12, 110, "#e4e6d9", { height: 70 });
      k.text(pressed ? "松手修习" : "按住 · 松手修习", cx, y + 276, 11, 108, pressed ? "#ffe3a2" : "#cfb778");
      paint(card.ink, k.shapes, cx, y + h / 2);
      card.texts.set(k.texts);
    });
  }
}
