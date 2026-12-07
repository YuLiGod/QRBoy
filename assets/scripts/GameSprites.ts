// Cocos helpers for the runtime FX atlas (see fx.ts): one Texture2D, sprite frames,
// immediate-mode sprite pools and cached colours. Everything drawn from the atlas
// shares one texture and material, so it batches into very few draw calls.
import { Node, Sprite, SpriteFrame, Texture2D, Rect, Size, UITransform, Layers, Color } from "cc";
import { buildFxAtlas, hexRgb, type FxAtlas, type FxSprite, type AtlasRegion } from "./fx";

export function makeNode(parent: Node, name: string) {
  const n = new Node(name);
  n.layer = Layers.Enum.UI_2D;
  parent.addChild(n);
  n.addComponent(UITransform);
  return n;
}

export class FxFrames {
  readonly atlas: FxAtlas;
  readonly texture: Texture2D;
  readonly frames = {} as Record<FxSprite, SpriteFrame>;
  constructor() {
    this.atlas = buildFxAtlas();
    const t = (this.texture = new Texture2D());
    t.reset({ width: this.atlas.width, height: this.atlas.height, format: Texture2D.PixelFormat.RGBA8888 });
    t.uploadData(this.atlas.data);
    t.setFilters(Texture2D.Filter.LINEAR, Texture2D.Filter.LINEAR);
    t.setWrapMode(Texture2D.WrapMode.CLAMP_TO_EDGE, Texture2D.WrapMode.CLAMP_TO_EDGE);
    for (const key of Object.keys(this.atlas.regions) as FxSprite[]) {
      const r = this.atlas.regions[key];
      const f = new SpriteFrame();
      f.texture = t;
      f.rect = new Rect(r.x, r.y, r.w, r.h);
      f.originalSize = new Size(r.w, r.h);
      this.frames[key] = f;
    }
  }
  region(key: FxSprite): AtlasRegion {
    return this.atlas.regions[key];
  }
  destroy() {
    for (const f of Object.values(this.frames)) f.destroy();
    this.texture.destroy();
  }
}

/** Colour cache: hex string → Color (never mutate the returned object). */
const colors = new Map<string, Color>();
export function color(hex: string): Color {
  let c = colors.get(hex);
  if (!c) {
    const [r, g, b, a] = hexRgb(hex);
    c = new Color(r, g, b, a);
    colors.set(hex, c);
  }
  return c;
}
const scratch = new Color();
/** `hex` with alpha multiplied by `alpha` (0..1). Returned object is reused: assign it right away. */
export function tinted(hex: string, alpha = 1): Color {
  const c = color(hex);
  return scratch.set(c.r, c.g, c.b, Math.max(0, Math.min(255, Math.round(c.a * alpha))));
}

/**
 * Immediate-mode pool: call begin(), take() one sprite per thing drawn this frame,
 * then end() hides the rest. Sprites keep their frame and size; only transform and
 * colour change per frame.
 */
export class SpritePool {
  private list: Sprite[] = [];
  private used = 0;
  readonly width: number;
  readonly height: number;
  constructor(
    private parent: Node,
    private frame: SpriteFrame,
    region: { width: number; height: number; ax: number; ay: number },
    private name = "Fx",
  ) {
    this.width = region.width;
    this.height = region.height;
    this.ax = region.ax;
    this.ay = 1 - region.ay;
  }
  private ax: number;
  private ay: number;
  begin() {
    this.used = 0;
  }
  take(): Sprite {
    let s = this.list[this.used];
    if (!s) {
      const n = makeNode(this.parent, this.name);
      const t = n.getComponent(UITransform)!;
      t.setContentSize(this.width, this.height);
      t.setAnchorPoint(this.ax, this.ay);
      s = n.addComponent(Sprite);
      s.sizeMode = Sprite.SizeMode.CUSTOM;
      s.trim = false;
      s.spriteFrame = this.frame;
      this.list.push(s);
    }
    if (!s.node.active) s.node.active = true;
    this.used++;
    return s;
  }
  /** Place a sprite in layer space (y up): diameter-ish size in design units. */
  put(x: number, y: number, w: number, h: number, angleDeg: number, c: Color) {
    const s = this.take();
    s.node.setPosition(x, y);
    s.node.setScale(w / this.width, h / this.height);
    s.node.angle = angleDeg;
    s.color = c;
    return s;
  }
  end() {
    for (let i = this.used; i < this.list.length; i++) if (this.list[i].node.active) this.list[i].node.active = false;
  }
  get count() {
    return this.used;
  }
}
