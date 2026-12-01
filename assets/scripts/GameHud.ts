import {
  Node,
  Graphics,
  Label,
  LabelOutline,
  Color,
  UITransform,
  Layers,
  Sprite,
  SpriteFrame,
  Rect,
  Mask,
} from "cc";
import { Game } from "./core";
export class GameHud {
  private root: Node;
  private ink: Graphics;
  private hp: Label;
  private time: Label;
  private stats: Label;
  private boss: Label;
  private face: Sprite;
  private crop?: SpriteFrame;
  private model?: Game;
  private trail = 1;
  constructor(parent: Node) {
    this.root = this.node(parent, "PolishedHUD");
    this.ink = this.root.addComponent(Graphics);
    const title = this.label("千刃小侠", 77, 28, 23, 138, "#ffe2a0");
    const edge = title.node.addComponent(LabelOutline);
    edge.color = new Color("#412e1a");
    edge.width = 2;
    this.label("无 尽 生 存", 77, 55, 11, 115, "#fff0c1");
    this.hp = this.label("", 273, 28, 12, 145, "#fff4d9");
    this.time = this.label("", 317, 56, 17, 75, "#ffedc5");
    this.label("Ⅱ", 389, 33, 18, 26, "#f6dda7");
    this.stats = this.label("", 210, 742, 12, 390, "#e9d8b0");
    this.boss = this.label("", 210, 104, 11, 220, "#ffe2b7");
    const mask = this.node(this.root, "PortraitMask");
    mask.setPosition(162 - 210, 380 - 35);
    mask.getComponent(UITransform)!.setContentSize(42, 42);
    mask.addComponent(Mask).type = Mask.Type.GRAPHICS_ELLIPSE;
    const photo = this.node(mask, "Portrait");
    photo.getComponent(UITransform)!.setContentSize(46, 44);
    this.face = photo.addComponent(Sprite);
    this.face.sizeMode = Sprite.SizeMode.CUSTOM;
  }
  private node(parent: Node, name: string) {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D;
    parent.addChild(n);
    n.addComponent(UITransform);
    return n;
  }
  private label(
    text: string,
    x: number,
    y: number,
    size: number,
    width: number,
    color: string,
  ) {
    const n = this.node(this.root, "HUDText");
    n.setPosition(x - 210, 380 - y);
    n.getComponent(UITransform)!.setContentSize(width, 30);
    const l = n.addComponent(Label);
    l.string = text;
    l.fontSize = size;
    l.lineHeight = size + 3;
    l.color = new Color(color);
    l.horizontalAlign = Label.HorizontalAlign.CENTER;
    l.verticalAlign = Label.VerticalAlign.CENTER;
    return l;
  }
  update(g: Game, dt: number, portrait?: SpriteFrame) {
    if (portrait && !this.crop) {
      this.crop = new SpriteFrame();
      this.crop.texture = portrait.texture;
      this.crop.rect = new Rect(25, 5, 170, 135);
      this.face.spriteFrame = this.crop;
    }
    const ratio = Math.max(0, g.player.hp / g.player.maxHp);
    if (this.model !== g) {
      this.model = g;
      this.trail = ratio;
    }
    this.trail =
      ratio > this.trail ? ratio : Math.max(ratio, this.trail - dt * 0.42);
    const k = this.ink;
    k.clear();
    const box = (
      x: number,
      y: number,
      w: number,
      h: number,
      r: number,
      fill: string,
      stroke?: string,
    ) => {
      k.fillColor = new Color(fill);
      k.roundRect(x - 210, 380 - y - h, w, h, r);
      k.fill();
      if (stroke) {
        k.strokeColor = new Color(stroke);
        k.lineWidth = 1.5;
        k.roundRect(x - 210, 380 - y - h, w, h, r);
        k.stroke();
      }
    };
    box(5, 6, 410, 69, 12, "#12352f", "#b58e50");
    box(9, 10, 402, 61, 9, "#183c33", "#56664a");
    box(17, 44, 120, 21, 5, "#943d2b", "#c09651");
    k.fillColor = new Color("#17362d");
    k.circle(162 - 210, 380 - 35, 25);
    k.fill();
    k.strokeColor = new Color("#edc879");
    k.lineWidth = 2;
    k.circle(162 - 210, 380 - 35, 25);
    k.stroke();
    box(190, 16, 167, 25, 11, "#2a2922", "#cfb575");
    box(194, 20, 159, 17, 8, "#4b2824");
    if (this.trail > 0)
      box(
        194,
        20,
        Math.max(1, 159 * this.trail),
        17,
        Math.min(8, (159 * this.trail) / 2),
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
    box(375, 17, 28, 32, 7, "#304b3c", "#bba46d");
    k.strokeColor = new Color("#ecd9ae");
    k.lineWidth = 2;
    k.circle(271 - 210, 380 - 56, 7);
    k.stroke();
    k.moveTo(271 - 210, 380 - 52);
    k.lineTo(271 - 210, 380 - 56);
    k.lineTo(275 - 210, 380 - 56);
    k.stroke();
    box(12, 77, 396, 4, 2, "#344e3a");
    if (g.xp > 0)
      box(12, 77, 396 * Math.min(1, g.xp / g.xpNeed), 4, 2, "#dfbf79");
    const boss = g.enemies.find((e) => e.kind === "boss");
    this.boss.string = boss ? "刀阵统领" : "";
    if (boss) {
      box(94, 90, 218, 29, 6, "#28372a", "#b89b60");
      box(100, 111, 206, 4, 2, "#532c29");
      if (boss.hp > 0)
        box(100, 111, (206 * boss.hp) / boss.maxHp, 4, 2, "#ed8b68");
    }
    this.hp.string = `${Math.ceil(g.player.hp)} / ${g.player.maxHp}`;
    this.time.string = g.elapsed;
    this.stats.string = `境界 ${g.level}    飞刃 ${g.player.blades.length}/${g.capacity}    坚韧 ${g.toughness}`;
  }
  destroy() {
    this.crop?.destroy();
    this.root.destroy();
  }
}
