// Cocos renderer for hud-design.ts. Each HUD layer owns a Graphics + label pool and is only
// redrawn when its change key differs (static plaques once per layout, bars when values move).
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
  Texture2D,
  resources,
} from "cc";
import type { Game } from "./core.ts";
import { HudDesign, HUD_LAYERS, type HudLayerId, type HudShape, type HudText, type HudView } from "./hud-design.ts";

const colors = new Map<string, Color>();
/** Cached Color per CSS hex string (never mutate the result). */
export function color(hex: string) {
  let c = colors.get(hex);
  if (!c) {
    c = new Color(hex);
    colors.set(hex, c);
  }
  return c;
}

export function uiNode(parent: Node, name: string) {
  const n = new Node(name);
  n.layer = Layers.Enum.UI_2D;
  parent.addChild(n);
  n.addComponent(UITransform);
  return n;
}

interface TextSlot {
  label: Label;
  text: string;
  x: number;
  y: number;
  size: number;
  width: number;
  height: number;
  align: string;
  color: string;
}

/** Label pool that only touches a Label when its text / position / style changed. */
export class TextPool {
  private slots: TextSlot[] = [];
  /** origin(): design point that maps to the parent's (0, 0). */
  constructor(
    private parent: Node,
    private origin: () => { x: number; y: number },
  ) {}
  set(texts: HudText[]) {
    const o = this.origin();
    texts.forEach((t, i) => {
      let s = this.slots[i];
      if (!s) {
        const l = uiNode(this.parent, "JadeText").addComponent(Label);
        l.horizontalAlign = Label.HorizontalAlign.CENTER;
        l.verticalAlign = Label.VerticalAlign.CENTER;
        l.overflow = Label.Overflow.SHRINK;
        l.fontFamily = "serif";
        const outline = l.node.addComponent(LabelOutline);
        outline.color = color("#172822");
        outline.width = 1;
        s = { label: l, text: "", x: NaN, y: NaN, size: 0, width: 0, height: 0, align: "center", color: "" };
        this.slots.push(s);
      }
      const l = s.label;
      if (!l.node.active) l.node.active = true;
      if (s.x !== t.x || s.y !== t.y) {
        l.node.setPosition(t.x - o.x, o.y - t.y);
        s.x = t.x;
        s.y = t.y;
      }
      const height = t.height ?? t.size + 8,
        align = t.align ?? "center";
      if (s.size !== t.size || s.width !== t.width || s.height !== height) {
        l.node.getComponent(UITransform)!.setContentSize(t.width, height);
        l.fontSize = t.size;
        l.lineHeight = t.height ? Math.round(t.size * 1.3) : t.size + 2;
        s.size = t.size;
        s.width = t.width;
        s.height = height;
      }
      if (s.align !== align) {
        l.horizontalAlign =
          align === "left"
            ? Label.HorizontalAlign.LEFT
            : align === "right"
              ? Label.HorizontalAlign.RIGHT
              : Label.HorizontalAlign.CENTER;
        s.align = align;
      }
      if (s.text !== t.text) {
        l.string = t.text;
        s.text = t.text;
      }
      if (s.color !== t.color) {
        l.color = color(t.color);
        s.color = t.color;
      }
    });
    for (let i = texts.length; i < this.slots.length; i++) if (this.slots[i].label.node.active) this.slots[i].label.node.active = false;
  }
  /** Force positions to be re-applied (after a height change). */
  invalidate() {
    for (const s of this.slots) s.x = s.y = NaN;
  }
}

/** Paint hud-design shapes into a Graphics (y-down design units → Cocos centred, y-up). */
export function paint(k: Graphics, shapes: HudShape[], ox: number, oy: number) {
  const X = (x: number) => x - ox,
    Y = (y: number) => oy - y;
  k.clear();
  k.lineJoin = Graphics.LineJoin.ROUND;
  for (const s of shapes) {
    k.lineWidth = s.kind === "path" ? s.width : 1;
    if (s.kind === "box") k.roundRect(X(s.x), Y(s.y + s.h), s.w, s.h, s.r);
    else if (s.kind === "circle") k.circle(X(s.x), Y(s.y), s.r);
    else {
      s.points.forEach(([x, y], i) => {
        if (i === 0) k.moveTo(X(x), Y(y));
        else k.lineTo(X(x), Y(y));
      });
      if (s.fill) k.close();
    }
    if (s.fill) {
      k.fillColor = color(s.fill);
      k.fill();
    }
    if (s.stroke) {
      k.strokeColor = color(s.stroke);
      k.stroke();
    }
  }
}

interface LayerView {
  node: Node;
  ink: Graphics;
  texts: TextPool;
  key: string;
}

export class GameHud {
  private root: Node;
  private layers = new Map<HudLayerId, LayerView>();
  private portrait!: Node;
  private face: Sprite;
  private crop?: SpriteFrame;
  private design = new HudDesign();
  private view: HudView = { height: 760, top: 0, bottom: 0, capsule: null };
  constructor(parent: Node) {
    this.root = uiNode(parent, "JadeBattleHUD");
    for (const id of HUD_LAYERS) {
      const node = uiNode(this.root, `HUD-${id}`);
      const ink = node.addComponent(Graphics);
      this.layers.set(id, { node, ink, texts: new TextPool(node, () => ({ x: 210, y: this.view.height / 2 })), key: "" });
      if (id === "frame") {
        // Portrait sits above the frame plaque, below the live numbers.
        this.portrait = uiNode(this.root, "Portrait");
      }
    }
    this.portrait.getComponent(UITransform)!.setContentSize(46, 46);
    this.portrait.addComponent(Mask).type = Mask.Type.GRAPHICS_ELLIPSE;
    const photo = uiNode(this.portrait!, "Face");
    photo.getComponent(UITransform)!.setContentSize(50, 45);
    this.face = photo.addComponent(Sprite);
    this.face.sizeMode = Sprite.SizeMode.CUSTOM;
    resources.load("art/actors-run-v2/texture", Texture2D, (error, texture) => {
      if (error || !this.root.isValid) return;
      this.crop = new SpriteFrame();
      this.crop.texture = texture;
      this.crop.rect = new Rect(25, 5, 170, 135);
      this.face.spriteFrame = this.crop;
    });
    this.place();
  }
  get layout() {
    return this.design.layout;
  }
  setView(view: HudView) {
    this.view = { ...view };
    this.design.setView(view);
    for (const l of this.layers.values()) {
      l.key = "";
      l.texts.invalidate();
    }
    this.place();
  }
  private place() {
    this.portrait.setPosition(40 - 210, this.view.height / 2 - (this.view.top + 39));
  }
  set visible(v: boolean) {
    if (this.root.active !== v) this.root.active = v;
  }
  get visible() {
    return this.root.active;
  }
  /** `_portrait` is ignored (kept for the old BladeGame call; the HUD loads its own portrait). */
  update(g: Game, dt: number, _portrait?: unknown) {
    const previous: Partial<Record<HudLayerId, string>> = {};
    for (const [id, l] of this.layers) previous[id] = l.key;
    for (const layer of this.design.layers(g, g.phase === "playing" || g.phase === "lost" ? dt : 0, previous)) {
      if (layer.skipped) continue;
      const l = this.layers.get(layer.id)!;
      l.key = layer.key;
      paint(l.ink, layer.shapes, 210, this.view.height / 2);
      l.texts.set(layer.texts);
    }
  }
  destroy() {
    this.crop?.destroy();
    this.root.destroy();
  }
}
