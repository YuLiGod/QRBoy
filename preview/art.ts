import { DECOR } from "../assets/scripts/world.js";
import { Game, Fighter } from "../assets/scripts/core.js";
import { TILE, actorArt, ArtMotion, atlasRect } from "../assets/scripts/art.js";
const atlas = new Image(),
  terrain = new Image();
atlas.src = "/assets/resources/art/actors-run-v2.png";
terrain.src = "/assets/resources/art/terrain-v2.jpg";
const motion = new ArtMotion();
const loaded = (i: HTMLImageElement) => i.complete && i.naturalWidth > 0;
function sprite(
  c: CanvasRenderingContext2D,
  cell: number,
  x: number,
  y: number,
  h: number,
  face = 1,
) {
  const r = atlasRect(cell),
    sw = r.width,
    sh = r.height,
    w = (h * sw) / sh;
  c.save();
  c.translate(x, y);
  c.scale(face, 1);
  c.drawImage(atlas, r.x, r.y, sw, sh, -w / 2, -h / 2, w, h);
  c.restore();
}
export function paintTerrain(c: CanvasRenderingContext2D, g: Game) {
  motion.update(g);
  if (loaded(terrain)) {
    const camera = g.camera;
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
        c.save();
        c.translate(x + TILE / 2, y + TILE / 2);
        c.scale(
          Math.abs(Math.floor(x / TILE)) % 2 ? -1 : 1,
          Math.abs(Math.floor(y / TILE)) % 2 ? -1 : 1,
        );
        c.drawImage(terrain, -TILE / 2, -TILE / 2, TILE + 0.5, TILE + 0.5);
        c.restore();
      }
  }
  if (loaded(atlas))
    for (const d of DECOR)
      if (g.visible(d.x, d.y, 180)) sprite(c, d.cell, d.x, d.y, d.height);
}
export function paintActor(c: CanvasRenderingContext2D, g: Game, f: Fighter) {
  if (!loaded(atlas)) return false;
  const art = actorArt(f),
    pose = motion.get(f);
  c.save();
  c.fillStyle = "#1a271855";
  c.beginPath();
  c.ellipse(f.x, f.y + 16, f.radius + 3, f.radius * 0.36, 0, 0, Math.PI * 2);
  c.fill();
  c.globalAlpha = f.invincible > 0 ? 0.63 : 1;
  sprite(c, art.cell * 7 + pose.frame, f.x, f.y - 9, art.height, pose.face);
  c.restore();
  return true;
}
export function hasArt() {
  return loaded(atlas);
}

export function paintPortrait(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
) {
  if (!loaded(atlas)) return;
  c.save();
  c.beginPath();
  c.arc(x, y, 21, 0, Math.PI * 2);
  c.clip();
  c.drawImage(atlas, 25, 5, 170, 135, x - 25, y - 24, 50, 45);
  c.restore();
}
