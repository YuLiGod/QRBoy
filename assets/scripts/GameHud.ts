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
import { HudDesign } from "./hud-design";
export class GameHud {
  private root: Node;
  private ink: Graphics;
  private labels: Label[] = [];
  private face: Sprite;
  private crop?: SpriteFrame;
  private design = new HudDesign();
  constructor(parent: Node) {
    this.root = this.node(parent, "JadeBattleHUD");
    this.ink = this.root.addComponent(Graphics);
    const mask = this.node(this.root, "Portrait");
    mask.setPosition(40 - 210, 380 - 39);
    mask.getComponent(UITransform)!.setContentSize(46, 46);
    mask.addComponent(Mask).type = Mask.Type.GRAPHICS_ELLIPSE;
    const photo = this.node(mask, "Face");
    photo.getComponent(UITransform)!.setContentSize(50, 45);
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
  update(g: Game, dt: number, portrait?: SpriteFrame) {
    if (portrait && !this.crop) {
      this.crop = new SpriteFrame();
      this.crop.texture = portrait.texture;
      this.crop.rect = new Rect(25, 5, 170, 135);
      this.face.spriteFrame = this.crop;
    }
    const { shapes, texts } = this.design.draw(g, dt),
      k = this.ink;
    k.clear();
    k.lineJoin = Graphics.LineJoin.ROUND;
    for (const s of shapes) {
      k.lineWidth = s.kind === "path" ? s.width : 1;
      if (s.kind === "box")
        k.roundRect(s.x - 210, 380 - s.y - s.h, s.w, s.h, s.r);
      else if (s.kind === "circle") k.circle(s.x - 210, 380 - s.y, s.r);
      else {
        s.points.forEach(([x, y], i) => {
          if (i === 0) k.moveTo(x - 210, 380 - y);
          else k.lineTo(x - 210, 380 - y);
        });
        if (s.fill) k.close();
      }
      if (s.fill) {
        k.fillColor = new Color(s.fill);
        k.fill();
      }
      if (s.stroke) {
        k.strokeColor = new Color(s.stroke);
        k.stroke();
      }
    }
    texts.forEach((t, i) => {
      let l = this.labels[i];
      if (!l) {
        l = this.node(this.root, "JadeText").addComponent(Label);
        l.horizontalAlign = Label.HorizontalAlign.CENTER;
        l.verticalAlign = Label.VerticalAlign.CENTER;
        l.overflow = Label.Overflow.SHRINK;
        l.fontFamily = "serif";
        const outline = l.node.addComponent(LabelOutline);
        outline.color = new Color("#172822");
        outline.width = 1;
        this.labels.push(l);
      }
      l.node.active = true;
      l.node.setPosition(t.x - 210, 380 - t.y);
      l.node.getComponent(UITransform)!.setContentSize(t.width, t.size + 8);
      l.string = t.text;
      l.fontSize = t.size;
      l.lineHeight = t.size + 2;
      l.color = new Color(t.color);
    });
    for (let i = texts.length; i < this.labels.length; i++)
      this.labels[i].node.active = false;
  }
  destroy() {
    this.crop?.destroy();
    this.root.destroy();
  }
}
