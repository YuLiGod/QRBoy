// Browser preview (debug tool): ground, bamboo and character sprites.
import { groundShapes, groundChunks, DETAIL_CHUNK, type GroundChunk } from "../assets/scripts/environment.js";
import { DECOR } from "../assets/scripts/world.js";
import { Game, Fighter } from "../assets/scripts/core.js";
import { actorArt, ArtMotion, atlasRect, actorFrame, EXTRA_START } from "../assets/scripts/art.js";
const atlas = new Image();
const extra = new Image();
extra.src = "/assets/resources/art/actors-extra.png";
atlas.src = "/assets/resources/art/actors-run-v2.png";
export const motion = new ArtMotion();
const loaded = (i: HTMLImageElement) => i.complete && i.naturalWidth > 0;
function sprite(c: CanvasRenderingContext2D, cell: number, x: number, y: number, h: number, face = 1) {
  const r = atlasRect(cell),
    w = (h * r.width) / r.height;
  c.save();
  c.translate(x, y);
  c.scale(face, 1);
  c.drawImage(cell >= EXTRA_START ? extra : atlas, r.x, r.y, r.width, r.height, -w / 2, -h / 2, w, h);
  c.restore();
}
let cached: { game: Game; chunks: GroundChunk[] } | null = null;
/** Ground for the current run (stones are random per run), drawn chunk by chunk. */
export function paintTerrain(c: CanvasRenderingContext2D, g: Game, view: { left: number; top: number; right: number; bottom: number }) {
  if (cached?.game !== g) {
    const shapes = groundShapes(g.obstacles);
    cached = { game: g, chunks: [...groundChunks(shapes.filter((s) => !s.detail)), ...groundChunks(shapes.filter((s) => s.detail), DETAIL_CHUNK)] };
  }
  for (const chunk of cached.chunks) {
    const b = chunk.bounds;
    if (b.right < view.left || b.left > view.right || b.bottom < view.top || b.top > view.bottom) continue;
    for (const shape of chunk.shapes) {
      const [x0, y0] = shape.points[0];
      if (x0 < view.left - 140 || x0 > view.right + 140 || y0 < view.top - 140 || y0 > view.bottom + 140) continue;
      c.beginPath();
      shape.points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath();
      c.fillStyle = shape.fill;
      c.fill();
      if (shape.stroke) {
        c.strokeStyle = shape.stroke;
        c.lineWidth = 1;
        c.stroke();
      }
    }
  }
  if (loaded(atlas))
    for (const d of DECOR)
      if (d.x > view.left - 180 && d.x < view.right + 180 && d.y > view.top - 180 && d.y < view.bottom + 180)
        sprite(c, d.cell, d.x, d.y, d.height);
}
/** Character with walk pose; new kinds are marked by a ring in their tint colour. */
export function paintActor(c: CanvasRenderingContext2D, g: Game, f: Fighter) {
  if (!hasArt()) return false;
  const art = actorArt(f),
    pose = motion.get(f);
  c.save();
  const lift = 1 - Math.max(-0.1, Math.min(0.12, pose.bob * 0.035));
  c.fillStyle = "#1a271855";
  c.beginPath();
  c.ellipse(f.x, f.y + 16, (f.radius + 3) * lift * art.scale, f.radius * 0.36 * lift * art.scale, 0, 0, Math.PI * 2);
  c.fill();
  if (art.tint !== "#ffffff") {
    c.strokeStyle = art.tint;
    c.lineWidth = 3;
    c.beginPath();
    c.ellipse(f.x, f.y + 16, f.radius + 7, f.radius * 0.5 + 3, 0, 0, Math.PI * 2);
    c.stroke();
  }
  c.globalAlpha = f.invincible > 0 && f.kind === "player" ? 0.63 : 1;
  c.translate(f.x, f.y + 16 - pose.bob);
  c.rotate(pose.lean);
  c.scale(1 / pose.squash, pose.squash);
  const { index, face } = actorFrame(art, pose);
  sprite(c, index, 0, -25, art.height, face);
  const flash = Math.min(1, (f.hitFlash ?? 0) / 0.1);
  if (flash > 0) {
    c.globalAlpha = 0.55 * flash;
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.ellipse(0, -25, art.height * 0.3, art.height * 0.4, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
  return true;
}
export function hasArt() {
  return loaded(atlas) && loaded(extra);
}
export function paintPortrait(c: CanvasRenderingContext2D, x: number, y: number) {
  if (!loaded(atlas)) return;
  c.save();
  c.beginPath();
  c.arc(x, y, 21, 0, Math.PI * 2);
  c.clip();
  c.drawImage(atlas, 25, 5, 170, 135, x - 25, y - 24, 50, 45);
  c.restore();
}
