import { Fighter, Game } from "./core";
export const TILE = 384;
export function actorArt(f: Fighter) {
  return {
    cell:
      f.kind === "player"
        ? 0
        : f.kind === "runner"
          ? 2
          : f.kind === "boss" || f.kind === "elite"
            ? 3
            : 1,
    height:
      f.kind === "boss"
        ? 139
        : f.kind === "elite"
          ? 110
          : f.kind === "player"
            ? 100
            : 90,
  };
}
// The generated rows have slightly different gutters; rectangles avoid cutting feet.
export const ATLAS_WIDTH = 1484,
  ATLAS_HEIGHT = 1060;
const ROWS = [0, 226, 434, 640, 844, 1060];
export function atlasRect(cell: number) {
  const row = Math.floor(cell / 7),
    top = ROWS[row];
  return {
    x: (cell % 7) * 212,
    y: top,
    width: 212,
    height: ROWS[row + 1] - top,
  };
}
export class ArtMotion {
  private model?: Game;
  private poses = new Map<
    number,
    { x: number; y: number; face: number; frame: number; travel: number }
  >();
  update(g: Game) {
    if (this.model !== g) {
      this.model = g;
      this.poses.clear();
    }
    const alive = new Set<number>();
    for (const f of [g.player, ...g.enemies]) {
      alive.add(f.id);
      const prev = this.poses.get(f.id);
      if (g.phase !== "playing" && prev) continue;
      const dx = prev ? f.x - prev.x : 0,
        dy = prev ? f.y - prev.y : 0,
        distance = Math.hypot(dx, dy);
      const moving = distance > 0.015 && distance < 120;
      const travel = moving ? (prev?.travel ?? 0) + distance : 0;
      this.poses.set(f.id, {
        x: f.x,
        y: f.y,
        face: Math.abs(dx) > 0.02 ? (dx < 0 ? -1 : 1) : (prev?.face ?? 1),
        frame: moving
          ? 1 + (Math.floor(travel / (f.kind === "player" ? 10 : 7)) % 6)
          : 0,
        travel,
      });
    }
    for (const id of this.poses.keys())
      if (!alive.has(id)) this.poses.delete(id);
  }
  get(f: Fighter) {
    return this.poses.get(f.id) ?? { face: 1, frame: 0 };
  }
}

// Cover the full viewport plus a tile of overscan; shared by both renderers.
export function terrainTiles(camera: { x: number; y: number }) {
  const tiles: { x: number; y: number }[] = [];
  for (
    let y = Math.floor(camera.y / TILE) * TILE - TILE;
    y < camera.y + 760 + TILE;
    y += TILE
  )
    for (
      let x = Math.floor(camera.x / TILE) * TILE - TILE;
      x < camera.x + 420 + TILE;
      x += TILE
    )
      tiles.push({ x, y });
  return tiles;
}
