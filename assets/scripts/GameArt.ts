import { DECOR } from "./world";
import {
  Node,
  Sprite,
  SpriteFrame,
  Texture2D,
  Rect,
  Size,
  UITransform,
  Layers,
  Color,
  Graphics,
  resources,
} from "cc";
import { Game } from "./core";
import { TILE, actorArt, ArtMotion, atlasRect } from "./art";
export class GameArt {
  ready = false;
  groundReady = false;
  private root: Node;
  private terrain: Node;
  private props: Node;
  private actors: Node;
  private shadows: Graphics;
  private tiles: Sprite[] = [];
  private decor: Sprite[] = [];
  private fighters = new Map<number, Sprite>();
  private frames: SpriteFrame[] = [];
  private ground?: SpriteFrame;
  private motion = new ArtMotion();
  constructor(parent: Node) {
    this.root = this.group(parent, "PaintedArt");
    this.root.setSiblingIndex(0);
    this.terrain = this.group(this.root, "Terrain");
    this.props = this.group(this.root, "BambooAndStones");
    this.shadows = this.group(this.root, "Shadows").addComponent(Graphics);
    this.actors = this.group(this.root, "Characters");
    resources.load("art/terrain-v2/texture", Texture2D, (error, texture) => {
      if (error || !this.root.isValid) return;
      this.ground = new SpriteFrame();
      this.ground.texture = texture;
      for (let i = 0; i < 16; i++)
        this.tiles.push(this.make(this.terrain, this.ground));
      this.groundReady = true;
    });
    resources.load("art/actors-run-v2/texture", Texture2D, (error, texture) => {
      if (error || !this.root.isValid) return;
      for (let i = 0; i < 35; i++) {
        const frame = new SpriteFrame();
        frame.texture = texture;
        const rect = atlasRect(i);
        frame.rect = new Rect(rect.x, rect.y, rect.width, rect.height);
        frame.originalSize = new Size(rect.width, rect.height);
        this.frames.push(frame);
      }
      this.decor = DECOR.map((d) => this.make(this.props, this.frames[d.cell]));
      this.ready = true;
    });
  }
  private group(parent: Node, name: string) {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D;
    parent.addChild(n);
    n.addComponent(UITransform);
    return n;
  }
  private make(parent: Node, frame: SpriteFrame) {
    const n = this.group(parent, "ArtSprite"),
      s = n.addComponent(Sprite);
    s.sizeMode = Sprite.SizeMode.CUSTOM;
    s.spriteFrame = frame;
    return s;
  }
  private position(s: Sprite, x: number, y: number, h: number, w = h) {
    s.node.setPosition(x - 210, 380 - y);
    s.node.getComponent(UITransform)!.setContentSize(w, h);
  }
  get portraitFrame() {
    return this.frames[0];
  }
  sync(g: Game) {
    const camera = g.camera;
    if (this.groundReady) {
      let i = 0;
      for (
        let y = Math.floor((camera.y + 83) / TILE) * TILE;
        y < camera.y + 723;
        y += TILE
      )
        for (
          let x = Math.floor(camera.x / TILE) * TILE;
          x < camera.x + 420;
          x += TILE
        ) {
          const s = this.tiles[i++];
          s.node.active = true;
          s.node.setScale(
            Math.abs(Math.floor(x / TILE)) % 2 ? -1 : 1,
            Math.abs(Math.floor(y / TILE)) % 2 ? -1 : 1,
            1,
          );
          this.position(
            s,
            x - camera.x + TILE / 2,
            y - camera.y + TILE / 2,
            TILE + 0.5,
          );
        }
      for (; i < this.tiles.length; i++) this.tiles[i].node.active = false;
    }
    if (!this.ready) return;
    const ratio = this.frames[0].rect.width / this.frames[0].rect.height;
    DECOR.forEach((d, i) => {
      const s = this.decor[i];
      s.node.active = g.visible(d.x, d.y, 180);
      if (s.node.active)
        this.position(
          s,
          d.x - camera.x,
          d.y - camera.y,
          d.height,
          (d.height * s.spriteFrame!.rect.width) / s.spriteFrame!.rect.height,
        );
    });
    this.motion.update(g);
    const alive = new Set<number>();
    this.shadows.clear();
    this.shadows.fillColor = new Color(26, 39, 24, 85);
    const fighters = [...g.enemies, g.player].sort((a, b) => a.y - b.y);
    for (const f of fighters) {
      alive.add(f.id);
      const art = actorArt(f);
      let s = this.fighters.get(f.id);
      if (!s) {
        s = this.make(this.actors, this.frames[art.cell * 7]);
        this.fighters.set(f.id, s);
      }
      const pose = this.motion.get(f);
      s.spriteFrame = this.frames[art.cell * 7 + pose.frame];
      s.node.active = g.visible(f.x, f.y, 100);
      if (!s.node.active) continue;
      const x = f.x - camera.x,
        y = f.y - camera.y;
      this.position(
        s,
        x,
        y - 9,
        art.height,
        (art.height * s.spriteFrame.rect.width) / s.spriteFrame.rect.height,
      );
      s.node.setScale(pose.face, 1, 1);
      s.node.setSiblingIndex(this.actors.children.length - 1);
      s.color = new Color(255, 255, 255, f.invincible > 0 ? 160 : 255);
      this.shadows.ellipse(
        x - 210,
        380 - y - 16,
        f.radius + 3,
        f.radius * 0.36,
      );
      this.shadows.fill();
    }
    for (const [id, s] of this.fighters)
      if (!alive.has(id)) {
        s.node.destroy();
        this.fighters.delete(id);
      }
  }
  destroy() {
    for (const f of this.frames) f.destroy();
    this.ground?.destroy();
    this.root.destroy();
  }
}
