// World renderer (Cocos). Everything here lives in world space and scrolls with the
// camera; only the layer root moves each frame.
//
// Draw-call budget (30 enemies + 40 blades, measured ≈ 28 for the world): ground = 2
// static paving bands + 1 static detail layer (Graphics, baked once per run, never
// re-tessellated); bamboo + characters share the actor atlas; shadows, drops, blades,
// particles, projectiles, minimap and screen flashes share the runtime FX atlas (fx.ts);
// two small per-frame Graphics for attack warnings; CHAR-cached labels for texts.
import {
  Node,
  Sprite,
  SpriteFrame,
  Texture2D,
  Rect,
  Size,
  UITransform,
  Color,
  Graphics,
  Label,
  resources,
} from "cc";
import { Game, TIERS, RULES } from "./core";
import type { Effect, Fighter } from "./types";
import { actorArt, ArtMotion, atlasRect, actorFrame, EXTRA_START, FRAME_COUNT } from "./art";
import { DECOR, LANDMARKS } from "./world";
import { groundShapes, groundChunks, DETAIL_CHUNK, type GroundChunk } from "./environment";
import { bladeVisual, impactPieces } from "./feedback";
import { FxWorld, telegraphs, effectStyle, particleState, fuseBlink, type Telegraph, type FxSprite, type Layer } from "./fx";
import { worldOffsetY, minimapRect, type Layout } from "./ui-layout";
import { FxFrames, SpritePool, makeNode, color, tinted } from "./GameSprites";

const DEG = 180 / Math.PI;
interface ActorView {
  id: number;
  sprite: Sprite;
  frame: number;
  y: number;
  /** >=0 while playing the death animation (seconds). */
  dying: number;
  scaleX: number;
  scaleY: number;
}
interface Chunk {
  g: Graphics;
  data: GroundChunk;
  built: boolean;
}
interface TextView {
  label: Label;
  stamp: number;
}

export class GameArt {
  /** Actor atlas loaded. */
  ready = false;
  /** Ground chunks under the current view are baked. */
  groundReady = false;
  readonly motion = new ArtMotion();
  readonly fx = new FxWorld();
  /** Hide minimap (non-battle screens). */
  minimapVisible = true;

  private layout: Layout = { width: 420, height: 760, top: 0, bottom: 0 };
  private dy = 0;
  private backdrop: SpritePool;
  private root: Node;
  private scroll: Node;
  private baseLayer: Node;
  private detailLayer: Node;
  private decorLayer: Node;
  private markLayer: Node;
  private decals: Graphics;
  private underLayer: Node;
  private actorLayer: Node;
  private bodyLayer: Node;
  private trimLayer: Node;
  private overDecals: Graphics;
  private overLayer: Node;
  private textLayer: Node;
  private screen: Node;
  private mapNode: Node;
  private mapBack: SpritePool;
  private mapView: SpritePool;

  private fxf = new FxFrames();
  private frames: SpriteFrame[] = [];
  private base: Chunk[] = [];
  private detail: Chunk[] = [];
  private model?: Game;
  private decor: { sprite: Sprite; x: number; y: number; reach: number }[] = [];
  private marks: Label[] = [];
  private actors = new Map<number, ActorView>();
  private spare: ActorView[] = [];
  private dead: ActorView[] = [];
  private order: Node[] = [];
  private texts = new Map<Effect | Telegraph, TextView>();
  private freeTexts: Label[] = [];
  private stamp = 0;
  private pools = new Map<string, SpritePool>();
  private screenPool: { flash: SpritePool; vignette: SpritePool; dots: SpritePool };
  private time = 0;
  private view = { left: 0, right: 420, top: 0, bottom: 760 };

  constructor(parent: Node) {
    // Plain fills are atlas sprites: every Graphics reserves a 2.3 MB vertex buffer.
    this.backdrop = new SpritePool(makeNode(parent, "Backdrop"), this.fxf.frames.square, this.fxf.region("square"), "Back");
    this.root = makeNode(parent, "WorldRoot");
    this.scroll = makeNode(this.root, "Scroll");
    this.baseLayer = makeNode(this.scroll, "GroundBase");
    this.detailLayer = makeNode(this.scroll, "GroundDetail");
    this.decorLayer = makeNode(this.scroll, "Bamboo");
    this.markLayer = makeNode(this.scroll, "Landmarks");
    this.decals = makeNode(this.scroll, "Warnings").addComponent(Graphics);
    this.underLayer = makeNode(this.scroll, "Under");
    this.actorLayer = makeNode(this.scroll, "Characters");
    this.bodyLayer = makeNode(this.scroll, "Blades");
    this.trimLayer = makeNode(this.scroll, "BladeTrim");
    this.overDecals = makeNode(this.scroll, "WarningsOver").addComponent(Graphics);
    this.overLayer = makeNode(this.scroll, "Over");
    this.textLayer = makeNode(this.scroll, "Texts");
    for (const k of [this.decals, this.overDecals]) {
      k.lineJoin = Graphics.LineJoin.ROUND;
      k.lineCap = Graphics.LineCap.ROUND;
    }
    this.screen = makeNode(parent, "ScreenFx");
    this.mapNode = makeNode(parent, "Minimap");
    this.mapBack = new SpritePool(makeNode(this.mapNode, "Back"), this.fxf.frames.square, this.fxf.region("square"), "Back");
    const dots = makeNode(this.mapNode, "Dots");
    this.mapView = new SpritePool(makeNode(this.mapNode, "View"), this.fxf.frames.square, this.fxf.region("square"), "Line");
    this.screenPool = {
      vignette: new SpritePool(this.screen, this.fxf.frames.vignette, this.fxf.region("vignette"), "Vignette"),
      flash: new SpritePool(this.screen, this.fxf.frames.square, this.fxf.region("square"), "Flash"),
      dots: new SpritePool(dots, this.fxf.frames.disc, this.fxf.region("disc"), "Dot"),
    };
    this.marks = LANDMARKS.map((m) => {
      const l = this.newLabel(this.markLayer, 13);
      l.string = m.name;
      l.color = new Color(157, 189, 160, 115);
      l.node.setPosition(m.x, -(m.y + 48));
      return l;
    });
    this.setLayout(this.layout);
    resources.load(["art/actors-run-v2/texture", "art/actors-extra/texture"], Texture2D, (error, textures) => {
      if (error || !this.root.isValid) return;
      for (let i = 0; i < FRAME_COUNT; i++) {
        const frame = new SpriteFrame();
        frame.texture = textures[i < EXTRA_START ? 0 : 1];
        const rect = atlasRect(i);
        frame.rect = new Rect(rect.x, rect.y, rect.width, rect.height);
        frame.originalSize = new Size(rect.width, rect.height);
        this.frames.push(frame);
      }
      this.decor = DECOR.map((d) => {
        const s = makeNode(this.decorLayer, "Bamboo").addComponent(Sprite);
        s.sizeMode = Sprite.SizeMode.CUSTOM;
        s.spriteFrame = this.frames[d.cell];
        const r = this.frames[d.cell].rect;
        s.node.getComponent(UITransform)!.setContentSize((d.height * r.width) / r.height, d.height);
        s.node.setPosition(d.x, -d.y);
        return { sprite: s, x: d.x, y: d.y, reach: d.height };
      });
      this.ready = true;
    });
  }

  // ------------------------------------------------------------------ layout
  setLayout(l: Layout) {
    this.layout = { ...l };
    this.dy = worldOffsetY(l);
    const H = l.height,
      k = this.backdrop;
    k.begin();
    k.put(0, 0, 480, H + 60, 0, color("#7a746c"));
    k.end();
    const m = minimapRect(l),
      b = this.mapBack;
    b.begin();
    b.put(m.x + m.w / 2 - 210, H / 2 - m.y - m.h / 2, m.w + 10, m.h + 10, 0, color("#06191ddc"));
    b.put(m.x + m.w / 2 - 210, H / 2 - m.y - m.h / 2, m.w, m.h, 0, color("#25463f"));
    b.end();
  }

  // ------------------------------------------------------------------ run reset
  /** New run: drop actors and rebuild the ground (stones are random per run). */
  reset(g: Game) {
    this.model = g;
    for (const v of this.actors.values()) this.recycle(v);
    this.actors.clear();
    for (const v of this.dead) this.recycle(v);
    this.dead.length = 0;
    this.fx.clear();
    for (const c of [...this.base, ...this.detail]) c.g.node.destroy();
    const shapes = groundShapes(g.obstacles);
    const mk = (layer: Node, list: GroundChunk[]) =>
      list.map((data) => {
        const gfx = makeNode(layer, "Chunk").addComponent(Graphics);
        gfx.node.active = false;
        return { g: gfx, data, built: false };
      });
    this.base = mk(
      this.baseLayer,
      groundChunks(shapes.filter((s) => !s.detail)),
    );
    this.detail = mk(
      this.detailLayer,
      groundChunks(shapes.filter((s) => s.detail), DETAIL_CHUNK),
    );
    this.groundReady = false;
  }
  private bake(c: Chunk) {
    const k = c.g;
    k.clear();
    k.lineWidth = 1;
    for (const shape of c.data.shapes) {
      shape.points.forEach(([x, y], i) => (i === 0 ? k.moveTo(x, -y) : k.lineTo(x, -y)));
      k.close();
      k.fillColor = color(shape.fill);
      k.fill();
      if (shape.stroke) {
        shape.points.forEach(([x, y], i) => (i === 0 ? k.moveTo(x, -y) : k.lineTo(x, -y)));
        k.close();
        k.strokeColor = color(shape.stroke);
        k.stroke();
      }
    }
    c.built = true;
  }
  private updateGround() {
    let spare = 1;
    for (const c of [...this.base, ...this.detail]) {
      const b = c.data.bounds,
        on = b.right >= this.view.left - 8 && b.left <= this.view.right + 8 && b.bottom >= this.view.top - 8 && b.top <= this.view.bottom + 8;
      const soon = b.right >= this.view.left - 200 && b.left <= this.view.right + 200 && b.bottom >= this.view.top - 260 && b.top <= this.view.bottom + 260;
      if ((on || (soon && spare-- > 0)) && !c.built) this.bake(c);
      if (c.g.node.active !== on) c.g.node.active = on;
    }
    this.groundReady = true;
  }

  // ------------------------------------------------------------------ helpers
  private inView(x: number, y: number, m: number) {
    const v = this.view;
    return x > v.left - m && x < v.right + m && y > v.top - m && y < v.bottom + m;
  }
  private pool(layer: Layer | "blade" | "trim", sprite: FxSprite) {
    const key = layer + ":" + sprite;
    let p = this.pools.get(key);
    if (!p) {
      const parent =
        layer === "under" ? this.underLayer : layer === "blade" ? this.bodyLayer : layer === "trim" ? this.trimLayer : this.overLayer;
      p = new SpritePool(parent, this.fxf.frames[sprite], this.fxf.region(sprite));
      this.pools.set(key, p);
    }
    return p;
  }
  private newLabel(parent: Node, size: number) {
    const n = makeNode(parent, "Text");
    n.getComponent(UITransform)!.setContentSize(240, size + 10);
    const l = n.addComponent(Label);
    l.fontSize = size;
    l.lineHeight = size + 4;
    l.horizontalAlign = Label.HorizontalAlign.CENTER;
    l.verticalAlign = Label.VerticalAlign.CENTER;
    l.overflow = Label.Overflow.NONE;
    l.cacheMode = Label.CacheMode.CHAR;
    l.enableOutline = true;
    l.outlineColor = color("#172822");
    l.outlineWidth = 2;
    return l;
  }
  private recycle(v: ActorView) {
    v.sprite.node.active = false;
    this.spare.push(v);
  }

  // ------------------------------------------------------------------ frame
  sync(g: Game, dt: number) {
    if (g !== this.model) this.reset(g);
    this.time += dt;
    this.stamp++;
    this.fx.update(dt);
    const camera = g.camera,
      H = this.layout.height;
    this.view.left = camera.x;
    this.view.right = camera.x + RULES.viewWidth;
    this.view.top = camera.y - this.dy;
    this.view.bottom = this.view.top + H;
    this.scroll.setPosition(-camera.x - 210, H / 2 + camera.y - this.dy);
    this.root.setPosition(this.fx.shake.x, this.fx.shake.y);
    this.updateGround();
    for (const d of this.decor) {
      const on = this.inView(d.x, d.y, d.reach);
      if (d.sprite.node.active !== on) d.sprite.node.active = on;
    }
    LANDMARKS.forEach((m, i) => {
      const on = this.inView(m.x, m.y, 60);
      if (this.marks[i].node.active !== on) this.marks[i].node.active = on;
    });
    for (const p of this.pools.values()) p.begin();
    this.motion.update(g, dt);
    this.drawWarnings(g);
    this.drawItems(g);
    if (this.ready) this.drawActors(g, dt);
    this.drawBlades(g);
    this.drawParticles(g);
    this.drawTexts(g);
    for (const p of this.pools.values()) p.end();
    this.drawScreen(g);
  }

  private drawWarnings(g: Game) {
    const under = this.decals,
      over = this.overDecals;
    under.clear();
    over.clear();
    for (const t of telegraphs(g, this.time)) {
      const k = t.layer === "under" ? under : over;
      if (t.shape === "circle") {
        if (!this.inView(t.x, t.y, t.r + 10)) continue;
        if (t.fill) {
          k.circle(t.x, -t.y, t.r);
          k.fillColor = color(t.fill);
          k.fill();
        }
        if (t.stroke) {
          k.circle(t.x, -t.y, t.r);
          k.lineWidth = t.width ?? 2;
          k.strokeColor = color(t.stroke);
          k.stroke();
        }
      } else if (t.shape === "line") {
        if (!this.inView(t.x1, t.y1, 400)) continue;
        k.moveTo(t.x1, -t.y1);
        k.lineTo(t.x2, -t.y2);
        k.lineWidth = t.width;
        k.strokeColor = color(t.color);
        k.stroke();
      } else if (t.shape === "arc") {
        if (!this.inView(t.x, t.y, t.r + 10)) continue;
        const n = Math.max(4, Math.ceil(Math.abs(t.end - t.start) / 0.15));
        for (let i = 0; i <= n; i++) {
          const a = t.start + ((t.end - t.start) * i) / n,
            x = t.x + Math.cos(a) * t.r,
            y = -(t.y + Math.sin(a) * t.r);
          if (i === 0) k.moveTo(x, y);
          else k.lineTo(x, y);
        }
        k.lineWidth = t.width;
        k.strokeColor = color(t.color);
        k.stroke();
      } else if (this.inView(t.x, t.y, 40)) {
        // Telegraph texts are rebuilt every frame: key them by content + position bucket.
        this.text(t, t.text, t.color, t.size, t.x, t.y, 1, 1);
      }
    }
  }

  private drawItems(g: Game) {
    const dot = this.pool("under", "dot"),
      gem = this.pool("under", "square");
    for (const d of g.drops) {
      if (!this.inView(d.x, d.y, 20)) continue;
      dot.put(d.x, -d.y, 20, 20, 0, tinted("#66e5cb", 0.55));
      gem.put(d.x, -d.y, 7, 7, 45, color("#9af0d8"));
    }
    const glow = this.pool("under", "dot"),
      ring = this.pool("under", "ring"),
      blade = this.pool("over", "blade");
    const drop = (x: number, y: number, tier: number, id: number) => {
      if (!this.inView(x, y, 40)) return;
      const yy = -(y + Math.sin(g.time * 3 + id) * 2);
      const hex = TIERS[tier] ?? TIERS[0];
      glow.put(x, yy, 50, 50, 0, tinted(hex, 0.32));
      ring.put(x, yy, 37, 37, 0, tinted(hex, 0.9));
      blade.put(x, yy, 39 * 0.58, 54 * 0.58, 0, color(hex));
    };
    for (const d of g.bladeDrops) drop(d.x, d.y, d.tier, d.id);
    for (const d of g.absorbingBlades) drop(d.x, d.y, d.tier, d.id);
    // Enemy shots: darts (elite) are streaks, orbs (caster / boss volley) glowing balls.
    const halo = this.pool("over", "dot"),
      core = this.pool("over", "disc"),
      streak = this.pool("over", "square");
    for (const s of g.projectiles) {
      if (!this.inView(s.x, s.y, 20)) continue;
      if (s.kind === "dart") {
        const a = -Math.atan2(s.vy, s.vx) * DEG;
        halo.put(s.x, -s.y, 20, 20, 0, tinted("#ffb36b", 0.6));
        streak.put(s.x, -s.y, 18, 3.5, a, color("#ffe0b0"));
      } else {
        const pulse = 1 + 0.12 * Math.sin(this.time * 20 + s.x);
        halo.put(s.x, -s.y, s.radius * 4.4 * pulse, s.radius * 4.4 * pulse, 0, tinted("#c9a8ff", 0.75));
        core.put(s.x, -s.y, s.radius * 1.7, s.radius * 1.7, 0, color("#f6ecff"));
      }
    }
    // Player flying knives: small crescents leading with the edge, with a trail.
    const knife = this.pool("over", "blade");
    for (const k of g.knives) {
      if (!this.inView(k.x, k.y, 30)) continue;
      const a = Math.atan2(k.vy, k.vx),
        sp = Math.hypot(k.vx, k.vy) || 1;
      streak.put(k.x - (k.vx / sp) * 14, -(k.y - (k.vy / sp) * 14), 26, 2.2, -a * DEG, tinted("#dff4ff", 0.45));
      knife.put(k.x, -k.y, 39 * 0.5, 54 * 0.5, -a * DEG, color("#eaf7ff"));
    }
  }

  private drawActors(g: Game, dt: number) {
    const shadow = this.pool("under", "disc"),
      aura = this.pool("under", "dot"),
      flash = this.pool("over", "dot");
    const stamp = this.stamp;
    const each = (f: Fighter) => {
      let v = this.actors.get(f.id);
      if (!v) {
        v = this.spare.pop();
        if (!v) {
          const s = makeNode(this.actorLayer, "Actor").addComponent(Sprite);
          s.sizeMode = Sprite.SizeMode.CUSTOM;
          s.trim = false;
          v = { id: 0, sprite: s, frame: -1, y: 0, dying: -1, scaleX: 1, scaleY: 1 };
        }
        v.id = f.id;
        v.frame = -1;
        v.dying = -1;
        this.actors.set(f.id, v);
      }
      (v as ActorView & { seen?: number }).seen = stamp;
      const art = actorArt(f);
      const visible = this.inView(f.x, f.y, art.height);
      const node = v.sprite.node;
      if (node.active !== visible) node.active = visible;
      if (!visible) return;
      const pose = this.motion.get(f);
      const { index, face } = actorFrame(art, pose);
      if (v.frame !== index) {
        v.frame = index;
        const frame = this.frames[index];
        v.sprite.spriteFrame = frame;
        const t = node.getComponent(UITransform)!;
        t.setContentSize((art.height * frame.rect.width) / frame.rect.height, art.height);
        t.setAnchorPoint(0.5, 0.5 - 25 / art.height);
      }
      const flashT = Math.max(0, Math.min(1, (f.hitFlash ?? 0) / 0.1));
      const phase2 = f.kind === "boss" && f.bossPhase === 2;
      const big = (phase2 ? 1.07 : 1) * (1 + 0.07 * flashT);
      v.scaleX = (face / pose.squash) * big;
      v.scaleY = pose.squash * big;
      v.y = f.y;
      node.setPosition(f.x, -(f.y + 16) + pose.bob);
      node.setScale(v.scaleX, v.scaleY);
      node.angle = -pose.lean * DEG;
      let hex = art.tint;
      if (phase2) hex = f.enraged ? "#ff9c8c" : "#ffbcae";
      else if (f.kind === "boss" && f.enraged) hex = "#ffb0a0";
      else if (f.kind === "elite") hex = f.eliteStyle === "dash" ? "#ffd2c8" : f.eliteStyle === "ranged" ? "#fff0c4" : "#ffffff";
      const c = color(hex);
      const w = flashT * 0.75;
      v.sprite.color = tinted("#ffffff").set(
        Math.round(c.r + (255 - c.r) * w),
        Math.round(c.g + (255 - c.g) * w),
        Math.round(c.b + (255 - c.b) * w),
        f.kind === "player" && f.invincible > 0 ? 165 : 255,
      );
      // Shadow shrinks a little while the body is lifted by the run bob.
      const lift = 1 - Math.max(-0.1, Math.min(0.12, pose.bob * 0.035));
      shadow.put(f.x, -(f.y + 18), (f.radius + 7) * 2 * lift * art.scale, (f.radius * 0.5 + 4) * 2 * lift * art.scale, 0, color("#1a271860"));
      if (f.kind === "player" && g.healingPulse > 0) {
        // Heal pulse (lifesteal / regen / heal cards): soft green glow and a ring.
        const t = g.healingPulse / 0.35;
        aura.put(f.x, -(f.y - 6), 90, 90, 0, tinted("#7dffb0", 0.45 * t));
        this.pool("over", "ring").put(f.x, -(f.y - 6), 70 - 30 * t, 70 - 30 * t, 0, tinted("#b6ffd0", 0.8 * t));
      }
      if (f.kind === "boss" && (f.enraged || phase2)) {
        const pulse = 1 + 0.08 * Math.sin(this.time * (f.enraged ? 9 : 4));
        aura.put(f.x, -(f.y - 10), 210 * pulse, 190 * pulse, 0, tinted(f.enraged ? "#ff2d1f" : "#ff7a5a", f.enraged ? 0.75 : 0.45));
      }
      if (f.kind === "bomber" && (f.fuse ?? 0) > 0) {
        const { on } = fuseBlink(f.fuse!);
        flash.put(f.x, -(f.y - 8), 46, 46, 0, tinted("#ff5a2a", on ? 0.75 : 0.25));
      }
      if (f.warn > 0 && (f.kind === "caster" || f.kind === "summoner"))
        flash.put(f.x + pose.face * 10, -(f.y - 22), 30, 30, 0, tinted(f.kind === "caster" ? "#b9a6ff" : "#8ff0d4", 0.6 + 0.3 * Math.sin(this.time * 25)));
      if (flashT > 0) flash.put(f.x, -(f.y - 9), art.height * 0.7, art.height * 0.8, 0, tinted("#ffffff", 0.55 * flashT));
      if (pose.dust) this.fx.dust(f.x, f.y + 16, art.scale);
    };
    for (const e of g.enemies) each(e);
    each(g.player);
    // Removed this frame → death animation (squash + fade), then back to the pool.
    for (const [id, v] of this.actors)
      if ((v as ActorView & { seen?: number }).seen !== stamp) {
        this.actors.delete(id);
        if (v.sprite.node.active && v.frame >= 0) {
          v.dying = 0;
          this.dead.push(v);
        } else this.recycle(v);
      }
    let n = 0;
    for (const v of this.dead) {
      v.dying += dt;
      const t = v.dying / 0.32;
      if (t >= 1) {
        this.recycle(v);
        continue;
      }
      const node = v.sprite.node;
      node.setScale(v.scaleX * (1 + 0.35 * t), v.scaleY * (1 - 0.55 * t));
      const c = v.sprite.color;
      v.sprite.color = tinted("#ffffff").set(c.r, c.g, c.b, Math.round(255 * (1 - t) * (1 - t)));
      this.dead[n++] = v;
    }
    this.dead.length = n;
    this.sortActors();
  }

  /** Painter's order by feet y; only touches the scene graph when the order changes. */
  private sortActors() {
    const list: ActorView[] = [];
    for (const v of this.actors.values()) if (v.sprite.node.active) list.push(v);
    for (const v of this.dead) list.push(v);
    list.sort((a, b) => a.y - b.y);
    const children = this.actorLayer.children;
    let changed = list.length !== this.order.length;
    if (!changed)
      for (let i = 0; i < list.length; i++)
        if (this.order[i] !== list[i].sprite.node) {
          changed = true;
          break;
        }
    if (!changed) return;
    this.order = list.map((v) => v.sprite.node);
    for (let i = 0; i < this.order.length; i++) if (children[i] !== this.order[i]) this.order[i].setSiblingIndex(i);
  }

  private drawBlades(g: Game) {
    const body = this.pool("blade", "blade"),
      trim = this.pool("trim", "trim"),
      cracked = this.pool("trim", "trimCracked");
    const each = (f: Fighter) => {
      if (!f.blades.length || !this.inView(f.x, f.y, f.orbit + 40)) return;
      for (const v of g.positions(f)) {
        const visual = bladeVisual(v.b);
        const x = v.x + visual.shake,
          y = -v.y,
          a = -(v.angle + Math.PI / 2) * DEG;
        body.put(x, y, body.width, body.height, a, tinted(visual.flash ? "#ffffff" : TIERS[v.b.tier] ?? TIERS[0], visual.alpha));
        (v.b.hp < v.b.maxHp ? cracked : trim).put(x, y, trim.width, trim.height, a, tinted("#ffffff", visual.alpha));
      }
    };
    for (const e of g.enemies) each(e);
    each(g.player);
  }

  private drawParticles(g: Game) {
    for (const q of this.fx.particles) {
      if (!this.inView(q.x, q.y, 80)) continue;
      const s = particleState(q);
      if (s.alpha <= 0.01) continue;
      this.pool(q.layer, q.sprite).put(q.x, -q.y, s.size * q.stretch, s.size, -q.rot * DEG, tinted(q.color, s.alpha));
    }
    const shard = this.pool("over", "shard"),
      line = this.pool("over", "square");
    for (const impact of g.impacts) {
      if (!this.inView(impact.x, impact.y, 40)) continue;
      for (const part of impactPieces(impact)) {
        const c = tinted(impact.color, part.alpha);
        if (impact.broken) shard.put(part.x, -part.y, part.size * 2, part.size * 2, -part.angle * DEG, c);
        else
          line.put(
            part.x + (Math.cos(part.angle) * part.size) / 2,
            -(part.y + (Math.sin(part.angle) * part.size) / 2),
            part.size,
            2,
            -part.angle * DEG,
            c,
          );
      }
    }
  }

  /** Effect texts (damage numbers, heals, banners) from Game.effects. */
  private drawTexts(g: Game) {
    for (const e of g.effects) {
      if (!this.inView(e.x, e.y, 40)) continue;
      const st = effectStyle(e);
      this.text(e, e.text, e.color, st.size, e.x, e.y, st.scale, st.alpha);
    }
    for (const [key, v] of this.texts)
      if (v.stamp !== this.stamp) {
        v.label.node.active = false;
        this.freeTexts.push(v.label);
        this.texts.delete(key);
      }
  }
  private text(key: Effect | Telegraph, text: string, hex: string, size: number, x: number, y: number, scale: number, alpha: number) {
    // Telegraph objects are new every frame: reuse the label of the previous frame's
    // telegraph with the same text instead of churning the pool.
    let v = this.texts.get(key);
    if (!v && !("life" in key))
      for (const [k, t] of this.texts)
        if (!("life" in k) && t.stamp !== this.stamp && t.label.string === text) {
          this.texts.delete(k);
          v = t;
          this.texts.set(key, v);
          break;
        }
    if (!v) {
      const label = this.freeTexts.pop() ?? this.newLabel(this.textLayer, size);
      label.node.active = true;
      label.string = text;
      label.fontSize = size;
      label.lineHeight = size + 4;
      v = { label, stamp: this.stamp };
      this.texts.set(key, v);
    }
    v.stamp = this.stamp;
    v.label.node.setPosition(x, -y);
    v.label.node.setScale(scale, scale);
    v.label.color = tinted(hex, alpha);
  }

  private drawScreen(g: Game) {
    const { flash, vignette, dots } = this.screenPool,
      H = this.layout.height;
    flash.begin();
    vignette.begin();
    dots.begin();
    const p = g.player;
    const low = g.phase === "playing" && p.hp > 0 && p.hp < p.maxHp * 0.3 ? 0.22 + 0.1 * Math.sin(this.time * 5) : 0;
    const hurt = Math.max(this.fx.hurt * 0.85, low);
    if (hurt > 0.01) vignette.put(0, 0, 440, H + 20, 0, tinted("#e8291c", hurt));
    if (this.fx.flash.alpha > 0.01) flash.put(0, 0, 460, H + 40, 0, tinted(this.fx.flash.color, this.fx.flash.alpha));
    // Mini-map (world layer owns it; hidden outside battle screens).
    this.mapNode.active = this.minimapVisible;
    const k = this.mapView;
    k.begin();
    if (this.minimapVisible) {
      const m = minimapRect(this.layout),
        rx = m.w / RULES.width,
        ry = m.h / RULES.height;
      const at = (x: number, y: number, r: number, hex: string) =>
        dots.put(m.x + x * rx - 210, H / 2 - (m.y + y * ry), r * 2, r * 2, 0, color(hex));
      for (const s of LANDMARKS) at(s.x, s.y, 1.5, "#5e8a70");
      for (const e of g.enemies) at(e.x, e.y, e.kind === "boss" ? 3 : 1.8, e.kind === "boss" ? "#ffda78" : "#e6897e");
      for (const d of g.bladeDrops) at(d.x, d.y, 1.8, TIERS[d.tier] ?? TIERS[0]);
      at(p.x, p.y, 3, "#b1f5d0");
      const top = Math.max(0, this.view.top),
        bottom = Math.min(RULES.height, this.view.bottom);
      // Current view: four 1-unit lines.
      const x0 = m.x + this.view.left * rx - 210,
        x1 = x0 + RULES.viewWidth * rx,
        y0 = H / 2 - m.y - top * ry,
        y1 = H / 2 - m.y - bottom * ry,
        line = color("#b7d2bb73");
      k.put((x0 + x1) / 2, y0, x1 - x0, 1, 0, line);
      k.put((x0 + x1) / 2, y1, x1 - x0, 1, 0, line);
      k.put(x0, (y0 + y1) / 2, 1, y0 - y1, 0, line);
      k.put(x1, (y0 + y1) / 2, 1, y0 - y1, 0, line);
    }
    k.end();
    flash.end();
    vignette.end();
    dots.end();
  }

  /** Quick per-frame counters for profiling (sprites / labels / chunks in use). */
  stats() {
    let sprites = 0;
    for (const p of this.pools.values()) sprites += p.count;
    return {
      sprites,
      actors: this.actors.size,
      labels: this.texts.size,
      chunks: [...this.base, ...this.detail].filter((c) => c.g.node.active).length,
      particles: this.fx.particles.length,
    };
  }

  destroy() {
    for (const f of this.frames) f.destroy();
    this.fxf.destroy();
    this.root.parent?.getChildByName("Backdrop")?.destroy();
    this.root.destroy();
    this.screen.destroy();
    this.mapNode.destroy();
  }
}
