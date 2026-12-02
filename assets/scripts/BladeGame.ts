import {
  _decorator,
  Component,
  AudioClip,
  AudioSource,
  resources,
  Node,
  Graphics,
  Color,
  UITransform,
  Label,
  Vec3,
  input,
  Input,
  EventTouch,
  view,
  ResolutionPolicy,
  Camera,
  Canvas,
  Layers,
  game,
  Game as EngineGame,
} from "cc";
import { Game, TIERS, Fighter, RULES, OPTIONS } from "./core";
import { BoundedJoystick } from "./joystick";
import { LANDMARKS, MINIMAP } from "./world";
import { CRESCENT } from "./blade-shape";
import { bladeVisual, impactPieces } from "./feedback";
import { GameHud } from "./GameHud";
import { GameArt } from "./GameArt";
const { ccclass } = _decorator;
@ccclass("BladeGame")
export class BladeGame extends Component {
  private model = new Game();
  private audio!: AudioSource;
  private clips: Partial<Record<"clash" | "break", AudioClip>> = {};
  private soundReadyAt = 0;

  private art!: GameArt;
  private ink!: Graphics;
  private hud!: Label;
  private gameHud!: GameHud;
  private overlay!: Node;
  private landmarkLabels: Label[] = [];
  private lastPhase = "";
  private joystick = new BoundedJoystick();
  private touchId: number | null = null;
  private unfreezeAt = 0;
  onLoad() {
    this.audio = this.node.addComponent(AudioSource);
    for (const name of ["clash", "break"] as const)
      resources.load(`audio/${name}`, AudioClip, (error, clip) => {
        if (!error && this.isValid) this.clips[name] = clip;
      });
    view.enableRetina(true);
    view.setDesignResolutionSize(420, 760, ResolutionPolicy.SHOW_ALL);
    this.node.layer = Layers.Enum.UI_2D;
    const draw = new Node("Arena");
    draw.layer = Layers.Enum.UI_2D;
    this.node.addChild(draw);
    draw.addComponent(UITransform).setContentSize(420, 760);
    this.ink = draw.addComponent(Graphics);
    this.art = new GameArt(this.node);
    this.landmarkLabels = LANDMARKS.map((mark) => {
      const label = this.label(this.node, mark.name, 0, 0, 13);
      label.color = new Color(157, 189, 160, 115);
      return label;
    });
    this.hud = this.label(this.node, "", 0, 333, 15);
    const legend = this.label(this.node, "", 0, -361, 10);
    legend.color = new Color(155, 185, 170, 170);
    this.gameHud = new GameHud(this.node);
    this.overlay = new Node("Choices");
    this.overlay.layer = Layers.Enum.UI_2D;
    this.node.addChild(this.overlay);
    input.on(Input.EventType.TOUCH_START, this.down, this);
    input.on(Input.EventType.TOUCH_MOVE, this.move, this);
    input.on(Input.EventType.TOUCH_END, this.up, this);
    input.on(Input.EventType.TOUCH_CANCEL, this.up, this);
    game.on(EngineGame.EVENT_HIDE, this.hide, this);
  }
  private label(parent: Node, text: string, x: number, y: number, size = 17) {
    const n = new Node("Text");
    n.layer = Layers.Enum.UI_2D;
    parent.addChild(n);
    n.setPosition(x, y);
    n.addComponent(UITransform).setContentSize(390, 70);
    const l = n.addComponent(Label);
    l.string = text;
    l.fontSize = size;
    l.lineHeight = size + 8;
    l.color = new Color("#eeddb9");
    l.horizontalAlign = Label.HorizontalAlign.CENTER;
    l.verticalAlign = Label.VerticalAlign.CENTER;
    return l;
  }
  private hide() {
    this.joystick.end();
    this.touchId = null;
    this.model.input = { x: 0, y: 0 };
    if (this.model.phase === "playing") this.model.pause();
  }
  private down(e: EventTouch) {
    const q = e.getUILocation(),
      x = q.x,
      y = 760 - q.y;
    if (this.model.phase === "upgrade") {
      if (Date.now() < this.unfreezeAt) return;
      if (x > 130 && x < 290 && y > 589 && y < 627) {
        if (this.model.reroll()) {
          this.lastPhase = "";
          this.unfreezeAt = Date.now() + 300;
        }
        return;
      }
      for (let i = 0; i < 3; i++)
        if (x > 18 + i * 130 && x < 142 + i * 130 && y > 270 && y < 566)
          this.model.choose(this.model.choices[i]?.id);
      return;
    }
    if (this.model.phase === "lost") {
      this.model = new Game();
      return;
    }
    if (this.model.phase === "paused") {
      this.model.pause();
      return;
    }
    if (x > 365 && y < 85) {
      this.model.pause();
      return;
    }
    if (this.touchId !== null || !this.joystick.begin(x, y)) return;
    this.touchId = e.getID();
    this.model.input = this.joystick.move(x, y);
  }
  private move(e: EventTouch) {
    if (!this.joystick.active || e.getID() !== this.touchId) return;
    if (this.model.phase !== "playing") return;
    const q = e.getUILocation();
    this.model.input = this.joystick.move(q.x, 760 - q.y);
  }
  private up(e: EventTouch) {
    if (e.getID() !== this.touchId) return;
    this.touchId = null;
    this.joystick.end();
    this.model.input = { x: 0, y: 0 };
  }
  update(dt: number) {
    this.model.tick(dt);
    const sounds = this.model.sounds.splice(0);
    if (
      sounds.length &&
      this.model.phase === "playing" &&
      Date.now() >= this.soundReadyAt
    ) {
      const name = sounds.includes("break") ? "break" : "clash";
      const clip = this.clips[name];
      if (clip) this.audio.playOneShot(clip, name === "break" ? 0.65 : 0.45);
      this.soundReadyAt = Date.now() + 85;
    }
    this.art.sync(this.model);
    this.render();
    this.gameHud.update(this.model, dt, this.art.portraitFrame);
  }
  private render() {
    const g = this.model,
      p = g.player,
      k = this.ink;
    k.clear();
    k.lineJoin = Graphics.LineJoin.ROUND;
    k.lineCap = Graphics.LineCap.ROUND;
    const camera = g.camera;
    const color = (s: string) => new Color(s);
    const disc = (x: number, y: number, r: number, c: string) => {
      k.fillColor = color(c);
      k.circle(x - 210, 380 - y, r);
      k.fill();
    };
    if (!this.art.groundReady) {
      k.fillColor = color("#647252");
      k.rect(-210, -380, 420, 760);
      k.fill();
    }
    k.lineWidth = 3;
    k.strokeColor = new Color(137, 175, 138, 130);
    k.rect(
      -camera.x - 210,
      380 + camera.y - RULES.height,
      RULES.width,
      RULES.height,
    );
    k.stroke();
    k.lineWidth = 1;
    LANDMARKS.forEach((mark, i) => {
      const sx = mark.x - camera.x,
        sy = mark.y - camera.y;
      if (!this.art.ready && g.visible(mark.x, mark.y)) {
        k.fillColor = new Color(99, 135, 110, 30);
        k.ellipse(sx - 210, 380 - sy, 75, 43);
        k.fill();
        for (let n = 0; n < 7; n++) {
          const angle = n * 2.4;
          disc(
            sx + Math.cos(angle) * 52,
            sy + Math.sin(angle) * 36,
            7 + (n % 3) * 3,
            n % 2 ? "#345c4d" : "#436351",
          );
        }
      }
      this.landmarkLabels[i].node.active =
        g.phase === "playing" && sx > 40 && sx < 310 && sy > 135 && sy < 680;
      this.landmarkLabels[i].node.setPosition(sx - 210, 380 - sy - 48);
    });
    for (const d of g.drops)
      if (g.visible(d.x, d.y, 10))
        disc(d.x - camera.x, d.y - camera.y, 4, "#8edfc6");
    for (const drop of [...g.bladeDrops, ...g.absorbingBlades])
      if (g.visible(drop.x, drop.y, 40)) {
        const x = drop.x - camera.x - 210,
          y = 380 - (drop.y - camera.y) - Math.sin(g.time * 3 + drop.id) * 2;
        const tint = color(TIERS[drop.tier]);
        tint.a = 40;
        k.fillColor = tint;
        k.circle(x, y, 21);
        k.fill();
        k.strokeColor = color(TIERS[drop.tier]);
        k.lineWidth = 1.5;
        k.circle(x, y, 17);
        k.stroke();
        const point = (u: number, v: number): [number, number] => [
          x + u * 0.58,
          y - v * 0.58,
        ];
        k.fillColor = color(TIERS[drop.tier]);
        k.moveTo(...point(...CRESCENT.tip));
        k.bezierCurveTo(
          ...point(CRESCENT.outer[0], CRESCENT.outer[1]),
          ...point(CRESCENT.outer[2], CRESCENT.outer[3]),
          ...point(CRESCENT.outer[4], CRESCENT.outer[5]),
        );
        k.bezierCurveTo(
          ...point(CRESCENT.inner[0], CRESCENT.inner[1]),
          ...point(CRESCENT.inner[2], CRESCENT.inner[3]),
          ...point(CRESCENT.inner[4], CRESCENT.inner[5]),
        );
        k.close();
        k.fill();
        k.strokeColor = new Color(255, 255, 255, 160);
        k.moveTo(x - 15, y + 12);
        k.lineTo(x - 9, y + 12);
        k.moveTo(x - 12, y + 9);
        k.lineTo(x - 12, y + 15);
        k.stroke();
      }
    const fighter = (f: Fighter) => {
      if (f.warn > 0) {
        k.fillColor = new Color(244, 108, 100, 55);
        k.circle(f.x - 210, 380 - f.y, 145);
        k.fill();
        k.strokeColor = color("#ee9582");
        k.circle(f.x - 210, 380 - f.y, 145);
        k.stroke();
      }
      if (!this.art.ready) {
        disc(f.x, f.y + 12, f.radius + 3, "#0b2329");
        disc(
          f.x,
          f.y + 3,
          f.radius,
          f.kind === "player"
            ? "#e6e4cd"
            : f.kind === "boss"
              ? "#ae555d"
              : "#7e939b",
        );
        disc(f.x, f.y - 12, f.radius * 0.7, "#f1c9a0");
        disc(f.x, f.y - 20, f.radius * 0.55, "#172831");
      }
      for (const v of g.positions(f)) {
        const a = v.angle + Math.PI / 2;
        const visual = bladeVisual(v.b);
        const x = v.x - 210 + visual.shake,
          y = 380 - v.y;
        // Simulation uses screen coordinates (+Y down); Cocos uses +Y up.
        const point = (u: number, w: number): [number, number] => [
          x + Math.cos(a) * u - Math.sin(a) * w,
          y - Math.sin(a) * u - Math.cos(a) * w,
        ];
        const curve = (q: readonly number[]) =>
          k.bezierCurveTo(
            ...point(q[0], q[1]),
            ...point(q[2], q[3]),
            ...point(q[4], q[5]),
          );
        const alpha = Math.round(visual.alpha * 255);
        const trace = () => {
          k.moveTo(...point(...CRESCENT.tip));
          curve(CRESCENT.outer);
          curve(CRESCENT.inner);
          k.close();
        };
        for (const [width, opacity] of [
          [9, 0.12],
          [5, 0.28],
        ]) {
          const glow = color(v.b.tier === 0 ? "#ffffff" : TIERS[v.b.tier]);
          glow.a = Math.round(alpha * opacity);
          k.strokeColor = glow;
          k.lineWidth = width;
          trace();
          k.stroke();
        }
        const tint = color(visual.flash ? "#ffffff" : TIERS[v.b.tier]);
        tint.a = alpha;
        k.fillColor = tint;
        const rim = color(v.b.tier === 0 ? "#ffffff" : TIERS[v.b.tier]);
        rim.a = alpha;
        k.strokeColor = rim;
        k.lineWidth = 1.4;
        k.moveTo(...point(...CRESCENT.tip));
        curve(CRESCENT.outer);
        curve(CRESCENT.inner);
        k.close();
        k.fill();
        k.moveTo(...point(...CRESCENT.tip));
        curve(CRESCENT.outer);
        curve(CRESCENT.inner);
        k.close();
        k.stroke();
        k.strokeColor = new Color(255, 244, 205, alpha);
        k.lineWidth = 1.3;
        k.moveTo(...point(...CRESCENT.gleamStart));
        curve(CRESCENT.gleam);
        k.stroke();
        k.fillColor = new Color(35, 145, 130, alpha);
        k.moveTo(...point(14, -3));
        k.lineTo(...point(17, 0));
        k.lineTo(...point(14, 3));
        k.lineTo(...point(11, 0));
        k.close();
        k.fill();
        k.strokeColor = new Color(244, 218, 154, alpha);
        k.lineWidth = 0.8;
        k.moveTo(...point(14, -3));
        k.lineTo(...point(17, 0));
        k.lineTo(...point(14, 3));
        k.lineTo(...point(11, 0));
        k.close();
        k.stroke();
        if (v.b.hp < v.b.maxHp) {
          k.strokeColor = color("#27464a");
          k.moveTo(x - 3, y - 4);
          k.lineTo(x + 4, y + 3);
          k.stroke();
        }
      }
    };
    for (const e of g.enemies)
      if (g.visible(e.x, e.y))
        fighter({ ...e, x: e.x - camera.x, y: e.y - camera.y });
    fighter({ ...p, x: p.x - camera.x, y: p.y - camera.y });
    for (const impact of g.impacts) {
      if (!g.visible(impact.x, impact.y, 30)) continue;
      for (const part of impactPieces(impact)) {
        const tint = color(impact.color);
        tint.a = Math.round(part.alpha * 255);
        k.fillColor = k.strokeColor = tint;
        k.lineWidth = 2;
        const point = (u: number, v: number): [number, number] => [
          part.x -
            camera.x -
            210 +
            Math.cos(part.angle) * u -
            Math.sin(part.angle) * v,
          380 -
            (part.y -
              camera.y +
              Math.sin(part.angle) * u +
              Math.cos(part.angle) * v),
        ];
        if (impact.broken) {
          k.moveTo(...point(-part.size, -part.size * 0.5));
          k.lineTo(...point(part.size, 0));
          k.lineTo(...point(0, part.size));
          k.close();
          k.fill();
        } else {
          k.moveTo(...point(0, 0));
          k.lineTo(...point(part.size, 0));
          k.stroke();
        }
      }
    }
    k.fillColor = color("#0b242a");
    k.rect(-210, 297, 420, 83);
    k.fill();
    k.rect(-210, -380, 420, 37);
    k.fill();
    // Mini-map uses world coordinates; the outlined box is the current view.
    const map = MINIMAP,
      mx = map.x - 210,
      my = 380 - map.y;
    k.fillColor = new Color(6, 25, 29, 220);
    k.rect(mx - 5, my - map.height - 5, map.width + 10, map.height + 10);
    k.fill();
    k.fillColor = color("#25463f");
    k.rect(mx, my - map.height, map.width, map.height);
    k.fill();
    const rx = map.width / RULES.width,
      ry = map.height / RULES.height;
    k.strokeColor = new Color(183, 210, 187, 115);
    k.lineWidth = 1;
    k.rect(mx + camera.x * rx, my - (camera.y + 723) * ry, 420 * rx, 640 * ry);
    k.stroke();
    const mark = (x: number, y: number, r: number, c: string) =>
      disc(map.x + x * rx, map.y + y * ry, r, c);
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
    this.hud.string = "";
    if (g.phase !== this.lastPhase) {
      this.lastPhase = g.phase;
      for (const child of [...this.overlay.children]) child.destroy();
      this.overlay.removeAllChildren();
      this.joystick.end();
      this.touchId = null;
      g.input = { x: 0, y: 0 };
      this.unfreezeAt = Date.now() + 300;
      if (g.phase === "upgrade") {
        this.label(this.overlay, g.cardTitle, 0, 190, 22);
        if (g.showUpgradeHelp)
          this.label(
            this.overlay,
            "战斗已暂停，点选一张立即变强\n平时银卡，每五级紫卡，每十级金卡",
            0,
            145,
            13,
          );
        this.label(
          this.overlay,
          g.cardTier === "silver"
            ? `重择机缘 · 余 ${g.rerolls} 次`
            : "突破机缘 · 三选其一",
          0,
          -228,
          14,
        );
        g.choices.forEach((c, i) => {
          const x = -130 + i * 130;
          const text = (
            value: string,
            y: number,
            size: number,
            tint: string,
            height = 60,
          ) => {
            const l = this.label(this.overlay, value, x, y, size);
            l.node.getComponent(UITransform)!.setContentSize(104, height);
            l.overflow = Label.Overflow.SHRINK;
            l.color = new Color(tint);
            return l;
          };
          text(
            g.cardTier === "silver"
              ? "银阶 · 基础强化"
              : g.cardTier === "purple"
                ? "紫霄 · 强化秘法"
                : "金曜 · 强化机缘",
            84,
            11,
            g.cardColor,
          );
          text(c.icon, 22, 32, g.cardColor);
          text(c.name.replace("装备 · ", ""), -44, 18, "#ffe3a2");
          text(c.desc, -98, 13, "#e4e6d9", 78);
          text("点击修习", -163, 12, "#cfb778");
        });
      }
      if (g.phase === "paused")
        this.label(this.overlay, "稍作休整\n点击屏幕继续", 0, 0, 25);
      if (g.phase === "lost")
        this.label(
          this.overlay,
          `生存 ${g.elapsed}\n击败 ${g.kills} 名敌人 · ${g.bossesDefeated} 位首领\n点击屏幕重新开始`,
          0,
          0,
          24,
        );
    }
    if (g.phase === "playing") {
      const j = this.joystick;
      const x = j.x - 210,
        y = 380 - j.y;
      k.lineWidth = 1;
      k.fillColor = new Color(18, 44, 37, 110);
      k.strokeColor = new Color(226, 205, 157, 170);
      k.circle(x, y, j.radius + 1);
      k.fill();
      k.circle(x, y, j.radius + 1);
      k.stroke();
      k.strokeColor = new Color(206, 232, 216, 45);
      k.moveTo(x, y);
      k.lineTo(x + j.offsetX, y - j.offsetY);
      k.stroke();
      k.fillColor = new Color(210, 235, 219, 125);
      k.circle(x + j.offsetX, y - j.offsetY, j.knobRadius);
      k.fill();
    }
    if (g.phase !== "playing") {
      k.fillColor = new Color(5, 22, 28, 235);
      k.rect(-210, -380, 420, 660);
      k.fill();
      if (g.phase === "upgrade") {
        k.fillColor = color("#25473b");
        k.strokeColor = color("#cba86c");
        k.lineWidth = 1;
        k.roundRect(-80, -247, 160, 38, 7);
        k.fill();
        k.stroke();
      }
      if (g.phase === "upgrade")
        for (let i = 0; i < 3; i++) {
          const x = -192 + i * 130,
            center = x + 62;
          if (g.cardTier !== "silver") {
            for (const width of [12, 8]) {
              const glow = color(g.cardColor);
              glow.a = 35;
              k.strokeColor = glow;
              k.lineWidth = width;
              k.roundRect(x, -186, 124, 296, 10);
              k.stroke();
            }
          }
          k.fillColor = color("#081b22");
          k.roundRect(x, -186, 124, 296, 10);
          k.fill();
          k.fillColor = color("#081b20");
          k.roundRect(x + 5, -181, 114, 286, 7);
          k.fill();
          k.strokeColor = color(g.cardColor);
          k.lineWidth = g.cardTier === "silver" ? 2 : 4;
          k.roundRect(x, -186, 124, 296, 10);
          k.stroke();
          k.strokeColor = color(g.cardColor);
          k.lineWidth = 1;
          k.roundRect(x + 5, -181, 114, 286, 7);
          k.stroke();
          // Faceted medallion and fine ornamental separators.
          k.fillColor = color("#10242e");
          k.strokeColor = color(g.cardColor);
          k.lineWidth = g.cardTier === "silver" ? 2 : 4;
          for (let n = 0; n < 6; n++) {
            const angle = (Math.PI / 3) * n + Math.PI / 6;
            const px = center + 37 * Math.cos(angle),
              py = 22 + 37 * Math.sin(angle);
            if (n === 0) k.moveTo(px, py);
            else k.lineTo(px, py);
          }
          k.close();
          k.fill();
          k.stroke();
          k.lineWidth = 1;
          k.strokeColor = color("#8d805b");
          for (const y of [-12, -143]) {
            k.moveTo(x + 18, y);
            k.lineTo(x + 106, y);
            k.stroke();
          }
          k.fillColor = color(g.cardColor);
          k.moveTo(center, 114);
          k.lineTo(center + 7, 107);
          k.lineTo(center, 100);
          k.lineTo(center - 7, 107);
          k.close();
          k.fill();
        }
    }
  }
  onDestroy() {
    this.gameHud?.destroy();
    this.art?.destroy();
    input.off(Input.EventType.TOUCH_START, this.down, this);
    input.off(Input.EventType.TOUCH_MOVE, this.move, this);
    input.off(Input.EventType.TOUCH_END, this.up, this);
    input.off(Input.EventType.TOUCH_CANCEL, this.up, this);
    game.off(EngineGame.EVENT_HIDE, this.hide, this);
  }
}
